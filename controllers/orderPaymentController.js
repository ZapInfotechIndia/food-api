import crypto from 'crypto';
import mongoose from 'mongoose';

import Payment from '../models/Payment.js';
import Order from '../models/Order.js';
import User from '../models/User.js';

import razorpay from '../config/razorpay.js';

import {
    CouponError,
    redeemCoupon,
    recordCouponUsage,
} from '../utils/couponRedemption.js';

import {
    prepareOrderData,
    calculateOrderBill,
} from '../services/orderPricingService.js';

import {
    publishNewOrder,
} from '../services/orderEventService.js';

import {
    handleRefundWebhook,
} from '../services/refundRecoveryService.js';

const ORDER_PURPOSES = [
    'food_order',
    'chakna_order',
];

const toPaise = amount =>
    Math.round(Number(amount) * 100);

const transactionsEnabled = () =>
    process.env.COUPON_TRANSACTIONS_ENABLED === 'true';

const getPaymentResponse = payment => ({
    paymentId: payment._id,
    checkoutId: payment.checkoutId,
    orderId: payment.razorpayOrderId,
    amount: toPaise(payment.amount),
    currency: payment.currency,
    razorpayKeyId: process.env.RAZORPAY_KEY_ID,
    status: payment.status,
});

const getSignature = (orderId, paymentId) =>
    crypto
        .createHmac(
            'sha256',
            process.env.RAZORPAY_KEY_SECRET,
        )
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

const isValidSignature = (
    orderId,
    paymentId,
    signature,
) => {
    if (
        typeof signature !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(signature)
    ) {
        return false;
    }

    const expected = Buffer.from(
        getSignature(orderId, paymentId),
        'hex',
    );

    const received = Buffer.from(
        signature,
        'hex',
    );

    return crypto.timingSafeEqual(
        expected,
        received,
    );
};

const handleError = (res, error, message) => {
    console.error(message, error.message);

    if (error instanceof CouponError) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });
    }

    if (error.code === 20) {
        return res.status(503).json({
            success: false,
            message: 'Database transactions are unavailable',
        });
    }

    return res.status(500).json({
        success: false,
        message,
    });
};

