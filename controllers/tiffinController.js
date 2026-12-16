
import crypto from 'crypto';
import mongoose from 'mongoose';

import TiffinPackage from '../models/TiffinPackage.js';
import TiffinSubscription from '../models/TiffinSubscription.js';
import TiffinDelivery from '../models/TiffinDelivery.js';
import Payment from '../models/Payment.js';

import razorpay from '../config/razorpay.js';

import {
  addDays,
  toDateString,
  generateDeliveries,
  updateSubscriptionProgress,
} from '../utils/tiffinScheduler.js';
import {
  notifyNewTiffinSubscription,
  notifyTiffinDeliveryStatus,
  notifyTiffinExpiry,
} from '../services/tiffinNotificationService.js';

const getUserId = req => req.user?._id || req.user?.id;

const getDateToday = () => toDateString(new Date());

const getRazorpaySignature = (orderId, paymentId) =>
  crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

const validAddress = address =>
  address &&
  typeof address.addressLine === 'string' &&
  address.addressLine.trim().length >= 5;

export const getPackages = async (req, res) => {
  try {
    const packages = await TiffinPackage.find({
      isActive: true,
      mealType: 'dinner',
    }).sort({ sortOrder: 1 });

    res.json({
      success: true,
      count: packages.length,
      data: packages,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Unable to fetch tiffin packages.',
    });
  }
};

export const createPackage = async (req, res) => {
  try {
    const {
      name,
      slug,
      description,
      durationDays,
      price,
      features,
      sortOrder,
    } = req.body;

    const tiffinPackage = await TiffinPackage.create({
      name,
      slug,
      description,
      durationDays,
      mealType: 'dinner',
      price,
      features,
      sortOrder,
    });

    res.status(201).json({
      success: true,
      message: 'Dinner package created.',
      data: tiffinPackage,
    });
  } catch (error) {
    res.status(error.code === 11000 ? 409 : 400).json({
      success: false,
      message:
        error.code === 11000
          ? 'Package slug already exists.'
          : error.message,
    });
  }
};

export const updatePackage = async (req, res) => {
  try {
    const allowedFields = [
      'name',
      'description',
      'price',
      'features',
      'isActive',
      'sortOrder',
    ];

    const updates = {};

    allowedFields.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const tiffinPackage = await TiffinPackage.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true },
    );

    if (!tiffinPackage) {
      return res.status(404).json({
        success: false,
        message: 'Package not found.',
      });
    }

    res.json({
      success: true,
      message: 'Package updated.',
      data: tiffinPackage,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const createSubscriptionOrder = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { packageId, startDate, deliveryAddress } = req.body;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!packageId || !startDate || !validAddress(deliveryAddress)) {
      return res.status(400).json({
        success: false,
        message: 'Package, start date and valid delivery address are required.',
      });
    }

    const selectedDate = toDateString(startDate);

    if (selectedDate < getDateToday()) {
      return res.status(400).json({
        success: false,
        message: 'Start date cannot be in the past.',
      });
    }

    const tiffinPackage = await TiffinPackage.findOne({
      _id: packageId,
      isActive: true,
      mealType: 'dinner',
    });

    if (!tiffinPackage) {
      return res.status(404).json({
        success: false,
        message: 'Dinner package not found.',
      });
    }

    const amount = Math.round(tiffinPackage.price * 100);

    const order = await razorpay.orders.create({
      amount,
      currency: 'INR',
      receipt: `tiffin_${Date.now()}`,
      notes: {
        userId: String(userId),
        packageId: String(tiffinPackage._id),
      },
    });

    const subscription = await TiffinSubscription.create({
      user: userId,
      package: tiffinPackage._id,
      startDate: selectedDate,
      totalMeals: tiffinPackage.durationDays,
      deliveredMeals: 0,
      skippedMeals: 0,
      remainingMeals: tiffinPackage.durationDays,
      status: 'pending_payment',
      deliveryAddress,
    });

    const payment = await Payment.create({
      user: userId,
      subscription: subscription._id,
      purpose: 'tiffin_subscription',
      amount: tiffinPackage.price,
      currency: 'INR',
      razorpayOrderId: order.id,
      status: 'created',
    });

    subscription.payment = payment._id;
    await subscription.save();

    res.status(201).json({
      success: true,
      message: 'Payment order created.',
      data: {
        subscriptionId: subscription._id,
        paymentId: payment._id,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        package: {
          name: tiffinPackage.name,
          durationDays: tiffinPackage.durationDays,
          mealType: 'dinner',
          price: tiffinPackage.price,
        },
      },
    });
  } catch (error) {
    console.error('Tiffin order error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to create payment order.',
    });
  }
};

