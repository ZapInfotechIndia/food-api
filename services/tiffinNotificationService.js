import {
    sendNotificationToUser,
    sendNotificationToAdmins,
} from './notificationService.js';

export const notifyNewTiffinSubscription =
    async subscription => {
        const userId =
            subscription.user?._id ||
            subscription.user;

        const packageName =
            subscription.package?.name ||
            'Dinner Tiffin Plan';

        const data = {
            subscriptionId: String(
                subscription._id,
            ),

            screen: 'MyTiffin',
        };

        return Promise.allSettled([
            sendNotificationToUser({
                userId,

                title: 'Tiffin Subscription Activated!',

                body: `Your ${packageName} is active. Enjoy freshly prepared dinners with us.`,

                type: 'tiffin',

                appType: 'customer',

                data,
            }),

            sendNotificationToAdmins({
                title: 'New Tiffin Subscription',

                body: `${subscription.deliveryAddress?.name || 'A customer'} has subscribed to ${packageName}.`,

                type: 'tiffin',

                data: {
                    ...data,

                    screen:
                        'TiffinSubscriptionDetails',
                },
            }),
        ]);
    };

export const notifyTiffinDeliveryStatus =
    async delivery => {
        const messages = {
            preparing: {
                title: 'Your Dinner is Being Prepared',
                body: 'Your evening tiffin is being freshly prepared.',
            },

            out_for_delivery: {
                title: 'Dinner is On Its Way!',
                body: 'Your tiffin is out for delivery.',
            },

            delivered: {
                title: 'Dinner Delivered!',
                body: 'Your tiffin has been delivered. Enjoy your meal!',
            },

            failed: {
                title: 'Tiffin Delivery Update',
                body: 'We could not complete your delivery. Please contact support.',
            },
        };

        const message = messages[delivery.status];

        if (!message) {
            return null;
        }

        return sendNotificationToUser({
            userId:
                delivery.user?._id ||
                delivery.user,

            title: message.title,

            body: message.body,

            type: 'tiffin',

            appType: 'customer',

            data: {
                deliveryId: String(delivery._id),

                subscriptionId: String(
                    delivery.subscription?._id ||
                    delivery.subscription,
                ),

                status: delivery.status,

                screen: 'MyTiffin',
            },
        });
    };

export const notifyTiffinExpiry = async (
    subscription,
    daysRemaining,
) => {
    const messages = {
        3: {
            title: 'Your Tiffin Plan Expires Soon',
            body: 'Your dinner subscription expires in 3 days. Renew now to continue enjoying fresh meals.',
        },

        1: {
            title: 'Your Tiffin Plan Expires Tomorrow',
            body: 'Renew your dinner subscription to avoid interruption in your daily meals.',
        },

        0: {
            title: 'Your Tiffin Plan Expires Today',
            body: 'Renew your subscription today to continue receiving delicious dinners.',
        },
    };

    const message = messages[daysRemaining];

    if (!message) {
        return null;
    }

    return sendNotificationToUser({
        userId:
            subscription.user?._id ||
            subscription.user,

        title: message.title,

        body: message.body,

        type: 'tiffin',

        appType: 'customer',

        data: {
            subscriptionId: String(
                subscription._id,
            ),

            daysRemaining,

            endDate: subscription.endDate,

            screen: 'MyTiffin',

            action: 'renew',
        },
    });
};