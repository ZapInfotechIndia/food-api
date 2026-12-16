import mongoose from 'mongoose';
import Order from '../models/Order.js';
import { getIO } from '../sockets/socket.js';

import {
    ORDER_STATUSES,
    ORDER_STATUS_LABELS,
    ORDER_STATUS_TRANSITIONS,
    ACTIVE_ORDER_STATUSES,
} from '../utils/orderStatus.js';
import {
    CouponError,
    restoreCouponUsage,
} from '../utils/couponRedemption.js';
import {
    notifyOrderStatus,
} from '../services/orderNotificationService.js';
import Refund from '../models/Refund.js';

import {
    prepareCancellationRefund,
} from '../services/orderCancellationRefundService.js';
import {
    notifyRefundStatus,
} from '../services/refundNotificationService.js';

const escapeRegex = value =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getTodayRange = () => {
    const offset = 330 * 60 * 1000;
    const now = new Date(Date.now() + offset);

    now.setUTCHours(0, 0, 0, 0);

    const start = new Date(now.getTime() - offset);
    const end = new Date(start.getTime() + 86400000);

    return { start, end };
};

const STATUS_DATE_FIELDS = {
    accepted: 'acceptedAt',
    preparing: 'preparingAt',
    ready: 'readyAt',
    out_for_delivery: 'dispatchedAt',
    delivered: 'deliveredAt',
    cancelled: 'cancelledAt',
};

const emitOrderUpdate = order => {
    try {
        const socket = getIO();

        const history = order.statusHistory || [];

        const lastHistory =
            history[history.length - 1];

        const payload = {
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: order.status,
            statusLabel:
                ORDER_STATUS_LABELS[order.status],
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            cancelReason: order.cancelReason || '',
            note: lastHistory?.note || '',
            updatedAt: order.updatedAt,
        };

        socket
            .to(`order:${order._id}`)
            .to(`user:${order.user}`)
            .emit('order_status_updated', payload);

        socket.to('admins').emit(
            'admin_order_updated',
            {
                order,
            },
        );
    } catch (error) {
        console.error(
            'Order socket error:',
            error.message,
        );
    }
};
export const getAdminOrders = async (req, res) => {
    try {
        const {
            status,
            search,
            orderType,
            paymentStatus,
            date,
        } = req.query;

        const page = Math.max(
            1,
            parseInt(req.query.page, 10) || 1,
        );

        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit, 10) || 20),
        );

        const filter = {};

        if (status === 'active') {
            filter.status = { $in: ACTIVE_ORDER_STATUSES };
        } else if (status && status !== 'all') {
            if (!ORDER_STATUSES.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid order status',
                });
            }

            filter.status = status;
        }

        if (['food', 'chakna'].includes(orderType)) {
            filter.orderType = orderType;
        }

        if (
            [
                'pending',
                'paid',
                'failed',
                'refund_pending',
                'refunded',
            ].includes(
                paymentStatus,
            )
        ) {
            filter.paymentStatus = paymentStatus;
        }

        if (date === 'today') {
            const { start, end } = getTodayRange();

            filter.createdAt = {
                $gte: start,
                $lt: end,
            };
        }

        if (typeof search === 'string' && search.trim()) {
            const keyword = escapeRegex(
                search.trim().slice(0, 100),
            );

            filter.$or = [
                {
                    orderNumber: {
                        $regex: keyword,
                        $options: 'i',
                    },
                },
                {
                    'customer.name': {
                        $regex: keyword,
                        $options: 'i',
                    },
                },
                {
                    'customer.mobile': {
                        $regex: keyword,
                        $options: 'i',
                    },
                },
            ];
        }

        const [orders, total] = await Promise.all([
            Order.find(filter)
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            Order.countDocuments(filter),
        ]);

        return res.json({
            success: true,
            orders,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
                hasMore: page * limit < total,
            },
        });
    } catch (error) {
        console.error('Admin orders error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch orders',
        });
    }
};

