import mongoose from 'mongoose';
import Refund from '../models/Refund.js';

const REFUND_STATUSES = [
    'pending',
    'processing',
    'processed',
    'failed',
    'review_required',
];

const STATUS_CONFIG = {
    pending: {
        label: 'Refund Requested',
        message: 'Your refund request is awaiting approval.',
    },

    processing: {
        label: 'Refund Processing',
        message: 'Your refund is being processed.',
    },

    processed: {
        label: 'Refund Processed',
        message: 'Your refund has been processed to the original payment source. Bank processing time may vary.',
    },

    failed: {
        label: 'Refund Delayed',
        message: 'Your refund requires additional verification. Please contact support.',
    },

    review_required: {
        label: 'Under Review',
        message: 'We are verifying your refund with the payment gateway.',
    },
};

const REFUND_FIELDS = [
    '_id',
    'order',
    'amount',
    'currency',
    'status',
    'razorpayRefundId',
    'createdAt',
    'initiatedAt',
    'processedAt',
    'updatedAt',
].join(' ');

const ORDER_FIELDS = [
    '_id',
    'orderNumber',
    'orderType',
    'total',
    'status',
    'paymentMethod',
    'paymentStatus',
    'createdAt',
].join(' ');

const roundMoney = value =>
    Math.round(Number(value || 0) * 100) / 100;

const formatRefund = refund => {
    const config = STATUS_CONFIG[refund.status] || {
        label: 'Status Unavailable',
        message: 'Please contact customer support.',
    };

    const order =
        refund.order &&
        typeof refund.order === 'object' &&
        refund.order.orderNumber
            ? refund.order
            : null;

    return {
        _id: refund._id,

        order: order
            ? {
                _id: order._id,
                orderNumber: order.orderNumber,
                orderType: order.orderType,
                total: order.total,
                status: order.status,
                paymentMethod: order.paymentMethod,
                paymentStatus: order.paymentStatus,
                createdAt: order.createdAt,
            }
            : null,

        amount: refund.amount,
        currency: refund.currency || 'INR',

        status: refund.status,
        statusLabel: config.label,
        statusMessage: config.message,

        refundMethod: 'original_payment_source',

        refundMethodLabel:
            'Original Payment Source',

        razorpayRefundId:
            refund.razorpayRefundId || null,

        createdAt: refund.createdAt,
        initiatedAt: refund.initiatedAt || null,
        processedAt: refund.processedAt || null,
        updatedAt: refund.updatedAt,

        isCompleted:
            refund.status === 'processed',

        requiresSupport: [
            'failed',
            'review_required',
        ].includes(refund.status),

        isCODConversionRefund:
            order?.paymentMethod === 'cod',

        timeline: [
            {
                key: 'requested',
                title: 'Refund Requested',
                completed: true,
                date: refund.createdAt,
            },
            {
                key: 'initiated',
                title: 'Refund Initiated',
                completed: Boolean(
                    refund.razorpayRefundId ||
                    refund.status === 'processed'
                ),
                date: refund.initiatedAt || null,
            },
            {
                key: 'processed',
                title: 'Refund Processed',
                completed:
                    refund.status === 'processed',
                date: refund.processedAt || null,
            },
        ],
    };
};

