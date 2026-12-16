import mongoose from 'mongoose';

const refundSchema = new mongoose.Schema(
    {
        payment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Payment',
            required: true,
            unique: true,
        },

        order: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Order',
            default: null,
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },

        razorpayPaymentId: {
            type: String,
            required: true,
            unique: true,
        },

        razorpayRefundId: {
            type: String,
            default: undefined,
            unique: true,
            sparse: true,
        },

        amount: {
            type: Number,
            required: true,
            min: 1,
        },

        currency: {
            type: String,
            default: 'INR',
        },

        reason: {
            type: String,
            required: true,
        },

        status: {
            type: String,
            enum: [
                'pending',
                'processing',
                'processed',
                'failed',
                'review_required',
            ],
            default: 'pending',
            index: true,
        },

        notificationEvents: {
            type: [String],
            default: [],
        },

        initiatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        initiatedAt: {
            type: Date,
            default: null,
        },

        processedAt: {
            type: Date,
            default: null,
        },

        failureReason: {
            type: String,
            default: '',
        },

        lastCheckedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true },
);

refundSchema.index({
    status: 1,
    createdAt: -1,
});

refundSchema.index({
    user: 1,
    createdAt: -1,
    _id: -1,
});

refundSchema.index({
    user: 1,
    status: 1,
    createdAt: -1,
});

refundSchema.index({
    user: 1,
    order: 1,
});

export default mongoose.model(
    'Refund',
    refundSchema,
);