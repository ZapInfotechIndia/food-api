
import mongoose from 'mongoose';

const tiffinSubscriptionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    package: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TiffinPackage',
      required: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    startDate: {
      type: String,
      required: true,
    },
    endDate: {
      type: String,
      default: null,
    },
    totalMeals: {
      type: Number,
      required: true,
    },
    deliveredMeals: {
      type: Number,
      default: 0,
    },
    skippedMeals: {
      type: Number,
      default: 0,
    },
    remainingMeals: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: [
        'pending_payment',
        'active',
        'paused',
        'completed',
        'cancelled',
        'payment_failed',
      ],
      default: 'pending_payment',
      index: true,
    },
    deliveryAddress: {
      name: { type: String, default: '' },
      mobile: { type: String, default: '' },
      addressLine: { type: String, required: true },
      city: { type: String, default: '' },
      pincode: { type: String, default: '' },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    pausedAt: {
      type: Date,
      default: null,
    },
    lastRenewedAt: {
      type: Date,
      default: null,
    },
    expiryReminders: [
      {
        endDate: {
          type: String,
          required: true,
        },

        daysRemaining: {
          type: Number,
          enum: [0, 1, 3],
          required: true,
        },

        sentAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
  },
  { timestamps: true },
);

export default mongoose.model('TiffinSubscription', tiffinSubscriptionSchema);
