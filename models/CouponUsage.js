import mongoose from 'mongoose';

const couponUsageSchema = new mongoose.Schema(
  {
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Coupon',
      required: true,
      index: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
      unique: true,
    },

    couponCode: {
      type: String,
      required: true,
    },

    orderAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    discountAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    status: {
      type: String,
      enum: ['used', 'cancelled'],
      default: 'used',
    },
  },
  {
    timestamps: true,
  },
);

couponUsageSchema.index({
  coupon: 1,
  user: 1,
  status: 1,
});

export default mongoose.model(
  'CouponUsage',
  couponUsageSchema,
);