export const getMyRefundStats = async (req, res) => {
    try {
        const userId = new mongoose.Types.ObjectId(
            String(req.user._id),
        );

        const results = await Refund.aggregate([
            {
                $match: {
                    user: userId,
                },
            },
            {
                $group: {
                    _id: '$status',
                    count: {
                        $sum: 1,
                    },
                    amount: {
                        $sum: '$amount',
                    },
                },
            },
        ]);

        const stats = {
            totalRefunds: 0,
            pending: 0,
            processing: 0,
            processed: 0,
            failed: 0,
            reviewRequired: 0,
            totalRefundedAmount: 0,
            outstandingRefundAmount: 0,
        };

        for (const item of results) {
            stats.totalRefunds += item.count;

            switch (item._id) {
                case 'pending':
                    stats.pending = item.count;
                    break;

                case 'processing':
                    stats.processing = item.count;
                    break;

                case 'processed':
                    stats.processed = item.count;
                    break;

                case 'failed':
                    stats.failed = item.count;
                    break;

                case 'review_required':
                    stats.reviewRequired = item.count;
                    break;
            }

            if (item._id === 'processed') {
                stats.totalRefundedAmount += item.amount;
            } else {
                stats.outstandingRefundAmount += item.amount;
            }
        }

        stats.totalRefundedAmount = roundMoney(
            stats.totalRefundedAmount,
        );

        stats.outstandingRefundAmount = roundMoney(
            stats.outstandingRefundAmount,
        );

        return res.json({
            success: true,
            data: stats,
        });
    } catch (error) {
        console.error(
            'Customer Refund Stats Error:',
            error.message,
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch refund statistics',
        });
    }
};

export const getMyRefunds = async (req, res) => {
    try {
        const page = Math.min(
            10000,
            Math.max(
                1,
                parseInt(req.query.page, 10) || 1,
            ),
        );

        const limit = Math.min(
            50,
            Math.max(
                1,
                parseInt(req.query.limit, 10) || 20,
            ),
        );

        const {status} = req.query;

        const filter = {
            user: req.user._id,
        };

        if (status && status !== 'all') {
            if (status === 'active') {
                filter.status = {
                    $in: [
                        'pending',
                        'processing',
                        'failed',
                        'review_required',
                    ],
                };
            } else {
                if (!REFUND_STATUSES.includes(status)) {
                    return res.status(400).json({
                        success: false,
                        message: 'Invalid refund status',
                    });
                }

                filter.status = status;
            }
        }

        const [refunds, total] = await Promise.all([
            Refund.find(filter)
                .select(REFUND_FIELDS)
                .populate({
                    path: 'order',
                    select: ORDER_FIELDS,
                    match: {
                        user: req.user._id,
                    },
                })
                .sort({
                    createdAt: -1,
                    _id: -1,
                })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            Refund.countDocuments(filter),
        ]);

        return res.json({
            success: true,
            data: refunds.map(formatRefund),

            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
                hasMore: page * limit < total,
            },
        });
    } catch (error) {
        console.error(
            'Customer Refund Listing Error:',
            error.message,
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch refunds',
        });
    }
};

export const getMyRefundById = async (req, res) => {
    try {
        const {id} = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid refund ID',
            });
        }

        const refund = await Refund.findOne({
            _id: id,
            user: req.user._id,
        })
            .select(REFUND_FIELDS)
            .populate({
                path: 'order',
                select: ORDER_FIELDS,
                match: {
                    user: req.user._id,
                },
            })
            .lean();

        if (!refund) {
            return res.status(404).json({
                success: false,
                message: 'Refund not found',
            });
        }

        return res.json({
            success: true,
            data: formatRefund(refund),
        });
    } catch (error) {
        console.error(
            'Customer Refund Details Error:',
            error.message,
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch refund details',
        });
    }
};

export const getMyOrderRefund = async (req, res) => {
    try {
        const {orderId} = req.params;

        if (!mongoose.isValidObjectId(orderId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order ID',
            });
        }

        const refunds = await Refund.find({
            order: orderId,
            user: req.user._id,
        })
            .select(REFUND_FIELDS)
            .populate({
                path: 'order',
                select: ORDER_FIELDS,
                match: {
                    user: req.user._id,
                },
            })
            .sort({
                createdAt: -1,
                _id: -1,
            })
            .lean();

        return res.json({
            success: true,
            data: refunds
                .filter(refund => refund.order)
                .map(formatRefund),
        });
    } catch (error) {
        console.error(
            'Customer Order Refund Error:',
            error.message,
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch order refunds',
        });
    }
};