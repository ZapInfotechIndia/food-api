import mongoose from 'mongoose';

import TiffinPackage from '../models/TiffinPackage.js';
import TiffinSubscription from '../models/TiffinSubscription.js';
import TiffinDelivery from '../models/TiffinDelivery.js';
import Payment from '../models/Payment.js';

const SUBSCRIPTION_STATUSES = [
  'pending_payment',
  'active',
  'paused',
  'completed',
  'cancelled',
  'payment_failed',
];

const DELIVERY_STATUSES = [
  'scheduled',
  'preparing',
  'out_for_delivery',
  'delivered',
  'skipped',
  'failed',
  'cancelled',
  'paused',
];

const getToday = () => {
  const date = new Date(Date.now() + 330 * 60 * 1000);

  return date.toISOString().slice(0, 10);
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

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const paginationResponse = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
  hasMore: page * limit < total,
});

const isValidDate = value => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const handleError = (res, error) => {
  console.error('Admin tiffin error:', error);

  return res.status(
    error.name === 'CastError' ? 400 : 500,
  ).json({
    success: false,
    message:
      error.name === 'CastError'
        ? 'Invalid request ID'
        : 'Something went wrong',
  });
};

export const getAdminTiffinStats = async (req, res) => {
  try {
    const today = getToday();

    const [
      totalPackages,
      activePackages,
      subscriptionStats,
      deliveryStats,
      revenueStats,
    ] = await Promise.all([
      TiffinPackage.countDocuments(),

      TiffinPackage.countDocuments({
        isActive: true,
      }),

      TiffinSubscription.aggregate([
        {
          $group: {
            _id: '$status',
            count: {$sum: 1},
          },
        },
      ]),

      TiffinDelivery.aggregate([
        {
          $match: {
            deliveryDate: today,
          },
        },
        {
          $group: {
            _id: '$status',
            count: {$sum: 1},
          },
        },
      ]),

      Payment.aggregate([
        {
          $match: {
            purpose: 'tiffin_subscription',
            status: 'paid',
          },
        },
        {
          $group: {
            _id: null,
            total: {$sum: '$amount'},
          },
        },
      ]),
    ]);

    const subscriptions = Object.fromEntries(
      subscriptionStats.map(item => [
        item._id,
        item.count,
      ]),
    );

    const deliveries = Object.fromEntries(
      deliveryStats.map(item => [
        item._id,
        item.count,
      ]),
    );

    return res.json({
      success: true,
      stats: {
        totalPackages,
        activePackages,

        totalSubscriptions: subscriptionStats.reduce(
          (sum, item) => sum + item.count,
          0,
        ),

        activeSubscriptions:
          subscriptions.active || 0,

        pausedSubscriptions:
          subscriptions.paused || 0,

        completedSubscriptions:
          subscriptions.completed || 0,

        cancelledSubscriptions:
          subscriptions.cancelled || 0,

        pendingPayments:
          subscriptions.pending_payment || 0,

        failedPayments:
          subscriptions.payment_failed || 0,

        totalRevenue:
          revenueStats[0]?.total || 0,

        today,

        todayDeliveries: deliveryStats.reduce(
          (sum, item) => sum + item.count,
          0,
        ),

        todayScheduled:
          deliveries.scheduled || 0,

        todayPreparing:
          deliveries.preparing || 0,

        todayOutForDelivery:
          deliveries.out_for_delivery || 0,

        todayDelivered:
          deliveries.delivered || 0,

        todaySkipped:
          deliveries.skipped || 0,

        todayPaused:
          deliveries.paused || 0,

        todayFailed:
          deliveries.failed || 0,

        todayCancelled:
          deliveries.cancelled || 0,

        todayPending:
          (deliveries.scheduled || 0) +
          (deliveries.preparing || 0) +
          (deliveries.out_for_delivery || 0),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminPackages = async (req, res) => {
  try {
    const filter = {
      mealType: 'dinner',
    };

    if (req.query.isActive !== undefined) {
      if (
        !['true', 'false'].includes(req.query.isActive)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Invalid active status',
        });
      }

      filter.isActive = req.query.isActive === 'true';
    }

    if (req.query.durationDays !== undefined) {
      const durationDays = Number(req.query.durationDays);

      if (![7, 15, 30].includes(durationDays)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid package duration',
        });
      }

      filter.durationDays = durationDays;
    }

    const packages = await TiffinPackage.find(filter)
      .sort({
        sortOrder: 1,
        durationDays: 1,
      })
      .lean();

    return res.json({
      success: true,
      count: packages.length,
      data: packages,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminPackageById = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid package ID',
      });
    }

    const tiffinPackage = await TiffinPackage.findById(id);

    if (!tiffinPackage) {
      return res.status(404).json({
        success: false,
        message: 'Package not found',
      });
    }

    const subscriptionCount =
      await TiffinSubscription.countDocuments({
        package: id,
      });

    return res.json({
      success: true,
      data: tiffinPackage,
      subscriptionCount,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminSubscriptions = async (req, res) => {
  try {
    const {
      status,
      search,
      packageId,
    } = req.query;

    const {page, limit, skip} =
      getPagination(req.query);

    const filter = {};

    if (status && status !== 'all') {
      if (!SUBSCRIPTION_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid subscription status',
        });
      }

      filter.status = status;
    }

    if (packageId) {
      if (!mongoose.isValidObjectId(packageId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid package ID',
        });
      }

      filter.package = packageId;
    }

    if (typeof search === 'string' && search.trim()) {
      const regex = new RegExp(
        escapeRegex(search.trim().slice(0, 100)),
        'i',
      );

      filter.$or = [
        {'deliveryAddress.name': regex},
        {'deliveryAddress.mobile': regex},
        {'deliveryAddress.addressLine': regex},
      ];

      if (mongoose.isValidObjectId(search.trim())) {
        filter.$or.push({
          _id: search.trim(),
        });
      }
    }

    const [subscriptions, total] = await Promise.all([
      TiffinSubscription.find(filter)
        .populate('user', 'name mobile email')
        .populate(
          'package',
          'name slug durationDays price features',
        )
        .populate(
          'payment',
          'amount status razorpayPaymentId',
        )
        .sort({createdAt: -1})
        .skip(skip)
        .limit(limit)
        .lean(),

      TiffinSubscription.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      data: subscriptions,
      pagination: paginationResponse(
        page,
        limit,
        total,
      ),
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminSubscriptionById = async (
  req,
  res,
) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid subscription ID',
      });
    }

    const subscription =
      await TiffinSubscription.findById(id)
        .populate('user', 'name mobile email')
        .populate('package')
        .populate(
          'payment',
          'amount status currency razorpayOrderId razorpayPaymentId createdAt',
        )
        .lean();

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: 'Subscription not found',
      });
    }

    const deliveries = await TiffinDelivery.find({
      subscription: id,
    })
      .sort({deliveryDate: 1})
      .lean();

    return res.json({
      success: true,
      data: subscription,
      deliveries,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminDeliveries = async (req, res) => {
  try {
    const {
      date = getToday(),
      status,
      subscriptionId,
    } = req.query;

    const {page, limit, skip} =
      getPagination(req.query);

    const filter = {};

    if (date !== 'all') {
      if (!isValidDate(date)) {
        return res.status(400).json({
          success: false,
          message: 'Date must be in YYYY-MM-DD format',
        });
      }

      filter.deliveryDate = date;
    }

    if (status === 'active') {
      filter.status = {
        $in: [
          'scheduled',
          'preparing',
          'out_for_delivery',
        ],
      };
    } else if (status && status !== 'all') {
      if (!DELIVERY_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid delivery status',
        });
      }

      filter.status = status;
    }

    if (subscriptionId) {
      if (!mongoose.isValidObjectId(subscriptionId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid subscription ID',
        });
      }

      filter.subscription = subscriptionId;
    }

    const [deliveries, total] = await Promise.all([
      TiffinDelivery.find(filter)
        .populate('user', 'name mobile email')
        .populate({
          path: 'subscription',
          select:
            'package status deliveryAddress remainingMeals totalMeals',
          populate: {
            path: 'package',
            select: 'name durationDays price',
          },
        })
        .sort({
          deliveryDate: 1,
          createdAt: 1,
        })
        .skip(skip)
        .limit(limit)
        .lean(),

      TiffinDelivery.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      date,
      data: deliveries,
      pagination: paginationResponse(
        page,
        limit,
        total,
      ),
    });
  } catch (error) {
    return handleError(res, error);
  }
};