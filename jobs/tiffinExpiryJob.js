import cron from 'node-cron';

import TiffinSubscription from '../models/TiffinSubscription.js';

import {
    notifyTiffinExpiry,
} from '../services/tiffinNotificationService.js';

let isRunning = false;
let scheduledTask = null;

const REMINDER_DAYS = [3, 1, 0];

const getISTDate = () => {
    const date = new Date(
        Date.now() + 330 * 60 * 1000,
    );

    return date.toISOString().slice(0, 10);
};

const addDays = (dateString, days) => {
    const date = new Date(
        `${dateString}T00:00:00.000Z`,
    );

    date.setUTCDate(
        date.getUTCDate() + days,
    );

    return date.toISOString().slice(0, 10);
};

export const runTiffinExpiryReminders = async () => {
    if (isRunning) {
        return;
    }

    isRunning = true;

    try {
        const today = getISTDate();

        for (const daysRemaining of REMINDER_DAYS) {
            const expiryDate = addDays(
                today,
                daysRemaining,
            );

            const subscriptions =
                TiffinSubscription.find({
                    status: 'active',
                    endDate: expiryDate,

                    expiryReminders: {
                        $not: {
                            $elemMatch: {
                                endDate: expiryDate,
                                daysRemaining,
                            },
                        },
                    },
                })
                    .select('_id user endDate')
                    .lean()
                    .cursor();

            for await (const subscription of subscriptions) {
                try {
                    const reminder = {
                        endDate: expiryDate,
                        daysRemaining,
                        sentAt: new Date(),
                    };

                    const claimed =
                        await TiffinSubscription.findOneAndUpdate(
                            {
                                _id: subscription._id,

                                status: 'active',

                                endDate: expiryDate,

                                expiryReminders: {
                                    $not: {
                                        $elemMatch: {
                                            endDate: expiryDate,
                                            daysRemaining,
                                        },
                                    },
                                },
                            },
                            {
                                $push: {
                                    expiryReminders: reminder,
                                },
                            },
                            {
                                new: true,
                            },
                        );

                    if (!claimed) {
                        continue;
                    }

                    const result =
                        await notifyTiffinExpiry(
                            claimed,
                            daysRemaining,
                        );

                    if (!result?.success) {
                        console.error(
                            'Tiffin reminder not sent:',
                            String(subscription._id),
                        );
                    }
                } catch (error) {
                    console.error(
                        'Tiffin Expiry Reminder Error:',
                        error.message,
                    );
                }
            }
        }
    } catch (error) {
        console.error(
            'Tiffin Expiry Job Error:',
            error.message,
        );
    } finally {
        isRunning = false;
    }
};

export const startTiffinExpiryJob = () => {
    if (scheduledTask) {
        return scheduledTask;
    }

    scheduledTask = cron.schedule(
        '0 10 * * *',
        () => {
            runTiffinExpiryReminders().catch(error => {
                console.error(
                    'Tiffin Cron Error:',
                    error.message,
                );
            });
        },
        {
            timezone: 'Asia/Kolkata',
        },
    );

    console.log(
        'Tiffin expiry reminder job started',
    );

    return scheduledTask;
};