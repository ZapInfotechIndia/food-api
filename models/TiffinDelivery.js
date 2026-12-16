
import mongoose from 'mongoose';

const tiffinDeliverySchema = new mongoose.Schema(
  {
    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TiffinSubscription',
      required: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    deliveryDate: {
      type: String,
      required: true,
    },
    mealType: {
      type: String,
      enum: ['dinner'],
      default: 'dinner',
    },
    status: {
      type: String,
      enum: [
        'scheduled',
        'preparing',
        'out_for_delivery',
        'delivered',
        'skipped',
        'failed',
        'cancelled',
        'paused',
      ],
      default: 'scheduled',
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    skipReason: {
      type: String,
      default: '',
    },
    notes: {
      type: String,
      default: '',
    },
  },
  { timestamps: true },
);

tiffinDeliverySchema.index(
  { subscription: 1, deliveryDate: 1 },
  { unique: true },
);

export default mongoose.model('TiffinDelivery', tiffinDeliverySchema);
