import {
    sendNotificationToUser,
    sendNotificationToAdmins,
} from './notificationService.js';

const ORDER_MESSAGES = {
    placed: {
        title: 'Order Placed Successfully!',
        body: 'We have received your order. Delicious food is on its way!',
    },

    accepted: {
        title: 'Order Accepted',
        body: 'Your order has been accepted by our kitchen.',
    },

    preparing: {
        title: 'Your Food is Being Prepared',
        body: 'Our kitchen is preparing your delicious food.',
    },

    ready: {
        title: 'Your Order is Ready',
        body: 'Your food is freshly prepared and packed.',
    },

    out_for_delivery: {
        title: 'Out for Delivery',
        body: 'Your food is on its way to your doorstep.',
    },

    delivered: {
        title: 'Order Delivered!',
        body: 'Enjoy your delicious meal. Thank you for ordering!',
    },

    cancelled: {
        title: 'Order Cancelled',
        body: 'Your order has been cancelled.',
    },
};

const getUserId = order => {
    return order.user?._id || order.user;
};

export const notifyNewOrder = async order => {
    const userId = getUserId(order);

    const data = {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        status: 'placed',
        screen: 'OrderDetails',
    };

    const results = await Promise.allSettled([
        sendNotificationToUser({
            userId,

            title: 'Order Placed Successfully!',

            body: `Your order #${order.orderNumber} has been placed successfully.`,

            type: 'order',

            appType: 'customer',

            data,
        }),

        sendNotificationToAdmins({
            title: 'New Order Received!',

            body: `New order #${order.orderNumber} worth ₹${order.total} from ${order.customer?.name || 'Customer'}.`,

            type: 'order',

            data,
        }),
    ]);

    results.forEach(result => {
        if (result.status === 'rejected') {
            console.error(
                'New Order Notification Error:',
                result.reason?.message,
            );
        }
    });

    return results;
};

export const notifyOrderStatus = async order => {
    const message = ORDER_MESSAGES[order.status];

    if (!message) {
        return null;
    }

    const userId = getUserId(order);

    const data = {
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        status: order.status,
        screen: 'OrderDetails',
    };

    const tasks = [
        sendNotificationToUser({
            userId,

            title: message.title,

            body: `Order #${order.orderNumber}: ${message.body}`,

            type: 'order',

            appType: 'customer',

            data,
        }),
    ];

    if (order.status === 'cancelled') {
        tasks.push(
            sendNotificationToAdmins({
                title: 'Order Cancelled',

                body: `Order #${order.orderNumber} has been cancelled.`,

                type: 'order',

                data,
            }),
        );
    }

    const results =
        await Promise.allSettled(tasks);

    results.forEach(result => {
        if (result.status === 'rejected') {
            console.error(
                'Order Status Notification Error:',
                result.reason?.message,
            );
        }
    });

    return results;
};