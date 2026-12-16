import cron from 'node-cron';

import Payment from '../models/Payment.js';
import Refund from '../models/Refund.js';

import {
    createRefundRequest,
} from '../services/refundService.js';

import {
    recoverRefund,
} from '../services/refundRecoveryService.js';

let running = false;
let scheduledTask = null;

const ORDER_PURPOSES = [
    'food_order',
    'chakna_order',
];

export const reconcileRefunds = async () => {
    if (running) {
        return;
    }

    running = true;

    try {
        const payments = Payment.find({
            purpose: {
                $in: ORDER_PURPOSES,
            },
            status: 'refund_pending',
            razorpayPaymentId: {
                $type: 'string',
            },
        })
            .select('_id')
            .cursor();

        for await (const payment of payments) {
            try {
                await createRefundRequest(
                    payment._id,
                );
            } catch (error) {
                if (error.code !== 11000) {
                    console.error(
                        'Refund Request Error:',
                        error.message,
                    );
                }
            }
        }

        const checkBefore = new Date(
            Date.now() - 5 * 60 * 1000,
        );

        const refunds = await Refund.find({
            status: {
                $in: [
                    'processing',
                    'review_required',
                ],
            },

            initiatedAt: {
                $lte: checkBefore,
            },

            $or: [
                {
                    lastCheckedAt: null,
                },
                {
                    lastCheckedAt: {
                        $lte: checkBefore,
                    },
                },
            ],
        })
            .select('_id')
            .sort({
                lastCheckedAt: 1,
                _id: 1,
            })
            .limit(50)
            .lean();

        for (const refund of refunds) {
            try {
                await recoverRefund(
                    refund._id,
                );
            } catch (error) {
                console.error(
                    'Refund Recovery Error:',
                    String(refund._id),
                    error.message,
                );
            } finally {
                await Refund.updateOne(
                    {
                        _id: refund._id,
                        status: {
                            $ne: 'processed',
                        },
                    },
                    {
                        $set: {
                            lastCheckedAt: new Date(),
                        },
                    },
                );
            }
        }
    } catch (error) {
        console.error(
            'Refund Reconciliation Error:',
            error.message,
        );
    } finally {
        running = false;
    }
};

export const startRefundReconciliationJob = () => {
    if (scheduledTask) {
        return scheduledTask;
    }

    scheduledTask = cron.schedule(
        '*/2 * * * *',
        () => {
            void reconcileRefunds();
        },
        {
            timezone: 'Asia/Kolkata',
        },
    );

    console.log(
        'Refund reconciliation job started',
    );

    void reconcileRefunds();

    return scheduledTask;
};