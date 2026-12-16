
import TiffinDelivery from '../models/TiffinDelivery.js';

export const toDateString = date => {
    const d = new Date(date);

    if (Number.isNaN(d.getTime())) {
        throw new Error('Invalid date');
    }

    return [
        d.getUTCFullYear(),
        String(d.getUTCMonth() + 1).padStart(2, '0'),
        String(d.getUTCDate()).padStart(2, '0'),
    ].join('-');
};

export const addDays = (dateString, days) => {
    const date = new Date(`${dateString}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return toDateString(date);
};

export const generateDeliveries = async subscription => {
    const deliveries = [];

    for (let i = 0; i < subscription.totalMeals; i++) {
        deliveries.push({
            subscription: subscription._id,
            user: subscription.user,
            deliveryDate: addDays(subscription.startDate, i),
            mealType: 'dinner',
            status: 'scheduled',
        });
    }

    await TiffinDelivery.insertMany(deliveries);

    subscription.endDate = deliveries[deliveries.length - 1].deliveryDate;
    await subscription.save();

    return deliveries;
};

export const updateSubscriptionProgress = async subscription => {
    const deliveries = await TiffinDelivery.find({
        subscription: subscription._id,
    });

    const delivered = deliveries.filter(
        item => item.status === 'delivered',
    ).length;

    const skipped = deliveries.filter(
        item => item.status === 'skipped',
    ).length;

    const remaining = deliveries.filter(item =>
        ['scheduled', 'preparing', 'out_for_delivery', 'paused'].includes(item.status),
    ).length;

    subscription.deliveredMeals = delivered;
    subscription.skippedMeals = skipped;
    subscription.remainingMeals = remaining;

    if (remaining === 0 && subscription.status === 'active') {
        subscription.status = 'completed';
    }

    const lastDelivery = deliveries
        .filter(item => item.status !== 'cancelled')
        .sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate))[0];

    subscription.endDate = lastDelivery?.deliveryDate || subscription.startDate;

    await subscription.save();

    return subscription;
};
