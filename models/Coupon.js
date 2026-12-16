import mongoose from 'mongoose';

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
      match: /^[A-Z0-9_-]+$/,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },

    discountType: {
      type: String,
      enum: ['flat', 'percentage'],
      required: true,
    },

    discountValue: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Discount must be a whole number.',
      },
    },

    minOrderAmount: {
      type: Number,
      min: 0,
      default: 0,
    },

    maxDiscount: {
      type: Number,
      min: 1,
      default: null,
    },

    applicableServices: {
      type: [
        {
          type: String,
          enum: ['food', 'chakna'],
        },
      ],
      default: ['food', 'chakna'],
      validate: {
        validator: value => value.length > 0,
        message: 'Select at least one service.',
      },
    },

    startDate: {
      type: Date,
      required: true,
      default: Date.now,
    },

    expiryDate: {
      type: Date,
      required: true,
    },

    usageLimit: {
      type: Number,
      min: 1,
      default: null,
      validate: {
        validator: value =>
          value === null || Number.isInteger(value),
        message: 'Usage limit must be a whole number.',
      },
    },

    perUserLimit: {
      type: Number,
      min: 1,
      default: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Per user limit must be a whole number.',
      },
    },

    usedCount: {
      type: Number,
      min: 0,
      default: 0,
    },

    firstOrderOnly: {
      type: Boolean,
      default: false,
    },

    isPublic: {
      type: Boolean,
      default: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

couponSchema.pre('validate', function () {
  if (
    this.discountType === 'percentage' &&
    this.discountValue > 100
  ) {
    this.invalidate(
      'discountValue',
      'Percentage discount cannot exceed 100.',
    );
  }

  if (
    this.startDate &&
    this.expiryDate &&
    this.expiryDate <= this.startDate
  ) {
    this.invalidate(
      'expiryDate',
      'Expiry date must be after start date.',
    );
  }
});

couponSchema.index({
  isActive: 1,
  isPublic: 1,
  startDate: 1,
  expiryDate: 1,
});

export default mongoose.model('Coupon', couponSchema);