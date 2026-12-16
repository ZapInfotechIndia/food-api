import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import DeviceToken from '../models/DeviceToken.js';

const getIdentity = req => {
    if (req.admin?._id) {
        return {
            userId: req.admin._id,
            appType: 'admin',
        };
    }

    if (req.user?._id) {
        return {
            userId: req.user._id,
            appType: 'customer',
        };
    }

    return null;
};

const handleError = (res, error) => {
    console.error('Notification Error:', error.message);

    return res.status(500).json({
        success: false,
        message: 'Something went wrong',
    });
};

export const registerDeviceToken = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const {token, platform = 'android'} = req.body;

        if (
            typeof token !== 'string' ||
            !token.trim() ||
            token.length > 4096
        ) {
            return res.status(400).json({
                success: false,
                message: 'Valid FCM token is required',
            });
        }

        if (!['android', 'ios'].includes(platform)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid platform',
            });
        }

        const payload = {
            user: identity.userId,
            appType: identity.appType,
            platform,
            isActive: true,
            lastUsedAt: new Date(),
        };

        let device;

        try {
            device = await DeviceToken.findOneAndUpdate(
                {token: token.trim()},
                {$set: payload},
                {
                    new: true,
                    upsert: true,
                    runValidators: true,
                    setDefaultsOnInsert: true,
                },
            );
        } catch (error) {
            if (error.code !== 11000) {
                throw error;
            }

            device = await DeviceToken.findOneAndUpdate(
                {token: token.trim()},
                {$set: payload},
                {
                    new: true,
                    runValidators: true,
                },
            );
        }

        return res.status(200).json({
            success: true,
            message: 'Device token registered successfully',
            data: {
                _id: device._id,
                appType: device.appType,
                platform: device.platform,
                isActive: device.isActive,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const removeDeviceToken = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const {token} = req.body;

        if (
            typeof token !== 'string' ||
            !token.trim() ||
            token.length > 4096
        ) {
            return res.status(400).json({
                success: false,
                message: 'Device token is required',
            });
        }

        await DeviceToken.updateOne(
            {
                user: identity.userId,
                appType: identity.appType,
                token: token.trim(),
            },
            {
                $set: {
                    isActive: false,
                },
            },
        );

        return res.status(200).json({
            success: true,
            message: 'Device token removed successfully',
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const getNotifications = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const page = Math.max(
            1,
            Math.min(
                10000,
                parseInt(req.query.page, 10) || 1,
            ),
        );

        const limit = Math.max(
            1,
            Math.min(
                100,
                parseInt(req.query.limit, 10) || 20,
            ),
        );

        const skip = (page - 1) * limit;

        const {
            type = 'all',
            status = 'all',
        } = req.query;

        const validTypes = [
            'all',
            'order',
            'tiffin',
            'promotion',
            'system',
        ];

        const validStatuses = [
            'all',
            'read',
            'unread',
        ];

        if (!validTypes.includes(type)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification type',
            });
        }

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification status',
            });
        }

        const filter = {
            user: identity.userId,
        };

        if (type !== 'all') {
            filter.type = type;
        }

        if (status === 'read') {
            filter.isRead = true;
        }

        if (status === 'unread') {
            filter.isRead = false;
        }

        const [
            notifications,
            total,
            unreadCount,
        ] = await Promise.all([
            Notification.find(filter)
                .sort({
                    createdAt: -1,
                    _id: -1,
                })
                .skip(skip)
                .limit(limit)
                .lean(),

            Notification.countDocuments(filter),

            Notification.countDocuments({
                user: identity.userId,
                isRead: false,
            }),
        ]);

        return res.status(200).json({
            success: true,
            data: notifications,
            unreadCount,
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

export const getUnreadCount = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const unreadCount =
            await Notification.countDocuments({
                user: identity.userId,
                isRead: false,
            });

        return res.status(200).json({
            success: true,
            data: {
                unreadCount,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const markNotificationAsRead = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const {id} = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification ID',
            });
        }

        const filter = {
            _id: id,
            user: identity.userId,
        };

        let notification =
            await Notification.findOneAndUpdate(
                {
                    ...filter,
                    isRead: false,
                },
                {
                    $set: {
                        isRead: true,
                        readAt: new Date(),
                    },
                },
                {
                    new: true,
                },
            );

        if (!notification) {
            notification = await Notification.findOne(
                filter,
            );
        }

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: 'Notification not found',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Notification marked as read',
            data: notification,
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const markAllNotificationsAsRead = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const result = await Notification.updateMany(
            {
                user: identity.userId,
                isRead: false,
            },
            {
                $set: {
                    isRead: true,
                    readAt: new Date(),
                },
            },
        );

        return res.status(200).json({
            success: true,
            message: 'All notifications marked as read',
            data: {
                modifiedCount: result.modifiedCount,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const deleteNotification = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const {id} = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification ID',
            });
        }

        const notification =
            await Notification.findOneAndDelete({
                _id: id,
                user: identity.userId,
            });

        if (!notification) {
            return res.status(404).json({
                success: false,
                message: 'Notification not found',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Notification deleted successfully',
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const clearReadNotifications = async (req, res) => {
    try {
        const identity = getIdentity(req);

        if (!identity) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized',
            });
        }

        const result = await Notification.deleteMany({
            user: identity.userId,
            isRead: true,
        });

        return res.status(200).json({
            success: true,
            message: 'Read notifications cleared successfully',
            data: {
                deletedCount: result.deletedCount,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};