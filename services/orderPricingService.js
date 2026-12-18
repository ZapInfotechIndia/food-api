import mongoose from 'mongoose';
import Menu from '../models/Menu.js';
import Category from '../models/Category.js';

import {
  CouponError,
} from '../utils/couponRedemption.js';

import {
  validateOrderAddons,
} from './addonService.js';

const GST_RATE = 5;

export const roundMoney = value =>
  Math.round(Number(value) * 100) / 100;

export const prepareOrderData = async (
  body,
  userId,
  session = null,
) => {
  const {
    items,
    address,
    customer,
    deliveryInstructions,
    location,
    orderType = 'food',
    couponCode,
  } = body;

  if (!Array.isArray(items) || !items.length) {
    throw new CouponError('Cart is empty', 400);
  }

  if (items.length > 100) {
    throw new CouponError(
      'Too many cart items',
      400,
    );
  }

  if (!['food', 'chakna'].includes(orderType)) {
    throw new CouponError(
      'Invalid order type',
      400,
    );
  }

  if (
    typeof customer?.name !== 'string' ||
    !customer.name.trim()
  ) {
    throw new CouponError(
      'Customer name required',
      400,
    );
  }

  if (
    !/^[6-9]\d{9}$/.test(
      String(customer?.mobile || ''),
    )
  ) {
    throw new CouponError(
      'Valid mobile number required',
      400,
    );
  }

  if (
    typeof address !== 'string' ||
    !address.trim()
  ) {
    throw new CouponError(
      'Delivery address required',
      400,
    );
  }

  if (
    couponCode != null &&
    (
      typeof couponCode !== 'string' ||
      couponCode.length > 30
    )
  ) {
    throw new CouponError(
      'Invalid coupon code',
      400,
    );
  }

  const normalizedCouponCode =
    typeof couponCode === 'string'
      ? couponCode.trim().toUpperCase()
      : '';

  const distanceKm = Number(
    location?.distanceKm ?? NaN,
  );

  if (
    !Number.isFinite(distanceKm) ||
    distanceKm < 0 ||
    distanceKm > 15
  ) {
    throw new CouponError(
      'Delivery is available within 15 km only',
      400,
    );
  }

  const expectedServiceType =
    orderType === 'chakna'
      ? 'chakna'
      : 'main-course';

  const safeItems = [];

  let foodSubtotal = 0;
  let addonsSubtotal = 0;
  let subtotal = 0;

  for (const item of items) {
    const menuItemId = item?.menuItem;
    const quantity = Number(item?.quantity);

    if (
      typeof menuItemId !== 'string' ||
      !/^[a-f\d]{24}$/i.test(menuItemId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 50
    ) {
      throw new CouponError(
        'Invalid order item',
        400,
      );
    }

    const menuQuery = Menu.findOne({
      _id: menuItemId,
      isAvailable: true,
    });

    if (session) {
      menuQuery.session(session);
    }

    const menuItem = await menuQuery.lean();

    if (!menuItem) {
      throw new CouponError(
        'One or more menu items are unavailable',
        400,
      );
    }

    if (
      menuItem.serviceType !== expectedServiceType
    ) {
      throw new CouponError(
        'Food and Chakna items must be ordered separately',
        400,
      );
    }

    const categoryQuery = Category.exists({
      _id: menuItem.category,
      serviceType: menuItem.serviceType,
      isActive: true,
    });

    if (session) {
      categoryQuery.session(session);
    }

    const activeCategory = await categoryQuery;

    if (!activeCategory) {
      throw new CouponError(
        `${menuItem.name} is currently unavailable`,
        400,
      );
    }

    const price = Number(menuItem.price);

    if (
      !Number.isFinite(price) ||
      price < 0
    ) {
      throw new CouponError(
        'Invalid menu item price',
        400,
      );
    }

    let validatedAddons;

    try {
      validatedAddons = await validateOrderAddons(
        item.addons,
        menuItem,
        session,
      );
    } catch (error) {
      if (error.statusCode === 400) {
        throw new CouponError(
          error.message,
          400,
        );
      }

      throw error;
    }

    const safeAddons = validatedAddons.addons;

    const addonTotal = roundMoney(
      validatedAddons.addonTotal,
    );

    const unitPrice = roundMoney(price);

    const foodTotal = roundMoney(
      unitPrice * quantity,
    );

    const lineTotal = roundMoney(
      foodTotal + addonTotal,
    );

    safeItems.push({
      menuItem: menuItem._id,

      name: menuItem.name,

      image: menuItem.image || '',

      quantity,

      price: unitPrice,

      addons: safeAddons,

      addonTotal,

      total: lineTotal,
    });

    foodSubtotal += foodTotal;

    addonsSubtotal += addonTotal;

    subtotal += lineTotal;
  }

  foodSubtotal = roundMoney(foodSubtotal);

  addonsSubtotal = roundMoney(addonsSubtotal);

  subtotal = roundMoney(subtotal);

  const deliveryCharge =
    distanceKm > 5
      ? Math.ceil(distanceKm - 5) * 10
      : 0;

  const orderId = new mongoose.Types.ObjectId();

  return {
    _id: orderId,

    orderNumber:
      `FD${Date.now()}${orderId.toString().slice(-6)}`,

    user: userId,

    orderType,

    pricingVersion: 2,

    customer: {
      name: customer.name.trim(),
      mobile: String(customer.mobile),
    },

    items: safeItems,

    address: address.trim(),

    deliveryInstructions: String(
      deliveryInstructions || '',
    ).trim(),

    location: {
      distanceKm,
    },

    foodSubtotal,

    addonsSubtotal,

    subtotal,

    deliveryCharge,

    gstRate: GST_RATE,

    couponCode: normalizedCouponCode,
  };
};

export const calculateOrderBill = (
  orderData,
  couponData = null,
  discount = 0,
) => {
  const subtotal = roundMoney(
    orderData.subtotal,
  );

  const discountAmount = roundMoney(
    Math.min(
      subtotal,
      Math.max(0, Number(discount) || 0),
    ),
  );

  const discountedSubtotal = roundMoney(
    subtotal - discountAmount,
  );

  const taxableAmount = roundMoney(
    discountedSubtotal +
      orderData.deliveryCharge,
  );

  const gstAmount = Math.round(
    (taxableAmount * GST_RATE) / 100,
  );

  const total = roundMoney(
    taxableAmount + gstAmount,
  );

  const {
    couponCode,
    ...baseOrder
  } = orderData;

  return {
    ...baseOrder,

    coupon: couponData
      ? {
          couponId: couponData._id,
          code: couponData.code,
          discountType: couponData.discountType,
          discountValue: couponData.discountValue,
        }
      : undefined,

    discountAmount,

    discountedSubtotal,

    taxableAmount,

    gstRate: GST_RATE,

    gstAmount,

    total,
  };
};