export const createOrderPayment = async (req, res) => {
    let session = null;

    try {
        const userId = req.user._id;

        const {
            checkoutId,
            expectedTotal,
        } = req.body;

        if (!transactionsEnabled()) {
            throw new CouponError(
                'Online payment is temporarily unavailable',
                503,
            );
        }

        if (
            typeof checkoutId !== 'string' ||
            !/^[a-zA-Z0-9_-]{10,100}$/.test(checkoutId)
        ) {
            throw new CouponError(
                'Valid checkout ID is required',
                400,
            );
        }

        if (
            typeof expectedTotal !== 'number' ||
            !Number.isFinite(expectedTotal) ||
            expectedTotal <= 0
        ) {
            throw new CouponError(
                'Valid expected total is required',
                400,
            );
        }

        const existingPayment = await Payment.findOne({
            user: userId,
            checkoutId,
            purpose: { $in: ORDER_PURPOSES },
        });

        if (existingPayment) {
            if (existingPayment.status === 'paid') {
                const order = await Order.findOne({
                    payment: existingPayment._id,
                    user: userId,
                });

                return res.json({
                    success: true,
                    alreadyPaid: true,
                    order,
                });
            }

            if (
                existingPayment.status !== 'created' ||
                !existingPayment.razorpayOrderId
            ) {
                return res.status(409).json({
                    success: false,
                    paymentId: existingPayment._id,
                    status: existingPayment.status,
                    message:
                        'Existing payment requires status verification',
                });
            }

            if (
                toPaise(existingPayment.amount) !==
                toPaise(expectedTotal)
            ) {
                throw new CouponError(
                    'Checkout amount has changed',
                    409,
                );
            }

            return res.json({
                success: true,
                data: getPaymentResponse(existingPayment),
            });
        }

        const preparedOrder = await prepareOrderData(
            req.body,
            userId,
        );

        let couponData = null;
        let discountAmount = 0;

        if (preparedOrder.couponCode) {
            session = await mongoose.startSession();

            session.startTransaction();

            try {
                const redemption = await redeemCoupon({
                    code: preparedOrder.couponCode,
                    userId,
                    subtotal: preparedOrder.subtotal,
                    orderType: preparedOrder.orderType,
                    session,
                });

                couponData = redemption.coupon.toObject
                    ? redemption.coupon.toObject()
                    : redemption.coupon;

                discountAmount =
                    redemption.discountAmount;
            } finally {
                if (session.inTransaction()) {
                    await session.abortTransaction();
                }

                await session.endSession();
                session = null;
            }
        }

        const bill = calculateOrderBill(
            preparedOrder,
            couponData,
            discountAmount,
        );

        const amount = toPaise(bill.total);

        if (
            !Number.isSafeInteger(amount) ||
            amount <= 0
        ) {
            throw new CouponError(
                'Invalid online payment amount',
                400,
            );
        }

        if (amount !== toPaise(expectedTotal)) {
            return res.status(409).json({
                success: false,

                code: 'ORDER_TOTAL_CHANGED',

                message:
                    'Order total has changed. Please review your cart.',

                data: {
                    pricingVersion: bill.pricingVersion,

                    items: bill.items,

                    foodSubtotal: bill.foodSubtotal,

                    addonsSubtotal: bill.addonsSubtotal,

                    subtotal: bill.subtotal,

                    discountAmount: bill.discountAmount,

                    discountedSubtotal:
                        bill.discountedSubtotal,

                    deliveryCharge: bill.deliveryCharge,

                    taxableAmount: bill.taxableAmount,

                    gstRate: bill.gstRate,

                    gstAmount: bill.gstAmount,

                    total: bill.total,
                },
            });
        }

        const paymentId = new mongoose.Types.ObjectId();

        let payment;

        try {
            payment = await Payment.create({
                _id: paymentId,
                user: userId,

                purpose:
                    preparedOrder.orderType === 'chakna'
                        ? 'chakna_order'
                        : 'food_order',

                amount: bill.total,
                currency: 'INR',
                checkoutId,

                orderSnapshot: {
                    ...bill,
                    couponCode: preparedOrder.couponCode,
                },

                status: 'created',
            });
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({
                    success: false,
                    message:
                        'Payment is already being created. Check its status before retrying.',
                });
            }

            throw error;
        }

        try {
            const razorpayOrder =
                await razorpay.orders.create({
                    amount,
                    currency: 'INR',

                    receipt: `food_${paymentId}`,

                    notes: {
                        userId: String(userId),
                        paymentId: String(paymentId),
                        orderType: preparedOrder.orderType,
                    },
                });

            payment.razorpayOrderId = razorpayOrder.id;

            await payment.save();

            return res.status(201).json({
                success: true,
                message: 'Payment order created',
                data: getPaymentResponse(payment),
            });
        } catch (error) {
            await Payment.updateOne(
                { _id: paymentId },
                {
                    $set: {
                        failureReason:
                            'Razorpay order creation requires reconciliation',
                    },
                },
            );

            console.error(
                'Razorpay order creation error:',
                error.message,
            );

            return res.status(503).json({
                success: false,
                paymentId,
                message:
                    'Payment creation could not be confirmed. Check payment status before retrying.',
            });
        }
    } catch (error) {
        return handleError(
            res,
            error,
            'Unable to create online payment',
        );
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

const confirmCapturedPayment = async (
    payment,
    capturedPayment,
) => {
    if (
        capturedPayment.order_id !==
        payment.razorpayOrderId ||
        capturedPayment.status !== 'captured' ||
        capturedPayment.currency !== payment.currency ||
        capturedPayment.amount !== toPaise(payment.amount) ||
        Number(capturedPayment.amount_refunded || 0) !== 0
    ) {
        throw new CouponError(
            'Payment is not captured or amount does not match',
            409,
        );
    }

    if (!transactionsEnabled()) {
        throw new CouponError(
            'Payment confirmation is temporarily unavailable',
            503,
        );
    }

    const session = await mongoose.startSession();

    let confirmedOrder = null;
    let newlyCreated = false;



    try {
        await session.withTransaction(
            async () => {
                confirmedOrder = null;
                newlyCreated = false;

                const currentPayment = await Payment.findOne({
                    _id: payment._id,
                    user: payment.user,
                    purpose: { $in: ORDER_PURPOSES },
                }).session(session);

                if (!currentPayment) {
                    throw new CouponError(
                        'Payment record not found',
                        404,
                    );
                }

                if (
                    currentPayment.convertedToCODAt &&
                    currentPayment.order
                ) {
                    confirmedOrder = await Order.findOne({
                        _id: currentPayment.order,
                        user: currentPayment.user,
                    }).session(session);

                    if (!confirmedOrder) {
                        throw new Error('Converted COD order is missing');
                    }

                    if (
                        currentPayment.razorpayPaymentId &&
                        currentPayment.razorpayPaymentId !== capturedPayment.id
                    ) {
                        throw new Error(
                            'Additional payment requires manual reconciliation',
                        );
                    }

                    if (currentPayment.status !== 'refunded') {
                        currentPayment.status = 'refund_pending';

                        currentPayment.razorpayPaymentId =
                            capturedPayment.id;

                        currentPayment.paidAt = new Date();

                        currentPayment.failureReason =
                            'Online payment captured after COD conversion';

                        await currentPayment.save({ session });
                    }

                    return;
                }

                if (currentPayment.status === 'paid') {
                    confirmedOrder = await Order.findOne({
                        payment: currentPayment._id,
                        user: currentPayment.user,
                    }).session(session);

                    if (!confirmedOrder) {
                        throw new Error(
                            'Paid payment has no linked order',
                        );
                    }

                    return;
                }

                if (currentPayment.status !== 'created') {
                    throw new CouponError(
                        'Payment requires manual review',
                        409,
                    );
                }

                const snapshot =
                    currentPayment.orderSnapshot;

                if (!snapshot) {
                    throw new Error(
                        'Order snapshot is missing',
                    );
                }

                const lockedUser =
                    await User.findOneAndUpdate(
                        {
                            _id: currentPayment.user,
                            isActive: true,
                        },
                        {
                            $inc: {
                                orderRevision: 1,
                            },
                        },
                        {
                            new: true,
                            session,
                        },
                    );

                if (!lockedUser) {
                    throw new CouponError(
                        'Customer account is unavailable',
                        403,
                    );
                }

                let couponData = null;
                let discountAmount = 0;

                if (snapshot.couponCode) {
                    const redemption = await redeemCoupon({
                        code: snapshot.couponCode,
                        userId: currentPayment.user,
                        subtotal: snapshot.subtotal,
                        orderType: snapshot.orderType,
                        session,
                    });

                    couponData = redemption.coupon;
                    discountAmount =
                        redemption.discountAmount;
                }

                const bill = calculateOrderBill(
                    snapshot,
                    couponData,
                    discountAmount,
                );

                if (
                    toPaise(bill.total) !==
                    capturedPayment.amount
                ) {
                    throw new CouponError(
                        'Coupon eligibility or order amount has changed',
                        409,
                    );
                }

                const [order] = await Order.create(
                    [
                        {
                            ...bill,

                            user: currentPayment.user,

                            payment: currentPayment._id,

                            paymentMethod: 'online',

                            paymentStatus: 'paid',

                            status: 'placed',

                            statusHistory: [
                                {
                                    status: 'placed',
                                    note:
                                        'Online payment verified successfully',
                                },
                            ],
                        },
                    ],
                    { session },
                );

                if (couponData) {
                    await recordCouponUsage({
                        coupon: couponData,
                        userId: currentPayment.user,
                        orderId: order._id,
                        subtotal: bill.subtotal,
                        discountAmount,
                        session,
                    });
                }

                currentPayment.order = order._id;

                currentPayment.razorpayPaymentId =
                    capturedPayment.id;

                currentPayment.status = 'paid';

                currentPayment.paidAt = new Date();

                currentPayment.failureReason = '';

                await currentPayment.save({ session });

                confirmedOrder = order;
                newlyCreated = true;
            },
            {
                readConcern: {
                    level: 'snapshot',
                },
                writeConcern: {
                    w: 'majority',
                },
                readPreference: 'primary',
            },
        );
    } catch (error) {
        if (
            error instanceof CouponError &&
            [400, 403, 409, 422].includes(
                error.statusCode,
            )
        ) {
            const updated = await Payment.findOneAndUpdate(
                {
                    _id: payment._id,
                    status: 'created',
                },
                {
                    $set: {
                        status: 'refund_pending',

                        razorpayPaymentId:
                            capturedPayment.id,

                        paidAt: new Date(),

                        failureReason: error.message,
                    },
                },
                { new: true },
            );

            if (updated) {
                throw new CouponError(
                    'Payment received but order could not be confirmed. Refund review is pending.',
                    409,
                );
            }

            const existingOrder = await Order.findOne({
                payment: payment._id,
                user: payment.user,
            });

            if (existingOrder) {
                return existingOrder;
            }
        }

        throw error;
    } finally {
        await session.endSession();
    }

    if (!confirmedOrder) {
        throw new Error(
            'Order confirmation is incomplete',
        );
    }

    if (newlyCreated) {
        return publishNewOrder(confirmedOrder);
    }

    return confirmedOrder;
};

export const verifyOrderPayment = async (req, res) => {
    try {
        const userId = req.user._id;

        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        } = req.body;

        if (
            typeof razorpay_order_id !== 'string' ||
            typeof razorpay_payment_id !== 'string' ||
            typeof razorpay_signature !== 'string'
        ) {
            throw new CouponError(
                'Payment verification details are required',
                400,
            );
        }

        const payment = await Payment.findOne({
            user: userId,
            razorpayOrderId: razorpay_order_id,
            purpose: { $in: ORDER_PURPOSES },
        });

        if (!payment) {
            throw new CouponError(
                'Payment record not found',
                404,
            );
        }

        if (
            !isValidSignature(
                payment.razorpayOrderId,
                razorpay_payment_id,
                razorpay_signature,
            )
        ) {
            throw new CouponError(
                'Invalid payment signature',
                400,
            );
        }

        const capturedPayment =
            await razorpay.payments.fetch(
                razorpay_payment_id,
            );

        const order = await confirmCapturedPayment(
            payment,
            capturedPayment,
        );

        return res.json({
            success: true,
            message:
                'Payment verified and order placed successfully',
            order,
        });
    } catch (error) {
        return handleError(
            res,
            error,
            'Unable to confirm payment. Please check payment status.',
        );
    }
};

