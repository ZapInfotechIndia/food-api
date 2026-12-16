
import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    image: {
      type: String,
      default: '',
    },
    serviceType: {
      type: String,
      required: true,
      enum: ['main-course', 'chakna', 'tiffin'],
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
  { timestamps: true }
);

categorySchema.index(
  { serviceType: 1, slug: 1 },
  { unique: true }
);

categorySchema.index({ serviceType: 1, isActive: 1, sortOrder: 1 });

export default mongoose.model('Category', categorySchema);
