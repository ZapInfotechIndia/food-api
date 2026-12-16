import Payment from '../models/Payment.js';
import Refund from '../models/Refund.js';

import {
    CouponError,
} from '../utils/couponRedemption.js';

const toPaise = amount =>
    Math.round(Number(amount) * 100);

export const prepareCancellationRefund = async ({
    order,
    reason,
    session,
}) => {
    if (!session?.inTransaction()) {
        throw new CouponError(
            'Cancellation requires a database transaction',
            503,
        );
    }

    if (order.paymentMethod === 'cod') {
        if (order.paymentStatus === 'paid') {
            throw new CouponError(
                'Paid COD order requires manual refund review',
                409,
            );
        }

        return null;
    }

    if (order.paymentMethod !== 'online') {
        throw new CouponError(
            'Unsupported payment method',
            409,
        );
    }

    if (!order.payment) {
        throw new CouponError(
            'Linked online payment not found',
            409,
        );
    }

    const payment = await Payment.findOne({
        _id: order.payment,
        order: order._id,
        user: order.user,
        purpose:
            order.orderType === 'chakna'
                ? 'chakna_order'
                : 'food_order',
    }).session(session);

    if (!payment) {
        throw new CouponError(
            'Payment record not found',
            409,
        );
    }

    if (
        payment.convertedToCODAt ||
        payment.currency !== 'INR' ||
        !Number.isFinite(Number(payment.amount)) ||
        toPaise(payment.amount) !== toPaise(order.total)
    ) {
        throw new CouponError(
            'Payment requires manual reconciliation',
            409,
        );
    }

    if (
        order.paymentStatus === 'refunded' &&
        payment.status === 'refunded'
    ) {
        return null;
    }

    if (
        order.paymentStatus === 'failed' &&
        payment.status === 'failed'
    ) {
        return null;
    }

    const validPaidPayment =
        order.paymentStatus === 'paid' &&
        payment.status === 'paid';

    const validPendingRefund =
        order.paymentStatus === 'refund_pending' &&
        payment.status === 'refund_pending';

    if (!validPaidPayment && !validPendingRefund) {
        throw new CouponError(
            'Order payment status requires reconciliation',
            409,
        );
    }

    if (
        !payment.razorpayPaymentId ||
        !payment.razorpayOrderId ||
        toPaise(payment.amount) < 100
    ) {
        throw new CouponError(
            'Invalid payment information for refund',
            409,
        );
    }

    const refundReason =
        `Order cancelled: ${reason}`;

    if (validPaidPayment) {
        const updatedPayment =
            await Payment.findOneAndUpdate(
                {
                    _id: payment._id,
                    status: 'paid',
                    razorpayPaymentId:
                        payment.razorpayPaymentId,
                },
                {
                    $set: {
                        status: 'refund_pending',
                        failureReason: refundReason,
                    },
                },
                {
                    new: true,
                    runValidators: true,
                    session,
                },
            );

        if (!updatedPayment) {
            throw new CouponError(
                'Payment was updated. Please refresh.',
                409,
            );
        }
    }

    const refund = await Refund.findOneAndUpdate(
        {
            payment: payment._id,
        },
        {
            $setOnInsert: {
                payment: payment._id,
                order: order._id,
                user: order.user,
                razorpayPaymentId:
                    payment.razorpayPaymentId,
                amount: payment.amount,
                currency: payment.currency,
                reason: refundReason,
                status: 'pending',
            },
        },
        {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
            session,
        },
    );

    if (
        String(refund.order) !== String(order._id) ||
        String(refund.user) !== String(order.user) ||
        refund.razorpayPaymentId !==
            payment.razorpayPaymentId ||
        refund.currency !== payment.currency ||
        toPaise(refund.amount) !==
            toPaise(payment.amount) ||
        refund.status === 'processed'
    ) {
        throw new CouponError(
            'Existing refund requires reconciliation',
            409,
        );
    }

    return refund;
};