export const getOrderPaymentStatus = async (req, res) => {
    try {
        const userId = req.user._id;
        const id = String(req.params.id || '').trim();

        const isPaymentId = /^[a-fA-F0-9]{24}$/.test(id);

        const isCheckoutId =
            /^[a-zA-Z0-9_-]{16,80}$/.test(id);

        if (!isPaymentId && !isCheckoutId) {
            return res.status(400).json({
                success: false,
                message: 'Invalid payment reference',
            });
        }

        const payment = await Payment.findOne({
            user: userId,
            purpose: {
                $in: ['food_order', 'chakna_order'],
            },
            ...(isPaymentId
                ? { _id: id }
                : { checkoutId: id }),
        });

        if (!payment) {
            return res.status(404).json({
                success: false,
                message: 'Payment not found',
            });
        }

        const order = payment.order
            ? await Order.findOne({
                _id: payment.order,
                user: userId,
            })
            : null;

        return res.status(200).json({
            success: true,
            data: {
                ...getPaymentResponse(payment),
                failureReason: payment.failureReason || '',
            },
            order,
        });
    } catch (error) {
        console.error('Payment Status Error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to check payment status',
        });
    }
};

export const recoverOrderPayment = async (req, res) => {
    try {
        const userId = req.user._id;

        const id = String(
            req.body?.checkoutId ||
            req.body?.paymentId ||
            req.params?.id ||
            '',
        ).trim();

        const isPaymentId = /^[a-fA-F0-9]{24}$/.test(id);

        const isCheckoutId =
            /^[a-zA-Z0-9_-]{10,100}$/.test(id);

        if (!isPaymentId && !isCheckoutId) {
            throw new CouponError(
                'Invalid payment reference',
                400,
            );
        }

        const payment = await Payment.findOne({
            user: userId,
            purpose: { $in: ORDER_PURPOSES },
            ...(isPaymentId
                ? { _id: id }
                : { checkoutId: id }),
        });

        if (!payment) {
            throw new CouponError(
                'Payment record not found',
                404,
            );
        }

        if (payment.status === 'paid') {
            const order = await Order.findOne({
                payment: payment._id,
                user: userId,
            });

            if (!order) {
                throw new Error('Linked order is missing');
            }

            return res.json({
                success: true,
                status: 'paid',
                data: getPaymentResponse(payment),
                order,
            });
        }

        if (payment.status !== 'created') {
            return res.status(409).json({
                success: false,
                status: payment.status,
                data: getPaymentResponse(payment),
                message: 'Payment requires manual review',
            });
        }

        if (!payment.razorpayOrderId) {
            return res.status(409).json({
                success: false,
                status: payment.status,
                message: 'Payment creation requires reconciliation',
            });
        }

        const payments = await razorpay.orders.fetchPayments(
            payment.razorpayOrderId,
        );

        const capturedPayment = (payments.items || []).find(
            item =>
                item.status === 'captured' &&
                item.order_id === payment.razorpayOrderId &&
                item.currency === payment.currency &&
                item.amount === toPaise(payment.amount) &&
                Number(item.amount_refunded || 0) === 0,
        );

        if (!capturedPayment) {
            const attempts = payments.items || [];

            const gatewayOrder = await razorpay.orders.fetch(
                payment.razorpayOrderId,
            );

            const hasUnconfirmedPayment = attempts.some(
                item => item.status !== 'failed',
            );

            const canResume =
                !hasUnconfirmedPayment &&
                ['created', 'attempted'].includes(gatewayOrder.status) &&
                Number(gatewayOrder.amount_paid) === 0 &&
                Number(payments.count) === attempts.length &&
                attempts.length < 10;

            return res.json({
                success: true,
                status: 'created',
                canResume,
                message: canResume
                    ? 'You can retry your payment.'
                    : 'Payment confirmation is pending.',
                data: getPaymentResponse(payment),
                order: null,
            });
        }

        const order = await confirmCapturedPayment(
            payment,
            capturedPayment,
        );

        return res.json({
            success: true,
            status: 'paid',
            message: 'Payment recovered successfully',
            order,
        });
    } catch (error) {
        return handleError(
            res,
            error,
            'Unable to recover payment',
        );
    }
};

