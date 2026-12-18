import mongoose from 'mongoose';
import {ORDER_STATUSES} from '../utils/orderStatus.js';

const orderAddonSchema = new mongoose.Schema({
  addonId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Addon',
    default: null,
  },
  name: {
    type: String,
    required: true,
  },
  price: {
    type: Number,
    required: true,
    min: 0,
  },
  quantity: {
    type: Number,
    default: 1,
    min: 1,
    validate: Number.isInteger,
  },
  unit: {
    type: String,
    default: 'piece',
  },
  total: {
    type: Number,
    min: 0,
  },
});

const orderItemSchema = new mongoose.Schema({
  menuItem: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Menu',
    required: true,
  },
  name: {
    type: String,
    required: true,
  },
  image: {
    type: String,
    default: '',
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
  },
  price: {
    type: Number,
    required: true,
    min: 0,
  },
  addons: {
    type: [orderAddonSchema],
    default: [],
  },
  addonTotal: {
    type: Number,
    min: 0,
  },
  total: {
    type: Number,
    required: true,
    min: 0,
  },
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    orderType: {
      type: String,
      enum: ['food', 'chakna'],
      default: 'food',
    },
    customer: {
      name: {
        type: String,
        required: true,
      },
      mobile: {
        type: String,
        required: true,
      },
    },
    items: {
      type: [orderItemSchema],
      required: true,
    },
    address: {
      type: String,
      required: true,
    },
    deliveryInstructions: {
      type: String,
      default: '',
    },
    location: {
      distanceKm: {
        type: Number,
        default: 0,
      },
    },
    pricingVersion: {
      type: Number,
      enum: [1, 2],
      default: 1,
    },
    foodSubtotal: {
      type: Number,
      min: 0,
    },
    addonsSubtotal: {
      type: Number,
      min: 0,
    },
    subtotal: {
      type: Number,
      required: true,
    },
    coupon: {
      couponId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Coupon',
        default: null,
      },
      code: {
        type: String,
        default: '',
      },
      discountType: {
        type: String,
        enum: ['flat', 'percentage'],
        default: null,
      },
      discountValue: {
        type: Number,
        default: 0,
      },
    },
    discountAmount: {
      type: Number,
      min: 0,
      default: 0,
    },
    discountedSubtotal: {
      type: Number,
      min: 0,
    },
    deliveryCharge: {
      type: Number,
      default: 0,
    },
    taxableAmount: {
      type: Number,
      required: true,
    },
    gstRate: {
      type: Number,
      default: 5,
    },
    gstAmount: {
      type: Number,
      required: true,
    },
    total: {
      type: Number,
      required: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    paymentMethod: {
      type: String,
      enum: ['cod', 'online'],
      default: 'cod',
    },
    paymentStatus: {
      type: String,
      enum: [
        'pending',
        'paid',
        'failed',
        'refund_pending',
        'refunded',
      ],
      default: 'pending',
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'placed',
    },
    statusHistory: [
      {
        status: {
          type: String,
          enum: ORDER_STATUSES,
        },
        note: {
          type: String,
          default: '',
        },
        updatedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          default: null,
        },
        updatedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    cancelReason: {
      type: String,
      default: '',
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    preparingAt: {
      type: Date,
      default: null,
    },
    readyAt: {
      type: Date,
      default: null,
    },
    dispatchedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

orderSchema.index({
  status: 1,
  createdAt: -1,
});

orderSchema.index({
  createdAt: -1,
});

orderSchema.index({
  orderType: 1,
  createdAt: -1,
});

orderSchema.index(
  {payment: 1},
  {
    unique: true,
    partialFilterExpression: {
      payment: {
        $type: 'objectId',
      },
    },
  },
);

export default mongoose.model('Order', orderSchema);