export const verifySubscriptionPayment = async (req, res) => {
  try {
    const userId = getUserId(req);

    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification details are required.',
      });
    }

    const payment = await Payment.findOne({
      razorpayOrderId: razorpay_order_id,
      user: userId,
      purpose: 'tiffin_subscription',
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment record not found.',
      });
    }

    if (payment.status === 'paid') {
      const existing = await TiffinSubscription.findById(
        payment.subscription,
      );

      return res.json({
        success: true,
        message: 'Subscription is already activated.',
        data: existing,
      });
    }

    const expectedSignature = getRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
    );

    const signatureBuffer = Buffer.from(expectedSignature);
    const receivedBuffer = Buffer.from(razorpay_signature);

    if (
      signatureBuffer.length !== receivedBuffer.length ||
      !crypto.timingSafeEqual(signatureBuffer, receivedBuffer)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature.',
      });
    }

    const razorpayPayment = await razorpay.payments.fetch(
      razorpay_payment_id,
    );

    if (
      razorpayPayment.order_id !== razorpay_order_id ||
      razorpayPayment.status !== 'captured' ||
      razorpayPayment.amount !== Math.round(payment.amount * 100)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Payment is not captured or amount does not match.',
      });
    }

    const subscription = await TiffinSubscription.findOne({
      _id: payment.subscription,
      user: userId,
      status: 'pending_payment',
    });

    if (!subscription) {
      return res.status(409).json({
        success: false,
        message: 'Subscription cannot be activated.',
      });
    }

    payment.razorpayPaymentId = razorpay_payment_id;
    payment.status = 'paid';
    await payment.save();

    subscription.status = 'active';
    await subscription.save();

    notifyNewTiffinSubscription(subscription).catch(error => {
      console.error(
        'Tiffin Subscription Notification Error:',
        error.message,
      );
    });

    await generateDeliveries(subscription);

    res.json({
      success: true,
      message: 'Dinner subscription activated successfully.',
      data: subscription,
    });
  } catch (error) {
    console.error('Tiffin payment verification error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to verify payment.',
    });
  }
};

export const getMySubscription = async (req, res) => {
  try {
    const userId = getUserId(req);

    const subscription = await TiffinSubscription.findOne({
      user: userId,
      status: { $in: ['active', 'paused'] },
    })
      .sort({ createdAt: -1 })
      .populate('package', 'name slug durationDays price features')
      .populate('payment', 'amount status razorpayPaymentId');

    res.json({
      success: true,
      data: subscription,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Unable to fetch subscription.',
    });
  }
};

export const getSubscriptionCalendar = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { month, year } = req.query;

    const monthNumber = Number(month);
    const yearNumber = Number(year);

    if (
      !Number.isInteger(monthNumber) ||
      monthNumber < 1 ||
      monthNumber > 12 ||
      !Number.isInteger(yearNumber) ||
      yearNumber < 2020 ||
      yearNumber > 2100
    ) {
      return res.status(400).json({
        success: false,
        message: 'Valid month and year are required.',
      });
    }

    const prefix = `${yearNumber}-${String(monthNumber).padStart(2, '0')}`;

    const subscriptions = await TiffinSubscription.find({
      user: userId,
      status: { $in: ['active', 'paused', 'completed'] },
    }).select('_id');

    const subscriptionIds = subscriptions.map(item => item._id);

    const deliveries = await TiffinDelivery.find({
      user: userId,
      subscription: { $in: subscriptionIds },
      deliveryDate: { $regex: `^${prefix}` },
    })
      .sort({ deliveryDate: 1 })
      .populate('subscription', 'status startDate endDate');

    res.json({
      success: true,
      month: monthNumber,
      year: yearNumber,
      count: deliveries.length,
      data: deliveries,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Unable to fetch dinner calendar.',
    });
  }
};