export const getAdminOrderStats = async (req, res) => {
    try {
        const { start, end } = getTodayRange();

        const [
            statusCounts,
            todayOrders,
            todayDelivered,
            todayCancelled,
            revenueResult,
            totalRevenueResult,
        ] = await Promise.all([
            Order.aggregate([
                {
                    $group: {
                        _id: '$status',
                        count: { $sum: 1 },
                    },
                },
            ]),

            Order.countDocuments({
                createdAt: { $gte: start, $lt: end },
            }),

            Order.countDocuments({
                status: 'delivered',
                deliveredAt: { $gte: start, $lt: end },
            }),

            Order.countDocuments({
                status: 'cancelled',
                cancelledAt: { $gte: start, $lt: end },
            }),

            Order.aggregate([
                {
                    $match: {
                        status: 'delivered',
                        deliveredAt: { $gte: start, $lt: end },
                    },
                },
                {
                    $group: {
                        _id: null,
                        revenue: { $sum: '$total' },
                    },
                },
            ]),

            Order.aggregate([
                {
                    $match: {
                        status: 'delivered',
                    },
                },
                {
                    $group: {
                        _id: null,
                        revenue: { $sum: '$total' },
                    },
                },
            ]),
        ]);

        const counts = Object.fromEntries(
            ORDER_STATUSES.map(status => [status, 0]),
        );

        statusCounts.forEach(item => {
            counts[item._id] = item.count;
        });

        const activeOrders = ACTIVE_ORDER_STATUSES.reduce(
            (sum, status) => sum + counts[status],
            0,
        );

        return res.json({
            success: true,
            stats: {
                totalOrders: statusCounts.reduce(
                    (sum, item) => sum + item.count,
                    0,
                ),
                totalRevenue: totalRevenueResult[0]?.revenue || 0,
                activeOrders,
                newOrders: counts.placed,
                accepted: counts.accepted,
                preparing: counts.preparing,
                ready: counts.ready,
                outForDelivery: counts.out_for_delivery,
                delivered: counts.delivered,
                cancelled: counts.cancelled,
                todayOrders,
                todayDelivered,
                todayCancelled,
                todayRevenue: revenueResult[0]?.revenue || 0,
            },
        });
    } catch (error) {
        console.error('Order stats error:', error);

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch order statistics',
        });
    }
};

export const getAdminOrderById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order ID',
            });
        }

        const order = await Order.findById(req.params.id)
            .populate('user', 'name mobile email')
            .populate(
                'statusHistory.updatedBy',
                'name email',
            )
            .lean();

        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
            });
        }

        const refund = await Refund.findOne({
            order: order._id,
            payment: order.payment,
        })
            .select(
                '_id amount currency status reason razorpayRefundId createdAt initiatedAt processedAt lastCheckedAt',
            )
            .lean();

        return res.json({
            success: true,
            order,
            refund: refund || null,
            allowedStatuses:
                ORDER_STATUS_TRANSITIONS[
                order.status
                ] || [],
        });
    } catch (error) {
        console.error(
            'Admin order details error:',
            error,
        );

        return res.status(500).json({
            success: false,
            message: 'Unable to fetch order details',
        });
    }
};

