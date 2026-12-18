import mongoose from 'mongoose';

import Order from '../models/Order.js';
import User from '../models/User.js';

import {
  CouponError,
  redeemCoupon,
  recordCouponUsage,
} from '../utils/couponRedemption.js';

import {
  prepareOrderData,
  calculateOrderBill,
} from '../services/orderPricingService.js';

import {
  publishNewOrder,
} from '../services/orderEventService.js';

export const createOrder = async (req, res) => {
  let session = null;

  try {
    const userId = req.user._id;

    if (req.body.paymentMethod !== 'cod') {
      return res.status(400).json({
        success: false,
        message:
          'Use the online payment endpoint for Razorpay payments',
      });
    }

    const transactionsEnabled =
      process.env.COUPON_TRANSACTIONS_ENABLED ===
      'true';

    let order;

    const saveOrder = async activeSession => {
      let couponData = null;
      let discountAmount = 0;

      if (activeSession) {
        const lockedUser =
          await User.findOneAndUpdate(
            {
              _id: userId,
              isActive: true,
            },
            {
              $inc: {
                orderRevision: 1,
              },
            },
            {
              new: true,
              session: activeSession,
            },
          );

        if (!lockedUser) {
          throw new CouponError(
            'Customer account is unavailable',
            403,
          );
        }
      }

      const preparedOrder =
        await prepareOrderData(
          req.body,
          userId,
          activeSession,
        );

      if (
        preparedOrder.couponCode &&
        !transactionsEnabled
      ) {
        throw new CouponError(
          'Coupon redemption is temporarily unavailable',
          503,
        );
      }

      if (preparedOrder.couponCode) {
        const redemption = await redeemCoupon({
          code: preparedOrder.couponCode,
          userId,
          subtotal: preparedOrder.subtotal,
          orderType: preparedOrder.orderType,
          session: activeSession,
        });

        couponData = redemption.coupon;

        discountAmount =
          redemption.discountAmount;
      }

      const bill = calculateOrderBill(
        preparedOrder,
        couponData,
        discountAmount,
      );

      const expectedTotal =
        req.body.expectedTotal;

      if (expectedTotal !== undefined) {
        if (
          typeof expectedTotal !== 'number' ||
          !Number.isFinite(expectedTotal) ||
          expectedTotal < 0
        ) {
          throw new CouponError(
            'Invalid expected total',
            400,
          );
        }

        if (
          Math.round(expectedTotal * 100) !==
          Math.round(bill.total * 100)
        ) {
          throw new CouponError(
            'Order total has changed. Please review your cart.',
            409,
          );
        }
      }

      const orderData = {
        ...bill,

        paymentMethod: 'cod',

        paymentStatus: 'pending',

        status: 'placed',

        statusHistory: [
          {
            status: 'placed',
            note: 'Order placed successfully',
          },
        ],
      };

      if (activeSession) {
        const [createdOrder] =
          await Order.create(
            [orderData],
            {
              session: activeSession,
            },
          );

        order = createdOrder;
      } else {
        order = await Order.create(orderData);
      }

      if (couponData) {
        await recordCouponUsage({
          coupon: couponData,
          userId,
          orderId: order._id,
          subtotal: preparedOrder.subtotal,
          discountAmount,
          session: activeSession,
        });
      }
    };

    if (transactionsEnabled) {
      session = await mongoose.startSession();

      await session.withTransaction(
        async () => {
          await saveOrder(session);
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
    } else {
      await saveOrder(null);
    }

    const responseOrder =
      await publishNewOrder(order);

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully',
      order: responseOrder,
    });
  } catch (error) {
    console.error(
      'Create order error:',
      error,
    );

    if (error instanceof CouponError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    if (error.code === 20) {
      return res.status(503).json({
        success: false,
        message:
          'Database transaction support is unavailable',
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Unable to place order',
    });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

export const getMyOrders = async (req, res) => {
  try {
    const orders = await Order.find({
      user: req.user._id,
    }).sort({
      createdAt: -1,
    });

    return res.json({
      success: true,
      orders,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Unable to fetch orders',
    });
  }
};

export const getOrderById = async (req, res) => {
  try {
    if (
      !mongoose.isValidObjectId(req.params.id)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID',
      });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    return res.json({
      success: true,
      order,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Unable to fetch order',
    });
  }
};