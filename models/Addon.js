import mongoose from 'mongoose';

const addonSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: '',
      trim: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    serviceTypes: [
      {
        type: String,
        enum: ['main-course', 'chakna'],
      },
    ],

    categories: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
      },
    ],

    menuItems: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Menu',
      },
    ],

    image: {
      type: String,
      default: '',
    },

    unit: {
      type: String,
      default: 'piece',
    },

    maxQuantity: {
      type: Number,
      default: 20,
      min: 1,
    },

    isAvailable: {
      type: Boolean,
      default: true,
    },

    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

addonSchema.index({
  isAvailable: 1,
  serviceTypes: 1,
});

export default mongoose.model('Addon', addonSchema);