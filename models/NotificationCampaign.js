import mongoose from 'mongoose';

const notificationCampaignSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },

        body: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },

        type: {
            type: String,
            enum: ['promotion', 'system'],
            default: 'promotion',
        },

        image: {
            type: String,
            default: '',
        },

        audience: {
            type: String,
            enum: ['all', 'single', 'selected'],
            required: true,
        },

        recipients: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],

        actionType: {
            type: String,
            enum: [
                'none',
                'food',
                'chakna',
                'tiffin',
                'product',
            ],
            default: 'none',
        },

        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Menu',
            default: null,
        },

        status: {
            type: String,
            enum: [
                'processing',
                'completed',
                'partial',
                'failed',
            ],
            default: 'processing',
            index: true,
        },

        stats: {
            totalUsers: {
                type: Number,
                default: 0,
            },

            processedUsers: {
                type: Number,
                default: 0,
            },

            failedUsers: {
                type: Number,
                default: 0,
            },

            savedNotifications: {
                type: Number,
                default: 0,
            },

            totalTokens: {
                type: Number,
                default: 0,
            },

            successCount: {
                type: Number,
                default: 0,
            },

            failureCount: {
                type: Number,
                default: 0,
            },
        },

        sentBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        sentAt: {
            type: Date,
            default: null,
        },

        errorMessage: {
            type: String,
            default: '',
        },
    },
    {
        timestamps: true,
    },
);

notificationCampaignSchema.index({
    createdAt: -1,
});

export default mongoose.model(
    'NotificationCampaign',
    notificationCampaignSchema,
);