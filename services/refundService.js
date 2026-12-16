import mongoose from 'mongoose';

import Refund from '../models/Refund.js';
import Payment from '../models/Payment.js';
import Order from '../models/Order.js';

import razorpay from '../config/razorpay.js';

import {
  notifyRefundStatus,
} from './refundNotificationService.js';

const toPaise = amount =>
  Math.round(Number(amount) * 100);

const ORDER_PURPOSES = [
  'food_order',
  'chakna_order',
];

const refundError = (
  message,
  statusCode = 400,
) =>
  Object.assign(new Error(message), {
    statusCode,
  });

export const createRefundRequest = async paymentId => {
  const payment = await Payment.findOne({
    _id: paymentId,
    purpose: {$in: ORDER_PURPOSES},
    status: 'refund_pending',
  });

  if (!payment || !payment.razorpayPaymentId) {
    throw refundError(
      'Eligible payment not found',
      404,
    );
  }

  const refund = await Refund.findOneAndUpdate(
    {
      payment: payment._id,
    },
    {
      $setOnInsert: {
        payment: payment._id,

        order: payment.order,

        user: payment.user,

        razorpayPaymentId:
          payment.razorpayPaymentId,

        amount: payment.amount,

        currency: payment.currency,

        reason:
          payment.failureReason ||
          'Payment requires refund',

        status: 'pending',
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  void notifyRefundStatus(refund._id);

  return refund;
};

export const syncRefundStatus = async (
  refundId,
  gatewayRefundId,
) => {
  const refund = await Refund.findById(refundId);

  if (!refund) {
    throw refundError(
      'Refund not found',
      404,
    );
  }

  const remoteId =
    gatewayRefundId ||
    refund.razorpayRefundId;

  if (!remoteId) {
    throw refundError(
      'Refund requires gateway reconciliation',
      409,
    );
  }

  const gatewayRefund =
    await razorpay.refunds.fetch(remoteId);

  if (
    gatewayRefund.id !== remoteId ||
    gatewayRefund.payment_id !==
      refund.razorpayPaymentId ||
    gatewayRefund.amount !==
      toPaise(refund.amount) ||
    gatewayRefund.currency !== refund.currency ||
    gatewayRefund.receipt !==
      `rf_${refund._id}` ||
    String(
      gatewayRefund.notes?.refundId || '',
    ) !== String(refund._id) ||
    String(
      gatewayRefund.notes?.paymentId || '',
    ) !== String(refund.payment) ||
    (
      refund.razorpayRefundId &&
      refund.razorpayRefundId !== gatewayRefund.id
    )
  ) {
    throw refundError(
      'Refund details mismatch',
      409,
    );
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(
      async () => {
        const current = await Refund.findById(
          refundId,
        ).session(session);

        if (!current) {
          throw refundError(
            'Refund not found',
            404,
          );
        }

        if (
          current.razorpayRefundId &&
          current.razorpayRefundId !== gatewayRefund.id
        ) {
          throw refundError(
            'Refund reference mismatch',
            409,
          );
        }

        if (current.status === 'processed') {
          return;
        }

        current.razorpayRefundId =
          gatewayRefund.id;

        current.lastCheckedAt = new Date();

        if (
          gatewayRefund.status === 'processed'
        ) {
          current.status = 'processed';

          current.processedAt = new Date();

          current.failureReason = '';

          const payment =
            await Payment.findOneAndUpdate(
              {
                _id: current.payment,

                razorpayPaymentId:
                  current.razorpayPaymentId,

                status: {
                  $in: [
                    'refund_pending',
                    'refunded',
                  ],
                },
              },
              {
                $set: {
                  status: 'refunded',
                },
              },
              {
                new: true,
                session,
              },
            );

          if (!payment) {
            throw refundError(
              'Payment requires reconciliation',
              409,
            );
          }

          if (
            payment.order &&
            !payment.convertedToCODAt
          ) {
            const result = await Order.updateOne(
              {
                _id: payment.order,

                payment: payment._id,

                paymentMethod: 'online',
              },
              {
                $set: {
                  paymentStatus: 'refunded',
                },
              },
              {
                session,
              },
            );

            if (result.matchedCount !== 1) {
              throw refundError(
                'Order requires reconciliation',
                409,
              );
            }
          }
        } else if (
          gatewayRefund.status === 'failed'
        ) {
          current.status = 'failed';

          current.failureReason =
            'Refund failed at payment gateway';
        } else if (
          gatewayRefund.status === 'pending'
        ) {
          current.status = 'processing';

          current.failureReason = '';
        } else {
          current.status = 'review_required';

          current.failureReason =
            'Unknown gateway refund status';
        }

        await current.save({session});
      },
      {
        readConcern: {
          level: 'snapshot',
        },

        writeConcern: {
          w: 'majority',
        },

        readPreference: 'primary',
      },
    );
  } finally {
    await session.endSession();
  }

  const updatedRefund =
    await Refund.findById(refundId);

  if (updatedRefund) {
    void notifyRefundStatus(
      updatedRefund._id,
    );
  }

  return updatedRefund;
};

export const processRefund = async (
  refundId,
  adminId,
) => {
  if (
    process.env.REFUND_PROCESSING_ENABLED !== 'true'
  ) {
    throw refundError(
      'Refund processing is disabled',
      503,
    );
  }

  const refund = await Refund.findOneAndUpdate(
    {
      _id: refundId,
      status: 'pending',
    },
    {
      $set: {
        status: 'processing',

        initiatedBy: adminId,

        initiatedAt: new Date(),

        failureReason: '',
      },
    },
    {
      new: true,
    },
  );

  if (!refund) {
    throw refundError(
      'Refund already initiated or unavailable',
      409,
    );
  }

  try {
    const payment = await Payment.findOne({
      _id: refund.payment,

      purpose: {
        $in: ORDER_PURPOSES,
      },

      status: 'refund_pending',

      razorpayPaymentId:
        refund.razorpayPaymentId,
    });

    if (!payment) {
      throw refundError(
        'Payment is not eligible for refund',
        409,
      );
    }

    const gatewayPayment =
      await razorpay.payments.fetch(
        refund.razorpayPaymentId,
      );

    if (
      gatewayPayment.order_id !==
        payment.razorpayOrderId ||
      gatewayPayment.currency !== refund.currency ||
      gatewayPayment.amount !==
        toPaise(refund.amount) ||
      gatewayPayment.status !== 'captured' ||
      Number(
        gatewayPayment.amount_refunded || 0,
      ) !== 0
    ) {
      throw refundError(
        'Gateway payment requires manual review',
        409,
      );
    }

    const gatewayRefund =
      await razorpay.payments.refund(
        refund.razorpayPaymentId,
        {
          amount: toPaise(refund.amount),

          speed: 'normal',

          receipt: `rf_${refund._id}`,

          notes: {
            refundId: String(refund._id),

            paymentId: String(refund.payment),
          },
        },
      );

    if (!gatewayRefund?.id) {
      throw refundError(
        'Gateway refund reference unavailable',
        409,
      );
    }

    await Refund.updateOne(
      {
        _id: refund._id,

        status: 'processing',

        $or: [
          {
            razorpayRefundId: {
              $exists: false,
            },
          },
          {
            razorpayRefundId: null,
          },
          {
            razorpayRefundId: gatewayRefund.id,
          },
        ],
      },
      {
        $set: {
          razorpayRefundId: gatewayRefund.id,
        },
      },
    );

    return await syncRefundStatus(
      refund._id,
      gatewayRefund.id,
    );
  } catch (error) {
    const updatedRefund =
      await Refund.findOneAndUpdate(
        {
          _id: refund._id,

          status: 'processing',
        },
        {
          $set: {
            status: 'review_required',

            failureReason: error.message,
          },
        },
        {
          new: true,
        },
      );

    if (updatedRefund) {
      void notifyRefundStatus(
        updatedRefund._id,
      );
    }

    throw refundError(
      'Refund could not be confirmed. Reconcile with Razorpay before retrying.',
      409,
    );
  }
};