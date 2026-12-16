import mongoose from 'mongoose';

import Notification from '../models/Notification.js';
import DeviceToken from '../models/DeviceToken.js';
import User from '../models/User.js';

import {
    firebaseMessaging,
} from '../config/firebaseAdmin.js';

const FCM_BATCH_SIZE = 500;

const INVALID_TOKEN_ERRORS = [
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
];

const NOTIFICATION_TYPES = [
    'order',
    'tiffin',
    'promotion',
    'system',
];

const splitIntoChunks = (items, size) => {
    const chunks = [];

    for (let i = 0; i < items.length; i += size) {
        chunks.push(items.slice(i, i + size));
    }

    return chunks;
};

const normalizeData = (data = {}) => {
    const result = {};

    Object.entries(data).forEach(([key, value]) => {
        if (value === undefined || value === null) {
            return;
        }

        result[key] =
            typeof value === 'object'
                ? JSON.stringify(value)
                : String(value);
    });

    return result;
};

const validateNotification = ({
    title,
    body,
    type,
}) => {
    if (
        typeof title !== 'string' ||
        !title.trim() ||
        title.trim().length > 150
    ) {
        throw new Error('Invalid notification title');
    }

    if (
        typeof body !== 'string' ||
        !body.trim() ||
        body.trim().length > 1000
    ) {
        throw new Error('Invalid notification body');
    }

    if (!NOTIFICATION_TYPES.includes(type)) {
        throw new Error('Invalid notification type');
    }
};

export const sendPushToTokens = async ({
    tokens = [],
    title,
    body,
    type = 'system',
    image = '',
    data = {},
}) => {
    validateNotification({
        title,
        body,
        type,
    });

    const uniqueTokens = [
        ...new Set(
            tokens.filter(
                token =>
                    typeof token === 'string' &&
                    token.trim(),
            ),
        ),
    ];

    if (!uniqueTokens.length) {
        return {
            totalTokens: 0,
            successCount: 0,
            failureCount: 0,
            invalidTokens: 0,
        };
    }

    const batches = splitIntoChunks(
        uniqueTokens,
        FCM_BATCH_SIZE,
    );

    let successCount = 0;
    let failureCount = 0;

    const invalidTokens = [];

    const notification = {
        title: title.trim(),
        body: body.trim(),
    };

    if (
        typeof image === 'string' &&
        /^https:\/\//i.test(image)
    ) {
        notification.imageUrl = image;
    }

    const notificationData = normalizeData({
        ...data,
        type,
    });

    const channelId =
        type === 'order'
            ? 'orders'
            : type === 'tiffin'
            ? 'tiffin'
            : type === 'promotion'
            ? 'promotions'
            : 'general';

    for (const batch of batches) {
        try {
            const response =
                await firebaseMessaging.sendEachForMulticast({
                    tokens: batch,

                    notification,

                    data: notificationData,

                    android: {
                        priority: 'high',

                        notification: {
                            channelId,
                            sound: 'default',
                            color: '#FF477E',
                        },
                    },

                    apns: {
                        payload: {
                            aps: {
                                sound: 'default',
                            },
                        },
                    },
                });

            successCount += response.successCount;
            failureCount += response.failureCount;

            response.responses.forEach(
                (result, index) => {
                    if (result.success) return;

                    const errorCode =
                        result.error?.code;

                    if (
                        INVALID_TOKEN_ERRORS.includes(
                            errorCode,
                        )
                    ) {
                        invalidTokens.push(
                            batch[index],
                        );
                    }

                    console.error(
                        'FCM Send Error:',
                        errorCode,
                        result.error?.message,
                    );
                },
            );
        } catch (error) {
            failureCount += batch.length;

            console.error(
                'FCM Batch Error:',
                error.message,
            );
        }
    }

    if (invalidTokens.length) {
        try {
            await DeviceToken.updateMany(
                {
                    token: {
                        $in: invalidTokens,
                    },
                },
                {
                    $set: {
                        isActive: false,
                    },
                },
            );
        } catch (error) {
            console.error(
                'Invalid Token Cleanup Error:',
                error.message,
            );
        }
    }

    return {
        totalTokens: uniqueTokens.length,
        successCount,
        failureCount,
        invalidTokens: invalidTokens.length,
    };
};