export const skipDinner = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { deliveryId, reason } = req.body;

    const delivery = await TiffinDelivery.findOne({
      _id: deliveryId,
      user: userId,
      status: 'scheduled',
    });

    if (!delivery) {
      return res.status(404).json({
        success: false,
        message: 'Scheduled dinner not found.',
      });
    }

    if (delivery.deliveryDate <= getDateToday()) {
      return res.status(400).json({
        success: false,
        message: 'Only future dinners can be skipped.',
      });
    }

    const subscription = await TiffinSubscription.findOne({
      _id: delivery.subscription,
      user: userId,
      status: 'active',
    });

    if (!subscription) {
      return res.status(400).json({
        success: false,
        message: 'Active subscription required.',
      });
    }

    const lastDelivery = await TiffinDelivery.findOne({
      subscription: subscription._id,
    }).sort({ deliveryDate: -1 });

    const nextDate = addDays(lastDelivery.deliveryDate, 1);

    delivery.status = 'skipped';
    delivery.skipReason = reason || '';
    await delivery.save();

    await TiffinDelivery.create({
      subscription: subscription._id,
      user: userId,
      deliveryDate: nextDate,
      mealType: 'dinner',
      status: 'scheduled',
    });

    await updateSubscriptionProgress(subscription);

    res.json({
      success: true,
      message: 'Dinner skipped. Your remaining dinner has been rescheduled.',
      data: {
        skippedDate: delivery.deliveryDate,
        newDeliveryDate: nextDate,
        subscription,
      },
    });
  } catch (error) {
    console.error('Skip dinner error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to skip dinner.',
    });
  }
};


export const pauseSubscription = async (req, res) => {
  try {
    const userId = getUserId(req);

    const subscription = await TiffinSubscription.findOne({
      user: userId,
      status: 'active',
    });

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: 'Active subscription not found.',
      });
    }

    await TiffinDelivery.updateMany(
      {
        subscription: subscription._id,
        status: 'scheduled',
        deliveryDate: { $gt: getDateToday() },
      },
      { $set: { status: 'paused' } },
    );

    subscription.status = 'paused';
    subscription.pausedAt = new Date();

    await subscription.save();

    res.json({
      success: true,
      message: 'Dinner subscription paused.',
      data: subscription,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Unable to pause subscription.',
    });
  }
};

export const resumeSubscription = async (req, res) => {
  try {
    const userId = getUserId(req);

    const subscription = await TiffinSubscription.findOne({
      user: userId,
      status: 'paused',
    });

    if (!subscription || !subscription.pausedAt) {
      return res.status(404).json({
        success: false,
        message: 'Paused subscription not found.',
      });
    }

    const pausedDays = Math.max(
      1,
      Math.ceil(
        (Date.now() - subscription.pausedAt.getTime()) /
        (24 * 60 * 60 * 1000),
      ),
    );

    const pausedDeliveries = await TiffinDelivery.find({
      subscription: subscription._id,
      status: 'paused',
    }).sort({ deliveryDate: 1 });

    const reservedDeliveries = await TiffinDelivery.find({
      subscription: subscription._id,
      status: { $ne: 'paused' },
    }).select('deliveryDate');

    const reservedDates = new Set(
      reservedDeliveries.map(item => item.deliveryDate),
    );

    const originalDates = pausedDeliveries.map(item => item.deliveryDate);

    for (const delivery of pausedDeliveries) {
      delivery.deliveryDate = `TEMP-${delivery._id}`;
      await delivery.save();
    }

    for (let i = 0; i < pausedDeliveries.length; i++) {
      let nextDate = addDays(originalDates[i], pausedDays);

      while (reservedDates.has(nextDate)) {
        nextDate = addDays(nextDate, 1);
      }

      const delivery = pausedDeliveries[i];
      delivery.deliveryDate = nextDate;
      delivery.status = 'scheduled';
      await delivery.save();

      reservedDates.add(nextDate);
    }

    const lastDelivery = await TiffinDelivery.findOne({
      subscription: subscription._id,
    }).sort({ deliveryDate: -1 });

    subscription.endDate = lastDelivery?.deliveryDate || subscription.endDate;
    subscription.status = 'active';
    subscription.pausedAt = null;

    await subscription.save();

    res.json({
      success: true,
      message: 'Dinner subscription resumed.',
      data: subscription,
    });
  } catch (error) {
    console.error('Resume subscription error:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to resume subscription.',
    });
  }
};


