
import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    title: {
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
    subtitle: {
      type: String,
      default: '',
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    icon: {
      type: String,
      default: '',
    },
    image: {
      type: String,
      default: '',
    },
    backgroundColor: {
      type: String,
      default: '#FFF0E9',
    },
    accentColor: {
      type: String,
      default: '#E85D32',
    },
    route: {
      type: String,
      enum: ['Tiffin', 'Food', 'Chakna'],
      required: true,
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
  {timestamps: true},
);

export default mongoose.model('Service', serviceSchema);