export const sendNotificationToUser = async ({
    userId,
    title,
    body,
    type = 'system',
    image = '',
    data = {},
    appType = 'customer',
    saveToDatabase = true,
    sendPush = true,
}) => {
    validateNotification({
        title,
        body,
        type,
    });

    if (!mongoose.isValidObjectId(userId)) {
        throw new Error('Invalid user ID');
    }

    if (!['customer', 'admin'].includes(appType)) {
        throw new Error('Invalid app type');
    }

    const user = await User.findOne({
        _id: userId,
        isActive: true,
        role: appType,
    })
        .select('_id role')
        .lean();

    if (!user) {
        return {
            success: false,
            message: 'User not found or inactive',
        };
    }

    let notification = null;

    if (saveToDatabase) {
        notification = await Notification.create({
            user: userId,
            title: title.trim(),
            body: body.trim(),
            type,
            image,
            data,
        });
    }

    let pushResult = {
        totalTokens: 0,
        successCount: 0,
        failureCount: 0,
        invalidTokens: 0,
    };

    if (sendPush) {
        const devices = await DeviceToken.find({
            user: userId,
            appType,
            isActive: true,
        })
            .select('token')
            .lean();

        pushResult = await sendPushToTokens({
            tokens: devices.map(
                device => device.token,
            ),

            title,
            body,
            type,
            image,

            data: {
                ...data,
                ...(notification
                    ? {
                          notificationId:
                              notification._id.toString(),
                      }
                    : {}),
            },
        });
    }

    return {
        success: true,
        notification,
        pushResult,
    };
};

export const sendNotificationToUsers = async ({
    userIds = [],
    title,
    body,
    type = 'system',
    image = '',
    data = {},
    appType = 'customer',
    saveToDatabase = true,
    sendPush = true,
}) => {
    validateNotification({
        title,
        body,
        type,
    });

    const validUserIds = [
        ...new Set(
            userIds
                .filter(id =>
                    mongoose.isValidObjectId(id),
                )
                .map(id => String(id)),
        ),
    ];

    const summary = {
        success: true,
        totalUsers: validUserIds.length,
        processedUsers: 0,
        failedUsers: 0,
        savedNotifications: 0,
        totalTokens: 0,
        successCount: 0,
        failureCount: 0,
    };

    const batches = splitIntoChunks(
        validUserIds,
        20,
    );

    for (const batch of batches) {
        const results = await Promise.allSettled(
            batch.map(userId =>
                sendNotificationToUser({
                    userId,
                    title,
                    body,
                    type,
                    image,
                    data,
                    appType,
                    saveToDatabase,
                    sendPush,
                }),
            ),
        );

        results.forEach(result => {
            if (
                result.status === 'rejected' ||
                !result.value?.success
            ) {
                summary.failedUsers += 1;
                return;
            }

            const value = result.value;

            summary.processedUsers += 1;

            if (value.notification) {
                summary.savedNotifications += 1;
            }

            summary.totalTokens +=
                value.pushResult.totalTokens;

            summary.successCount +=
                value.pushResult.successCount;

            summary.failureCount +=
                value.pushResult.failureCount;
        });
    }

    return summary;
};

export const sendNotificationToAdmins = async ({
    title,
    body,
    type = 'system',
    image = '',
    data = {},
}) => {
    const admins = await User.find({
        role: 'admin',
        isActive: true,
    })
        .select('_id')
        .lean();

    return sendNotificationToUsers({
        userIds: admins.map(
            admin => admin._id,
        ),

        title,
        body,
        type,
        image,
        data,
        appType: 'admin',
    });
};

export const sendNotificationToAllCustomers = async ({
    title,
    body,
    type = 'promotion',
    image = '',
    data = {},
}) => {
    validateNotification({
        title,
        body,
        type,
    });

    const summary = {
        success: true,
        totalUsers: 0,
        processedUsers: 0,
        failedUsers: 0,
        savedNotifications: 0,
        totalTokens: 0,
        successCount: 0,
        failureCount: 0,
    };

    let lastId = null;

    while (true) {
        const filter = {
            role: 'customer',
            isActive: true,
        };

        if (lastId) {
            filter._id = {
                $gt: lastId,
            };
        }

        const customers = await User.find(filter)
            .select('_id')
            .sort({_id: 1})
            .limit(100)
            .lean();

        if (!customers.length) {
            break;
        }

        const result =
            await sendNotificationToUsers({
                userIds: customers.map(
                    customer => customer._id,
                ),

                title,
                body,
                type,
                image,
                data,
                appType: 'customer',
            });

        summary.totalUsers += result.totalUsers;

        summary.processedUsers +=
            result.processedUsers;

        summary.failedUsers +=
            result.failedUsers;

        summary.savedNotifications +=
            result.savedNotifications;

        summary.totalTokens += result.totalTokens;

        summary.successCount += result.successCount;

        summary.failureCount += result.failureCount;

        lastId =
            customers[customers.length - 1]._id;
    }

    return summary;
};