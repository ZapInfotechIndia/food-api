import Coupon from '../models/Coupon.js';
import CouponUsage from '../models/CouponUsage.js';
import Order from '../models/Order.js';

import {
  validateCoupon,
} from '../utils/couponValidator.js';

export const getAvailableCoupons = async (req, res) => {
  try {
    const userId = req.user._id;
    const {orderType = 'food'} = req.query;

    if (!['food', 'chakna'].includes(orderType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order type.',
      });
    }

    const now = new Date();

    const coupons = await Coupon.find({
      isActive: true,
      isPublic: true,
      startDate: {$lte: now},
      expiryDate: {$gt: now},
      applicableServices: orderType,
      $expr: {
        $or: [
          {$eq: ['$usageLimit', null]},
          {$lt: ['$usedCount', '$usageLimit']},
        ],
      },
    })
      .sort({createdAt: -1})
      .limit(100)
      .lean();

    const couponIds = coupons.map(item => item._id);

    const [usage, existingOrder] = await Promise.all([
      CouponUsage.aggregate([
        {
          $match: {
            user: userId,
            coupon: {$in: couponIds},
            status: 'used',
          },
        },
        {
          $group: {
            _id: '$coupon',
            count: {$sum: 1},
          },
        },
      ]),

      Order.exists({
        user: userId,
        status: {$ne: 'cancelled'},
      }),
    ]);

    const usageMap = new Map(
      usage.map(item => [
        String(item._id),
        item.count,
      ]),
    );

    const data = coupons
      .filter(item => {
        const used =
          usageMap.get(String(item._id)) || 0;

        if (used >= item.perUserLimit) {
          return false;
        }

        if (item.firstOrderOnly && existingOrder) {
          return false;
        }

        return true;
      })
      .map(item => ({
        _id: item._id,
        code: item.code,
        title: item.title,
        description: item.description,
        discountType: item.discountType,
        discountValue: item.discountValue,
        minOrderAmount: item.minOrderAmount,
        maxDiscount: item.maxDiscount,
        applicableServices: item.applicableServices,
        firstOrderOnly: item.firstOrderOnly,
        expiryDate: item.expiryDate,
      }));

    return res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error('Available coupons error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to load available coupons.',
    });
  }
};

export const applyCoupon = async (req, res) => {
  try {
    const {
      code,
      subtotal,
      orderType,
    } = req.body || {};

    const result = await validateCoupon({
      code,
      subtotal,
      orderType,
      userId: req.user._id,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    return res.json({
      success: true,
      message: result.message,
      data: {
        couponId: result.coupon._id,
        code: result.coupon.code,
        title: result.coupon.title,
        discountType: result.coupon.discountType,
        discountValue: result.coupon.discountValue,
        subtotal,
        discountAmount: result.discountAmount,
        discountedSubtotal: result.discountedSubtotal,
      },
    });
  } catch (error) {
    console.error('Apply coupon error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to apply coupon.',
    });
  }
};