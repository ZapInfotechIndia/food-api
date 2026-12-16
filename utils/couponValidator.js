import Coupon from '../models/Coupon.js';
import CouponUsage from '../models/CouponUsage.js';
import Order from '../models/Order.js';

const failure = message => ({
  success: false,
  message,
});

export const validateCoupon = async ({
  code,
  userId,
  subtotal,
  orderType,
  session = null,
}) => {
  if (
    typeof code !== 'string' ||
    !code.trim() ||
    code.length > 30
  ) {
    return failure('Enter a valid coupon code.');
  }

  if (
    typeof subtotal !== 'number' ||
    !Number.isFinite(subtotal) ||
    subtotal <= 0
  ) {
    return failure('Invalid order amount.');
  }

  if (!['food', 'chakna'].includes(orderType)) {
    return failure('Invalid order type.');
  }

  if (!userId) {
    return failure('Please login to apply coupon.');
  }

  const coupon = await Coupon.findOne({
    code: code.trim().toUpperCase(),
  }).session(session);

  if (!coupon) {
    return failure('Invalid coupon code.');
  }

  if (!coupon.isActive) {
    return failure('This coupon is not active.');
  }

  const now = new Date();

  if (coupon.startDate > now) {
    return failure('This coupon is not available yet.');
  }

  if (coupon.expiryDate <= now) {
    return failure('This coupon has expired.');
  }

  if (
    coupon.usageLimit !== null &&
    coupon.usedCount >= coupon.usageLimit
  ) {
    return failure('Coupon usage limit has been reached.');
  }

  if (!coupon.applicableServices.includes(orderType)) {
    return failure(
      'This coupon is not applicable to this service.',
    );
  }

  if (subtotal < coupon.minOrderAmount) {
    return failure(
      `Minimum order amount of ₹${coupon.minOrderAmount} is required.`,
    );
  }

  const userUsage = await CouponUsage.countDocuments({
    coupon: coupon._id,
    user: userId,
    status: 'used',
  }).session(session);

  if (userUsage >= coupon.perUserLimit) {
    return failure(
      'You have already reached the usage limit for this coupon.',
    );
  }

  if (coupon.firstOrderOnly) {
    const existingOrder = await Order.exists({
      user: userId,
      status: {$ne: 'cancelled'},
    }).session(session);

    if (existingOrder) {
      return failure(
        'This coupon is applicable only on your first order.',
      );
    }
  }

  let discountAmount = 0;

  if (coupon.discountType === 'flat') {
    discountAmount = coupon.discountValue;
  }

  if (coupon.discountType === 'percentage') {
    discountAmount =
      (subtotal * coupon.discountValue) / 100;
  }

  if (coupon.maxDiscount !== null) {
    discountAmount = Math.min(
      discountAmount,
      coupon.maxDiscount,
    );
  }

  discountAmount = Math.min(
    discountAmount,
    subtotal,
  );

  discountAmount =
    Math.floor(discountAmount * 100) / 100;

  if (discountAmount <= 0) {
    return failure('No discount is applicable.');
  }

  return {
    success: true,
    message: 'Coupon applied successfully.',
    coupon,
    discountAmount,
    discountedSubtotal:
      Math.round((subtotal - discountAmount) * 100) / 100,
  };
};