import mongoose from 'mongoose';

const bannerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    subtitle: {
      type: String,
      trim: true,
      default: '',
      maxlength: 250,
    },

    image: {
      type: String,
      required: true,
    },

    actionType: {
      type: String,
      enum: ['none', 'food', 'chakna', 'tiffin', 'product'],
      default: 'none',
    },

    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Menu',
      default: null,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    sortOrder: {
      type: Number,
      default: 0,
      min: 0,
    },

    startDate: {
      type: Date,
      default: Date.now,
    },

    expiryDate: {
      type: Date,
      default: null,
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

bannerSchema.pre('validate', function () {
  if (
    this.expiryDate &&
    this.startDate &&
    this.expiryDate <= this.startDate
  ) {
    this.invalidate(
      'expiryDate',
      'Expiry date must be after start date',
    );
  }

  if (this.actionType === 'product' && !this.productId) {
    this.invalidate(
      'productId',
      'Product is required for product banner',
    );
  }

  if (this.actionType !== 'product') {
    this.productId = null;
  }
});

bannerSchema.index({
  isActive: 1,
  sortOrder: 1,
});

export default mongoose.model('Banner', bannerSchema);