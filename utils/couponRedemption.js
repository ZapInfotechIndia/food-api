import Coupon from '../models/Coupon.js';
import CouponUsage from '../models/CouponUsage.js';
import {validateCoupon} from './couponValidator.js';

export class CouponError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'CouponError';
    this.statusCode = statusCode;
  }
}

export const redeemCoupon = async ({
  code,
  userId,
  subtotal,
  orderType,
  session,
}) => {
  if (!session?.inTransaction()) {
    throw new CouponError(
      'Coupon redemption requires a database transaction.',
      503,
    );
  }

  const result = await validateCoupon({
    code,
    userId,
    subtotal,
    orderType,
    session,
  });

  if (!result.success) {
    throw new CouponError(result.message);
  }

  const now = new Date();

  const coupon = await Coupon.findOneAndUpdate(
    {
      _id: result.coupon._id,
      isActive: true,
      startDate: {$lte: now},
      expiryDate: {$gt: now},
      $expr: {
        $or: [
          {$eq: ['$usageLimit', null]},
          {$lt: ['$usedCount', '$usageLimit']},
        ],
      },
    },
    {
      $inc: {
        usedCount: 1,
      },
    },
    {
      new: true,
      session,
      runValidators: true,
    },
  );

  if (!coupon) {
    throw new CouponError(
      'Coupon is no longer available.',
      409,
    );
  }

  return {
    coupon,
    discountAmount: result.discountAmount,
    discountedSubtotal: result.discountedSubtotal,
  };
};

export const recordCouponUsage = async ({
  coupon,
  userId,
  orderId,
  subtotal,
  discountAmount,
  session,
}) => {
  if (!session?.inTransaction()) {
    throw new CouponError(
      'Coupon usage requires a database transaction.',
      503,
    );
  }

  const [usage] = await CouponUsage.create(
    [
      {
        coupon: coupon._id,
        user: userId,
        order: orderId,
        couponCode: coupon.code,
        orderAmount: subtotal,
        discountAmount,
        status: 'used',
      },
    ],
    {session},
  );

  return usage;
};

export const restoreCouponUsage = async ({
  orderId,
  session,
}) => {
  if (!session?.inTransaction()) {
    throw new CouponError(
      'Coupon restoration requires a database transaction.',
      503,
    );
  }

  const usage = await CouponUsage.findOneAndUpdate(
    {
      order: orderId,
      status: 'used',
    },
    {
      $set: {
        status: 'cancelled',
      },
    },
    {
      new: true,
      session,
    },
  );

  if (!usage) {
    return null;
  }

  const coupon = await Coupon.findOneAndUpdate(
    {
      _id: usage.coupon,
      usedCount: {$gt: 0},
    },
    {
      $inc: {
        usedCount: -1,
      },
    },
    {
      new: true,
      session,
    },
  );

  if (!coupon) {
    throw new CouponError(
      'Unable to restore coupon usage.',
      409,
    );
  }

  return usage;
};