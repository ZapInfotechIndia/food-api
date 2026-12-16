
import mongoose from 'mongoose';

const tiffinPackageSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    durationDays: {
      type: Number,
      required: true,
      enum: [7, 15, 30],
    },
    mealType: {
      type: String,
      default: 'dinner',
      enum: ['dinner'],
    },
    price: {
      type: Number,
      required: true,
      min: 1,
    },
    features: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true },
);

export default mongoose.model('TiffinPackage', tiffinPackageSchema);
