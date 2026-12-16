import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    subscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TiffinSubscription',
      default: null,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    purpose: {
      type: String,
      enum: [
        'tiffin_subscription',
        'food_order',
        'chakna_order',
      ],
      default: 'tiffin_subscription',
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    razorpayOrderId: {
      type: String,
      unique: true,
      sparse: true,
    },
    razorpayPaymentId: {
      type: String,
      default: null,
    },
    checkoutId: {
      type: String,
      default: undefined,
    },
    orderSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    status: {
      type: String,
      enum: [
        'created',
        'paid',
        'failed',
        'cancelled',
        'converted_to_cod',
        'refund_pending',
        'refunded',
      ],
      default: 'created',
    },
    convertedToCODAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancellationReason: {
      type: String,
      default: '',
    },
    paidAt: {
      type: Date,
      default: null,
    },
    failureReason: {
      type: String,
      default: '',
    },
  },
  {timestamps: true},
);

paymentSchema.index(
  {user: 1, checkoutId: 1},
  {
    unique: true,
    partialFilterExpression: {
      checkoutId: {$type: 'string'},
    },
  },
);

paymentSchema.index(
  {razorpayPaymentId: 1},
  {
    unique: true,
    partialFilterExpression: {
      razorpayPaymentId: {$type: 'string'},
    },
  },
);

export default mongoose.model('Payment', paymentSchema);