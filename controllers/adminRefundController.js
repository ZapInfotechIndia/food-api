import mongoose from 'mongoose';

import Refund from '../models/Refund.js';

import {
    processRefund,
    syncRefundStatus,
} from '../services/refundService.js';
import {
    recoverRefund,
} from '../services/refundRecoveryService.js';

const handleError = (res, error) => {
    console.error('Refund Error:', error.message);

    return res.status(error.statusCode || 500).json({
        success: false,
        message: error.statusCode
            ? error.message
            : 'Unable to process refund request',
    });
};

export const getRefundStats = async (req, res) => {
    try {
        const stats = await Refund.aggregate([
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 },
                    amount: { $sum: '$amount' },
                },
            },
        ]);

        const data = {
            totalRefunds: 0,
            pending: 0,
            processing: 0,
            processed: 0,
            failed: 0,
            reviewRequired: 0,
            totalRefundedAmount: 0,
            pendingRefundAmount: 0,
        };

        for (const item of stats) {
            data.totalRefunds += item.count;

            if (item._id === 'review_required') {
                data.reviewRequired = item.count;
            } else {
                data[item._id] = item.count;
            }

            if (item._id === 'processed') {
                data.totalRefundedAmount += item.amount;
            } else {
                data.pendingRefundAmount += item.amount;
            }
        }

        return res.json({
            success: true,
            data,
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const getRefunds = async (req, res) => {
    try {
        const page = Math.min(
            10000,
            Math.max(1, parseInt(req.query.page) || 1),
        );

        const limit = Math.min(
            100,
            Math.max(1, parseInt(req.query.limit) || 20),
        );

        const filter = {};

        const statuses = [
            'pending',
            'processing',
            'processed',
            'failed',
            'review_required',
        ];

        if (statuses.includes(req.query.status)) {
            filter.status = req.query.status;
        }

        const [data, total] = await Promise.all([
            Refund.find(filter)
                .populate('user', 'name mobile')
                .populate(
                    'order',
                    'orderNumber total paymentMethod status',
                )
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),

            Refund.countDocuments(filter),
        ]);

        return res.json({
            success: true,
            data,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
                hasMore: page * limit < total,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const getRefundById = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid refund ID',
            });
        }

        const refund = await Refund.findById(
            req.params.id,
        )
            .populate('user', 'name mobile email')
            .populate(
                'order',
                'orderNumber total paymentMethod paymentStatus status',
            )
            .populate(
                'payment',
                'amount status purpose razorpayOrderId razorpayPaymentId',
            )
            .populate('initiatedBy', 'name email');

        if (!refund) {
            return res.status(404).json({
                success: false,
                message: 'Refund not found',
            });
        }

        return res.json({
            success: true,
            data: refund,
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const initiateRefund = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid refund ID',
            });
        }

        const refund = await processRefund(
            req.params.id,
            req.admin._id,
        );

        return res.json({
            success: true,
            message: 'Refund request submitted',
            data: refund,
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const checkRefundStatus = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid refund ID',
            });
        }

        const refund = await recoverRefund(
            req.params.id,
        );

        return res.json({
            success: true,
            message: 'Refund status synchronized',
            data: refund,
        });
    } catch (error) {
        return handleError(res, error);
    }
};