const DELIVERY_TRANSITIONS = {
  scheduled: ['preparing'],
  preparing: ['out_for_delivery'],
  out_for_delivery: ['delivered', 'failed'],
  delivered: [],
  skipped: [],
  failed: [],
  cancelled: [],
  paused: [],
};

export const updateDeliveryStatus = async (req, res) => {
  try {
    const { deliveryId } = req.params;
    const { status, notes } = req.body || {};

    if (!mongoose.isValidObjectId(deliveryId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid delivery ID.',
      });
    }

    const allowedStatuses = [
      'preparing',
      'out_for_delivery',
      'delivered',
      'failed',
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid delivery status.',
      });
    }

    if (
      notes !== undefined &&
      (
        typeof notes !== 'string' ||
        notes.length > 500
      )
    ) {
      return res.status(400).json({
        success: false,
        message: 'Notes must not exceed 500 characters.',
      });
    }

    if (
      status === 'failed' &&
      !notes?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Delivery failure reason is required.',
      });
    }

    const delivery = await TiffinDelivery.findById(
      deliveryId,
    );

    if (!delivery) {
      return res.status(404).json({
        success: false,
        message: 'Dinner delivery not found.',
      });
    }

    const subscription =
      await TiffinSubscription.findById(
        delivery.subscription,
      );

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: 'Subscription not found.',
      });
    }

    if (delivery.status === status) {
      await updateSubscriptionProgress(subscription);

      return res.json({
        success: true,
        message: 'Delivery status is already updated.',
        data: delivery,
        subscription,
        allowedStatuses:
          DELIVERY_TRANSITIONS[delivery.status] || [],
      });
    }

    const today = new Date(
      Date.now() + 330 * 60 * 1000,
    )
      .toISOString()
      .slice(0, 10);

    if (delivery.deliveryDate > today) {
      return res.status(400).json({
        success: false,
        message: 'Future dinner delivery cannot be updated.',
      });
    }

    const isActiveSubscription =
      subscription.status === 'active';

    const isPausedSubscription =
      subscription.status === 'paused' &&
      delivery.status !== 'paused' &&
      delivery.deliveryDate <= today;

    if (
      !isActiveSubscription &&
      !isPausedSubscription
    ) {
      return res.status(409).json({
        success: false,
        message: 'Subscription is not available for delivery.',
      });
    }

    const nextStatuses =
      DELIVERY_TRANSITIONS[delivery.status] || [];

    if (!nextStatuses.includes(status)) {
      return res.status(409).json({
        success: false,
        message: `Cannot change delivery status from ${delivery.status} to ${status}.`,
        allowedStatuses: nextStatuses,
      });
    }

    const updates = {
      status,
    };

    if (notes !== undefined) {
      updates.notes = notes.trim();
    }

    if (status === 'delivered') {
      updates.deliveredAt = new Date();
    }

    const updatedDelivery =
      await TiffinDelivery.findOneAndUpdate(
        {
          _id: deliveryId,
          status: delivery.status,
          deliveryDate: delivery.deliveryDate,
        },
        {
          $set: updates,
        },
        {
          new: true,
          runValidators: true,
        },
      );

    if (!updatedDelivery) {
      return res.status(409).json({
        success: false,
        message:
          'Delivery was already modified. Refresh and try again.',
      });
    }

    await updateSubscriptionProgress(subscription);

    const updatedSubscription =
      await TiffinSubscription.findById(
        subscription._id,
      );

    return res.json({
      success: true,
      message:
        status === 'delivered'
          ? 'Dinner delivered successfully.'
          : 'Dinner delivery status updated.',
      data: updatedDelivery,
      subscription: updatedSubscription,
      allowedStatuses:
        DELIVERY_TRANSITIONS[status] || [],
    });
  } catch (error) {
    console.error(
      'Update tiffin delivery error:',
      error,
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to update dinner delivery.',
    });
  }
};
