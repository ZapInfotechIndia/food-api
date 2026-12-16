import mongoose from 'mongoose';

import Coupon from '../models/Coupon.js';
import CouponUsage from '../models/CouponUsage.js';

const ALLOWED_FIELDS = [
  'code',
  'title',
  'description',
  'discountType',
  'discountValue',
  'minOrderAmount',
  'maxDiscount',
  'applicableServices',
  'startDate',
  'expiryDate',
  'usageLimit',
  'perUserLimit',
  'firstOrderOnly',
  'isPublic',
  'isActive',
];

const getPayload = body => {
  const payload = {};

  ALLOWED_FIELDS.forEach(field => {
    if (body[field] !== undefined) {
      payload[field] = body[field];
    }
  });

  if (typeof payload.code === 'string') {
    payload.code = payload.code.trim().toUpperCase();
  }

  return payload;
};

const escapeRegex = value =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getPagination = query => {
  const page = Math.max(
    1,
    parseInt(query.page, 10) || 1,
  );

  const limit = Math.min(
    100,
    Math.max(1, parseInt(query.limit, 10) || 20),
  );

  return {page, limit};
};

const handleError = (res, error) => {
  console.error('Admin coupon error:', error);

  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'Coupon code already exists.',
    });
  }

  if (
    error.name === 'ValidationError' ||
    error.name === 'CastError'
  ) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  return res.status(500).json({
    success: false,
    message: 'Unable to process coupon request.',
  });
};

export const createCoupon = async (req, res) => {
  try {
    const payload = getPayload(req.body || {});

    const coupon = await Coupon.create({
      ...payload,
      usedCount: 0,
      createdBy: req.admin?._id || null,
    });

    return res.status(201).json({
      success: true,
      message: 'Coupon created successfully.',
      data: coupon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getCoupons = async (req, res) => {
  try {
    const {
      search,
      status = 'all',
      service,
    } = req.query;

    const {page, limit} = getPagination(req.query);

    const now = new Date();
    const filter = {};

    if (
      ![
        'all',
        'active',
        'inactive',
        'expired',
        'upcoming',
        'exhausted',
      ].includes(status)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coupon status.',
      });
    }

    if (status === 'active') {
      filter.isActive = true;
      filter.startDate = {$lte: now};
      filter.expiryDate = {$gt: now};

      filter.$expr = {
        $or: [
          {$eq: ['$usageLimit', null]},
          {$lt: ['$usedCount', '$usageLimit']},
        ],
      };
    }

    if (status === 'inactive') {
      filter.isActive = false;
    }

    if (status === 'expired') {
      filter.expiryDate = {$lte: now};
    }

    if (status === 'upcoming') {
      filter.startDate = {$gt: now};
    }

    if (status === 'exhausted') {
      filter.usageLimit = {$ne: null};

      filter.$expr = {
        $gte: ['$usedCount', '$usageLimit'],
      };
    }

    if (service && service !== 'all') {
      if (!['food', 'chakna'].includes(service)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid service.',
        });
      }

      filter.applicableServices = service;
    }

    if (typeof search === 'string' && search.trim()) {
      const regex = new RegExp(
        escapeRegex(search.trim().slice(0, 100)),
        'i',
      );

      filter.$or = [
        {code: regex},
        {title: regex},
      ];
    }

    const [coupons, total] = await Promise.all([
      Coupon.find(filter)
        .sort({createdAt: -1, _id: -1})
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Coupon.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: coupons,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasMore: page * limit < total,
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getCouponById = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coupon ID.',
      });
    }

    const coupon = await Coupon.findById(id).lean();

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found.',
      });
    }

    const [usageStats, recentUsage] = await Promise.all([
      CouponUsage.aggregate([
        {
          $match: {
            coupon: coupon._id,
            status: 'used',
          },
        },
        {
          $group: {
            _id: null,
            totalUsage: {$sum: 1},
            totalDiscount: {$sum: '$discountAmount'},
            totalOrderValue: {$sum: '$orderAmount'},
          },
        },
      ]),

      CouponUsage.find({
        coupon: coupon._id,
      })
        .populate('user', 'name mobile')
        .populate('order', 'orderNumber status total')
        .sort({createdAt: -1})
        .limit(20)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: coupon,
      stats: {
        totalUsage: usageStats[0]?.totalUsage || 0,
        totalDiscount: usageStats[0]?.totalDiscount || 0,
        totalOrderValue:
          usageStats[0]?.totalOrderValue || 0,
      },
      recentUsage,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateCoupon = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coupon ID.',
      });
    }

    const coupon = await Coupon.findById(id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found.',
      });
    }

    const payload = getPayload(req.body || {});

    const hasUsage = await CouponUsage.exists({
      coupon: coupon._id,
    });

    if (
      hasUsage &&
      payload.code !== undefined &&
      payload.code !== coupon.code
    ) {
      return res.status(400).json({
        success: false,
        message: 'Used coupon code cannot be changed.',
      });
    }

    if (
      payload.usageLimit != null &&
      payload.usageLimit < coupon.usedCount
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Usage limit cannot be less than existing usage.',
      });
    }

    coupon.set(payload);

    await coupon.save();

    return res.json({
      success: true,
      message: 'Coupon updated successfully.',
      data: coupon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateCouponStatus = async (req, res) => {
  try {
    const {id} = req.params;
    const {isActive} = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coupon ID.',
      });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'Valid coupon status is required.',
      });
    }

    const coupon = await Coupon.findByIdAndUpdate(
      id,
      {
        $set: {isActive},
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found.',
      });
    }

    return res.json({
      success: true,
      message: isActive
        ? 'Coupon activated.'
        : 'Coupon deactivated.',
      data: coupon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getCouponStats = async (req, res) => {
  try {
    const now = new Date();

    const [
      totalCoupons,
      activeCoupons,
      inactiveCoupons,
      expiredCoupons,
      upcomingCoupons,
      usageStats,
    ] = await Promise.all([
      Coupon.countDocuments(),

      Coupon.countDocuments({
        isActive: true,
        startDate: {$lte: now},
        expiryDate: {$gt: now},
        $expr: {
          $or: [
            {$eq: ['$usageLimit', null]},
            {$lt: ['$usedCount', '$usageLimit']},
          ],
        },
      }),

      Coupon.countDocuments({
        isActive: false,
      }),

      Coupon.countDocuments({
        expiryDate: {$lte: now},
      }),

      Coupon.countDocuments({
        startDate: {$gt: now},
      }),

      CouponUsage.aggregate([
        {
          $match: {
            status: 'used',
          },
        },
        {
          $group: {
            _id: null,
            totalUsage: {$sum: 1},
            totalDiscount: {$sum: '$discountAmount'},
          },
        },
      ]),
    ]);

    return res.json({
      success: true,
      stats: {
        totalCoupons,
        activeCoupons,
        inactiveCoupons,
        expiredCoupons,
        upcomingCoupons,
        totalUsage: usageStats[0]?.totalUsage || 0,
        totalDiscount: usageStats[0]?.totalDiscount || 0,
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};