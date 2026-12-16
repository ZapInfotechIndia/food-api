import mongoose from 'mongoose';

import User from '../models/User.js';
import Order from '../models/Order.js';
import TiffinSubscription from '../models/TiffinSubscription.js';

const CUSTOMER_FIELDS =
  '_id name mobile email isActive role createdAt updatedAt';

const escapeRegex = value =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const handleError = (res, error) => {
  console.error('Admin customer error:', error);

  return res.status(500).json({
    success: false,
    message: 'Unable to process customer request.',
  });
};

export const getCustomerStats = async (req, res) => {
  try {
    const now = new Date();

    const monthStart = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        1,
      ),
    );

    const [
      totalCustomers,
      activeCustomers,
      blockedCustomers,
      newCustomers,
    ] = await Promise.all([
      User.countDocuments({
        role: 'customer',
      }),

      User.countDocuments({
        role: 'customer',
        isActive: true,
      }),

      User.countDocuments({
        role: 'customer',
        isActive: false,
      }),

      User.countDocuments({
        role: 'customer',
        createdAt: {$gte: monthStart},
      }),
    ]);

    return res.json({
      success: true,
      stats: {
        totalCustomers,
        activeCustomers,
        blockedCustomers,
        newCustomers,
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getCustomers = async (req, res) => {
  try {
    const {search, status = 'all'} = req.query;

    const page = Math.max(
      1,
      parseInt(req.query.page, 10) || 1,
    );

    const limit = Math.min(
      100,
      Math.max(
        1,
        parseInt(req.query.limit, 10) || 20,
      ),
    );

    const filter = {
      role: 'customer',
    };

    if (!['all', 'active', 'blocked'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer status.',
      });
    }

    if (status === 'active') {
      filter.isActive = true;
    }

    if (status === 'blocked') {
      filter.isActive = false;
    }

    if (typeof search === 'string' && search.trim()) {
      const regex = new RegExp(
        escapeRegex(search.trim().slice(0, 100)),
        'i',
      );

      filter.$or = [
        {name: regex},
        {mobile: regex},
        {email: regex},
      ];
    }

    const [customers, total] = await Promise.all([
      User.find(filter)
        .select(CUSTOMER_FIELDS)
        .sort({createdAt: -1, _id: -1})
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      User.countDocuments(filter),
    ]);

    const customerIds = customers.map(
      customer => customer._id,
    );

    const orderStats = await Order.aggregate([
      {
        $match: {
          user: {$in: customerIds},
        },
      },
      {
        $group: {
          _id: '$user',
          totalOrders: {$sum: 1},
          deliveredOrders: {
            $sum: {
              $cond: [
                {$eq: ['$status', 'delivered']},
                1,
                0,
              ],
            },
          },
          deliveredOrderValue: {
            $sum: {
              $cond: [
                {$eq: ['$status', 'delivered']},
                '$total',
                0,
              ],
            },
          },
        },
      },
    ]);

    const statsMap = new Map(
      orderStats.map(item => [
        String(item._id),
        item,
      ]),
    );

    const data = customers.map(customer => {
      const stats = statsMap.get(
        String(customer._id),
      );

      return {
        ...customer,
        totalOrders: stats?.totalOrders || 0,
        deliveredOrders: stats?.deliveredOrders || 0,
        deliveredOrderValue:
          stats?.deliveredOrderValue || 0,
      };
    });

    return res.json({
      success: true,
      data,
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

export const getCustomerById = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID.',
      });
    }

    const customer = await User.findOne({
      _id: id,
      role: 'customer',
    })
      .select(`${CUSTOMER_FIELDS} addresses`)
      .lean();

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found.',
      });
    }

    const [
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      orderValue,
      recentOrders,
      subscriptions,
      totalSubscriptions,
      activeSubscriptions,
    ] = await Promise.all([
      Order.countDocuments({
        user: customer._id,
      }),

      Order.countDocuments({
        user: customer._id,
        status: 'delivered',
      }),

      Order.countDocuments({
        user: customer._id,
        status: 'cancelled',
      }),

      Order.aggregate([
        {
          $match: {
            user: customer._id,
            status: 'delivered',
          },
        },
        {
          $group: {
            _id: null,
            total: {$sum: '$total'},
          },
        },
      ]),

      Order.find({
        user: customer._id,
      })
        .select(
          'orderNumber orderType status total paymentMethod paymentStatus createdAt',
        )
        .sort({createdAt: -1})
        .limit(20)
        .lean(),

      TiffinSubscription.find({
        user: customer._id,
      })
        .populate(
          'package',
          'name durationDays price',
        )
        .populate(
          'payment',
          'amount status',
        )
        .sort({createdAt: -1})
        .limit(20)
        .lean(),

      TiffinSubscription.countDocuments({
        user: customer._id,
      }),

      TiffinSubscription.countDocuments({
        user: customer._id,
        status: 'active',
      }),
    ]);

    return res.json({
      success: true,
      data: customer,
      stats: {
        totalOrders,
        deliveredOrders,
        cancelledOrders,
        deliveredOrderValue:
          orderValue[0]?.total || 0,
        totalSubscriptions,
        activeSubscriptions,
      },
      recentOrders,
      subscriptions,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateCustomerStatus = async (req, res) => {
  try {
    const {id} = req.params;
    const {isActive} = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid customer ID.',
      });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'Valid account status is required.',
      });
    }

    const customer = await User.findOneAndUpdate(
      {
        _id: id,
        role: 'customer',
      },
      {
        $set: {isActive},
      },
      {
        new: true,
        runValidators: true,
      },
    ).select(CUSTOMER_FIELDS);

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found.',
      });
    }

    return res.json({
      success: true,
      message: isActive
        ? 'Customer account activated.'
        : 'Customer account deactivated.',
      data: customer,
    });
  } catch (error) {
    return handleError(res, error);
  }
};