export const updateAdminOrderStatus = async (
    req,
    res,
) => {
    let session = null;

    try {
        const { id } = req.params;
        const { status, note } = req.body;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order ID',
            });
        }

        if (!ORDER_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order status',
            });
        }

        const safeNote =
            typeof note === 'string'
                ? note.trim().slice(0, 500)
                : '';

        if (status === 'cancelled' && !safeNote) {
            return res.status(400).json({
                success: false,
                message: 'Cancellation reason is required',
            });
        }

        const initialOrder =
            await Order.findById(id);

        if (!initialOrder) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
            });
        }

        if (
            status === 'cancelled' &&
            initialOrder.status === 'cancelled'
        ) {
            const existingRefund =
                await Refund.findOne({
                    order: initialOrder._id,
                    payment: initialOrder.payment,
                }).lean();

            return res.json({
                success: true,
                message: 'Order already cancelled',
                order: initialOrder,
                refund: existingRefund || null,
                allowedStatuses: [],
            });
        }

        const initialAllowedStatuses =
            ORDER_STATUS_TRANSITIONS[
            initialOrder.status
            ] || [];

        if (!initialAllowedStatuses.includes(status)) {
            return res.status(409).json({
                success: false,
                message:
                    `Cannot change order from ${initialOrder.status} to ${status}`,
                allowedStatuses:
                    initialAllowedStatuses,
            });
        }

        const requiresTransaction =
            status === 'cancelled';

        let order = null;
        let refund = null;

        const performUpdate = async activeSession => {
            refund = null;

            const existingOrder =
                await Order.findById(id)
                    .session(activeSession);

            if (!existingOrder) {
                throw new CouponError(
                    'Order not found',
                    404,
                );
            }

            if (
                existingOrder.status !==
                initialOrder.status
            ) {
                throw new CouponError(
                    'Order was updated by another administrator. Please refresh.',
                    409,
                );
            }

            const allowedStatuses =
                ORDER_STATUS_TRANSITIONS[
                existingOrder.status
                ] || [];

            if (!allowedStatuses.includes(status)) {
                throw new CouponError(
                    `Cannot change order from ${existingOrder.status} to ${status}`,
                    409,
                );
            }

            const now = new Date();

            const updateFields = {
                status,
            };

            const dateField =
                STATUS_DATE_FIELDS[status];

            if (dateField) {
                updateFields[dateField] = now;
            }

            if (status === 'cancelled') {
                updateFields.cancelReason = safeNote;

                refund =
                    await prepareCancellationRefund({
                        order: existingOrder,
                        reason: safeNote,
                        session: activeSession,
                    });

                if (refund) {
                    updateFields.paymentStatus =
                        'refund_pending';
                }
            }

            order = await Order.findOneAndUpdate(
                {
                    _id: id,
                    status: existingOrder.status,
                    paymentStatus:
                        existingOrder.paymentStatus,
                },
                {
                    $set: updateFields,
                    $push: {
                        statusHistory: {
                            status,
                            note:
                                safeNote ||
                                ORDER_STATUS_LABELS[status],
                            updatedBy: req.admin._id,
                            updatedAt: now,
                        },
                    },
                },
                {
                    new: true,
                    runValidators: true,
                    session: activeSession,
                },
            );

            if (!order) {
                throw new CouponError(
                    'Order was updated. Please refresh.',
                    409,
                );
            }

            if (
                status === 'cancelled' &&
                order.coupon?.couponId
            ) {
                const restoredUsage =
                    await restoreCouponUsage({
                        orderId: order._id,
                        session: activeSession,
                    });

                if (!restoredUsage) {
                    throw new CouponError(
                        'Coupon usage record not found. Please check order data.',
                        409,
                    );
                }
            }
        };

        if (requiresTransaction) {
            session = await mongoose.startSession();

            await session.withTransaction(
                async () => {
                    await performUpdate(session);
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
        } else {
            await performUpdate(null);
        }

        emitOrderUpdate(order);

        notifyOrderStatus(order).catch(error => {
            console.error(
                'Order Status Notification Error:',
                error.message,
            );
        });

        if (refund) {
            try {
                const socket = getIO();

                socket.to('admins').emit(
                    'admin_refund_created',
                    {
                        refundId: refund._id,
                        orderId: order._id,
                        orderNumber: order.orderNumber,
                        amount: refund.amount,
                        status: refund.status,
                    },
                );
            } catch (error) {
                console.error(
                    'Refund Socket Error:',
                    error.message,
                );
            }
        }

        if (refund?._id) {
            void notifyRefundStatus(refund._id);
        }

        return res.json({
            success: true,
            message: refund
                ? 'Order cancelled. Refund request created.'
                : ORDER_STATUS_LABELS[status],
            order,
            refund: refund || null,
            allowedStatuses:
                ORDER_STATUS_TRANSITIONS[status] || [],
        });
    } catch (error) {
        console.error(
            'Admin status update error:',
            error,
        );

        if (error instanceof CouponError) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    'Refund record conflict. Please refresh order details.',
            });
        }

        if (error.code === 20) {
            return res.status(503).json({
                success: false,
                message:
                    'Database transaction support is unavailable',
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to update order status',
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};

export const cancelAdminOrder = async (req, res) => {
    req.body = {
        status: 'cancelled',
        note: req.body?.reason,
    };

    return updateAdminOrderStatus(req, res);
};

