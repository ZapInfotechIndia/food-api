import Refund from '../models/Refund.js';
import Payment from '../models/Payment.js';

import razorpay from '../config/razorpay.js';

import {
    createRefundRequest,
    syncRefundStatus,
} from './refundService.js';

import {
  notifyRefundStatus,
} from './refundNotificationService.js';

const ORDER_PURPOSES = [
    'food_order',
    'chakna_order',
];

const toPaise = amount =>
    Math.round(Number(amount) * 100);

const recoveryError = (message, statusCode = 409) =>
    Object.assign(new Error(message), {
        statusCode,
    });

const matchesRefund = (refund, gatewayRefund) => {
    return (
        gatewayRefund.payment_id ===
            refund.razorpayPaymentId &&
        gatewayRefund.amount ===
            toPaise(refund.amount) &&
        gatewayRefund.currency === refund.currency &&
        gatewayRefund.receipt ===
            `rf_${refund._id}` &&
        String(gatewayRefund.notes?.refundId || '') ===
            String(refund._id) &&
        String(gatewayRefund.notes?.paymentId || '') ===
            String(refund.payment)
    );
};

export const recoverRefund = async refundId => {
    const refund = await Refund.findById(refundId);

    if (!refund) {
        throw recoveryError(
            'Refund not found',
            404,
        );
    }

    if (refund.status === 'processed') {
        return refund;
    }

    if (refund.razorpayRefundId) {
        return syncRefundStatus(refund._id);
    }

    if (
        ![
            'processing',
            'review_required',
            'failed',
        ].includes(refund.status)
    ) {
        throw recoveryError(
            'Refund has not been initiated',
        );
    }

    const payment = await Payment.findOne({
        _id: refund.payment,
        purpose: { $in: ORDER_PURPOSES },
        status: 'refund_pending',
        razorpayPaymentId: refund.razorpayPaymentId,
    });

    if (!payment) {
        throw recoveryError(
            'Payment requires manual reconciliation',
        );
    }

    const gatewayPayment =
        await razorpay.payments.fetch(
            refund.razorpayPaymentId,
        );

    if (
        gatewayPayment.order_id !==
            payment.razorpayOrderId ||
        gatewayPayment.currency !== refund.currency ||
        gatewayPayment.amount !== toPaise(refund.amount)
    ) {
        throw recoveryError(
            'Gateway payment details mismatch',
        );
    }

    const matches = new Map();

    let skip = 0;
    let completed = false;

    const count = 100;

    for (let page = 0; page < 10; page++) {
        const response =
            await razorpay.payments.fetchMultipleRefund(
                refund.razorpayPaymentId,
                {
                    count,
                    skip,
                },
            );

        if (!Array.isArray(response.items)) {
            throw recoveryError(
                'Invalid gateway refund response',
            );
        }

        for (const item of response.items) {
            if (item.id && matchesRefund(refund, item)) {
                matches.set(item.id, item);
            }
        }

        if (response.items.length < count) {
            completed = true;
            break;
        }

        skip += response.items.length;
    }

    if (!completed) {
        throw recoveryError(
            'Refund history requires manual review',
        );
    }

    if (matches.size !== 1) {
        await Refund.updateOne(
            {
                _id: refund._id,
                status: {
                    $in: [
                        'processing',
                        'review_required',
                        'failed',
                    ],
                },
                razorpayRefundId: null,
            },
            {
                $set: {
                    status: 'review_required',
                    lastCheckedAt: new Date(),
                    failureReason:
                        matches.size > 1
                            ? 'Multiple matching refunds found'
                            : 'Matching gateway refund not found',
                },
            },
        );

        void notifyRefundStatus(refund._id);

        throw recoveryError(
            matches.size > 1
                ? 'Multiple matching refunds require manual review'
                : 'Refund not found at gateway. Do not retry automatically.',
        );
    }

    const gatewayRefund =
        Array.from(matches.values())[0];

    return syncRefundStatus(
        refund._id,
        gatewayRefund.id,
    );
};

export const handleRefundWebhook = async entity => {
    if (
        typeof entity?.id !== 'string' ||
        typeof entity?.payment_id !== 'string'
    ) {
        throw recoveryError(
            'Invalid refund webhook entity',
            400,
        );
    }

    const payment = await Payment.findOne({
        razorpayPaymentId: entity.payment_id,
        purpose: { $in: ORDER_PURPOSES },
    });

    if (!payment) {
        const otherPayment = await Payment.exists({
            razorpayPaymentId: entity.payment_id,
        });

        if (otherPayment) {
            return {
                ignored: true,
                reason: 'Payment purpose not handled',
            };
        }

        throw recoveryError(
            'Payment reconciliation required',
            503,
        );
    }

    let refund = await Refund.findOne({
        payment: payment._id,
    });

    if (!refund) {
        if (payment.status !== 'refund_pending') {
            throw recoveryError(
                'Unexpected refund requires manual review',
            );
        }

        refund = await createRefundRequest(
            payment._id,
        );
    }

    const gatewayRefund =
        await razorpay.refunds.fetch(entity.id);

    if (!matchesRefund(refund, gatewayRefund)) {
        throw recoveryError(
            'Refund reference or amount mismatch',
        );
    }

    if (
        refund.razorpayRefundId &&
        refund.razorpayRefundId !== gatewayRefund.id
    ) {
        throw recoveryError(
            'Additional refund requires manual review',
        );
    }

    const updatedRefund = await syncRefundStatus(
        refund._id,
        gatewayRefund.id,
    );

    return {
        ignored: false,
        refundId: updatedRefund._id,
        status: updatedRefund.status,
    };
};