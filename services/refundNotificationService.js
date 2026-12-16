import Notification from '../models/Notification.js';
import Refund from '../models/Refund.js';
import User from '../models/User.js';

import {
  sendNotificationToUser,
} from './notificationService.js';

const formatMoney = amount =>
  `₹${Number(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getRefundMessage = refund => {
  const amount = formatMoney(refund.amount);

  const messages = {
    pending: {
      title: 'Refund Requested',
      body: `Your refund request of ${amount} has been received.`,
    },

    processing: {
      title: 'Refund Initiated',
      body: `Your refund of ${amount} is being processed to your original payment source.`,
    },

    processed: {
      title: 'Refund Processed',
      body: `Your refund of ${amount} has been processed. Bank credit time may vary.`,
    },

    failed: {
      title: 'Refund Delayed',
      body: `Your refund of ${amount} requires additional verification. Please contact support if needed.`,
    },

    review_required: {
      title: 'Refund Under Review',
      body: `We are verifying your refund of ${amount} with our payment provider.`,
    },
  };

  return messages[refund.status] || null;
};

export const notifyRefundStatus = async refundId => {
  try {
    const refund = await Refund.findById(refundId)
      .select(
        '_id user order amount status razorpayRefundId',
      )
      .lean();

    if (!refund) {
      return null;
    }

    if (
      !Number.isFinite(Number(refund.amount)) ||
      Number(refund.amount) <= 0
    ) {
      return null;
    }

    if (
      refund.status === 'processing' &&
      !refund.razorpayRefundId
    ) {
      return null;
    }

    const message = getRefundMessage(refund);

    if (!message) {
      return null;
    }

    const user = await User.findOne({
      _id: refund.user,
      role: 'customer',
      isActive: true,
    })
      .select('_id')
      .lean();

    if (!user) {
      return null;
    }

    const eventKey =
      `refund:${refund._id}:${refund.status}`;

    const data = {
      screen: 'RefundDetails',

      refundId: String(refund._id),

      refundStatus: refund.status,

      orderId: refund.order
        ? String(refund.order)
        : '',
    };

    let notification;

    try {
      notification = await Notification.create({
        user: refund.user,

        title: message.title,

        body: message.body,

        type: 'system',

        eventKey,

        data,
      });
    } catch (error) {
      if (error.code === 11000) {
        return {
          success: true,
          duplicate: true,
        };
      }

      throw error;
    }

    const result = await sendNotificationToUser({
      userId: String(refund.user),

      title: message.title,

      body: message.body,

      type: 'system',

      appType: 'customer',

      saveToDatabase: false,

      sendPush: true,

      data: {
        ...data,

        notificationId: String(
          notification._id,
        ),
      },
    });

    console.log(
      'Refund Notification:',
      String(refund._id),
      refund.status,
      result?.pushResult,
    );

    return {
      success: result?.success === true,
      notification,
      pushResult: result?.pushResult,
    };
  } catch (error) {
    console.error(
      'Refund Notification Error:',
      error.message,
    );

    return null;
  }
};