export const switchToCOD = async (req, res) => {
    let session = null;

    try {
        const userId = req.user._id;

        const checkoutId = String(
            req.body?.checkoutId || '',
        ).trim();

        if (!/^[a-zA-Z0-9_-]{10,100}$/.test(checkoutId)) {
            throw new CouponError('Invalid checkout ID', 400);
        }

        if (!transactionsEnabled()) {
            throw new CouponError(
                'Payment conversion is temporarily unavailable',
                503,
            );
        }

        const payment = await Payment.findOne({
            user: userId,
            checkoutId,
            purpose: { $in: ORDER_PURPOSES },
        });

        if (!payment) {
            throw new CouponError('Payment not found', 404);
        }

        if (payment.order) {
            const order = await Order.findOne({
                _id: payment.order,
                user: userId,
            });

            if (!order) {
                throw new Error('Linked order not found');
            }

            return res.json({
                success: true,
                status: payment.status,
                order,
            });
        }

        if (
            payment.status !== 'created' ||
            !payment.razorpayOrderId
        ) {
            throw new CouponError(
                'Payment requires manual verification',
                409,
            );
        }

        const [gatewayOrder, gatewayPayments] =
            await Promise.all([
                razorpay.orders.fetch(
                    payment.razorpayOrderId,
                ),
                razorpay.orders.fetchPayments(
                    payment.razorpayOrderId,
                ),
            ]);

        const attempts = gatewayPayments.items || [];

        const capturedPayment = attempts.find(
            item =>
                item.status === 'captured' &&
                item.order_id === payment.razorpayOrderId &&
                item.currency === payment.currency &&
                item.amount === toPaise(payment.amount) &&
                Number(item.amount_refunded || 0) === 0,
        );

        if (capturedPayment) {
            const order = await confirmCapturedPayment(
                payment,
                capturedPayment,
            );

            return res.json({
                success: true,
                status: 'paid',
                message: 'Online payment already completed',
                order,
            });
        }

        const hasUnconfirmedPayment = attempts.some(
            item => item.status !== 'failed',
        );

        const canSwitch =
            !hasUnconfirmedPayment &&
            ['created', 'attempted'].includes(
                gatewayOrder.status,
            ) &&
            Number(gatewayOrder.amount_paid) === 0 &&
            Number(gatewayPayments.count) === attempts.length &&
            attempts.length < 10;

        if (!canSwitch) {
            throw new CouponError(
                'Your online payment may still be processing. Please check its status before switching to COD.',
                409,
            );
        }

        session = await mongoose.startSession();

        let confirmedOrder = null;
        let newlyCreated = false;
        let finalStatus = '';

        await session.withTransaction(
            async () => {
                confirmedOrder = null;
                newlyCreated = false;
                finalStatus = '';

                const currentPayment = await Payment.findOne({
                    _id: payment._id,
                    user: userId,
                    purpose: { $in: ORDER_PURPOSES },
                }).session(session);

                if (!currentPayment) {
                    throw new CouponError(
                        'Payment record not found',
                        404,
                    );
                }

                if (currentPayment.order) {
                    confirmedOrder = await Order.findOne({
                        _id: currentPayment.order,
                        user: userId,
                    }).session(session);

                    if (!confirmedOrder) {
                        throw new Error('Linked order is missing');
                    }

                    finalStatus = currentPayment.status;
                    return;
                }

                if (currentPayment.status !== 'created') {
                    throw new CouponError(
                        'Payment status has changed',
                        409,
                    );
                }

                const snapshot = currentPayment.orderSnapshot;

                if (!snapshot) {
                    throw new Error('Order snapshot is missing');
                }

                const lockedUser = await User.findOneAndUpdate(
                    {
                        _id: userId,
                        isActive: true,
                    },
                    {
                        $inc: {
                            orderRevision: 1,
                        },
                    },
                    {
                        new: true,
                        session,
                    },
                );

                if (!lockedUser) {
                    throw new CouponError(
                        'Customer account is unavailable',
                        403,
                    );
                }

                let couponData = null;
                let discountAmount = 0;

                if (snapshot.couponCode) {
                    const redemption = await redeemCoupon({
                        code: snapshot.couponCode,
                        userId,
                        subtotal: snapshot.subtotal,
                        orderType: snapshot.orderType,
                        session,
                    });

                    couponData = redemption.coupon;
                    discountAmount = redemption.discountAmount;
                }

                const bill = calculateOrderBill(
                    snapshot,
                    couponData,
                    discountAmount,
                );

                if (
                    toPaise(bill.total) !==
                    toPaise(currentPayment.amount)
                ) {
                    throw new CouponError(
                        'Order amount has changed. Please contact support.',
                        409,
                    );
                }

                const [order] = await Order.create(
                    [
                        {
                            ...bill,
                            user: userId,
                            payment: currentPayment._id,
                            paymentMethod: 'cod',
                            paymentStatus: 'pending',
                            status: 'placed',
                            statusHistory: [
                                {
                                    status: 'placed',
                                    note: 'Online checkout converted to COD',
                                },
                            ],
                        },
                    ],
                    { session },
                );

                if (couponData) {
                    await recordCouponUsage({
                        coupon: couponData,
                        userId,
                        orderId: order._id,
                        subtotal: bill.subtotal,
                        discountAmount,
                        session,
                    });
                }

                currentPayment.order = order._id;
                currentPayment.status = 'converted_to_cod';
                currentPayment.convertedToCODAt = new Date();
                currentPayment.cancellationReason =
                    'Customer switched to Cash on Delivery';

                await currentPayment.save({ session });

                confirmedOrder = order;
                newlyCreated = true;
                finalStatus = 'converted_to_cod';
            },
            {
                readConcern: {
                    level: 'snapshot',
                },
                writeConcern: {
                    w: 'majority',
                },
                readPreference: 'primary',
            },
        );

        if (!confirmedOrder) {
            throw new Error('COD confirmation is incomplete');
        }

        if (newlyCreated) {
            confirmedOrder = await publishNewOrder(
                confirmedOrder,
            );
        }

        return res.json({
            success: true,
            status: finalStatus,
            message: 'Order confirmed successfully',
            order: confirmedOrder,
        });
    } catch (error) {
        return handleError(
            res,
            error,
            'Unable to switch to Cash on Delivery',
        );
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

export const razorpayWebhook = async (req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

        if (!secret) {
            return res.status(503).json({
                success: false,
                message: 'Webhook configuration unavailable',
            });
        }

        const signature = req.headers['x-razorpay-signature'];

        if (
            typeof signature !== 'string' ||
            !/^[a-fA-F0-9]{64}$/.test(signature) ||
            !Buffer.isBuffer(req.body)
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid webhook request',
            });
        }

        const expectedSignature = crypto
            .createHmac('sha256', secret)
            .update(req.body)
            .digest();

        const receivedSignature = Buffer.from(
            signature,
            'hex',
        );

        if (
            !crypto.timingSafeEqual(
                expectedSignature,
                receivedSignature,
            )
        ) {
            return res.status(401).json({
                success: false,
                message: 'Invalid webhook signature',
            });
        }

        let event;

        try {
            event = JSON.parse(req.body.toString('utf8'));
        } catch {
            return res.status(400).json({
                success: false,
                message: 'Invalid webhook payload',
            });
        }

        console.log('Razorpay Webhook:', event.event);

        const REFUND_EVENTS = [
            'refund.created',
            'refund.processed',
            'refund.failed',
        ];

        if (REFUND_EVENTS.includes(event.event)) {
            const refundEntity =
                event.payload?.refund?.entity;

            if (!refundEntity?.id || !refundEntity?.payment_id) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid refund webhook payload',
                });
            }

            const result = await handleRefundWebhook(
                refundEntity,
            );

            console.log('Refund Webhook Processed:', result);

            return res.status(200).json({
                success: true,
                message: result.ignored
                    ? 'Refund event ignored'
                    : 'Refund synchronized successfully',
                data: result,
            });
        }

        if (event.event !== 'payment.captured') {
            return res.status(200).json({
                success: true,
                message: 'Event ignored',
            });
        }

        const entity = event.payload?.payment?.entity;

        if (
            !entity?.id ||
            !entity?.order_id
        ) {
            return res.status(400).json({
                success: false,
                message: 'Payment details missing',
            });
        }

        const payment = await Payment.findOne({
            razorpayOrderId: entity.order_id,
        });

        if (!payment) {
            console.error(
                'Webhook payment record not found:',
                entity.order_id,
            );

            return res.status(503).json({
                success: false,
                message: 'Payment reconciliation required',
            });
        }

        if (!ORDER_PURPOSES.includes(payment.purpose)) {
            return res.status(200).json({
                success: true,
                message: 'Payment purpose not handled',
            });
        }

        const capturedPayment =
            await razorpay.payments.fetch(entity.id);

        if (
            capturedPayment.order_id !==
            payment.razorpayOrderId ||
            capturedPayment.currency !== payment.currency ||
            capturedPayment.amount !== toPaise(payment.amount)
        ) {
            console.error(
                'Webhook payment mismatch:',
                entity.id,
            );

            return res.status(409).json({
                success: false,
                message: 'Payment details mismatch',
            });
        }

        if (
            payment.razorpayPaymentId === capturedPayment.id &&
            (
                (payment.status === 'paid' && payment.order) ||
                payment.status === 'refund_pending' ||
                payment.status === 'refunded'
            )
        ) {
            return res.status(200).json({
                success: true,
                message: 'Payment already processed',
            });
        }

        if (
            capturedPayment.status !== 'captured' ||
            Number(capturedPayment.amount_refunded || 0) !== 0
        ) {
            return res.status(409).json({
                success: false,
                message: 'Payment requires reconciliation',
            });
        }

        try {
            await confirmCapturedPayment(
                payment,
                capturedPayment,
            );
        } catch (error) {
            const latestPayment = await Payment.findById(
                payment._id,
            );

            if (
                latestPayment?.status === 'refund_pending' &&
                latestPayment.razorpayPaymentId ===
                capturedPayment.id
            ) {
                return res.status(200).json({
                    success: true,
                    message: 'Payment recorded for refund review',
                });
            }

            throw error;
        }

        const updatedPayment = await Payment.findById(
            payment._id,
        );

        const processed =
            updatedPayment?.razorpayPaymentId ===
            capturedPayment.id &&
            (
                (
                    updatedPayment.status === 'paid' &&
                    updatedPayment.order
                ) ||
                updatedPayment.status === 'refund_pending' ||
                updatedPayment.status === 'refunded'
            );

        if (!processed) {
            return res.status(503).json({
                success: false,
                message: 'Payment processing incomplete',
            });
        }

        console.log('Webhook Processed:', {
            paymentId: String(updatedPayment._id),
            status: updatedPayment.status,
        });

        return res.status(200).json({
            success: true,
            message: 'Webhook processed successfully',
        });
    } catch (error) {
        console.error(
            'Razorpay Webhook Error:',
            error.message,
        );

        return res.status(500).json({
            success: false,
            message: 'Webhook processing failed',
        });
    }
};