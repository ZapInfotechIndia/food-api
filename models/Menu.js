
import mongoose from 'mongoose';

const menuSchema = new mongoose.Schema(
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
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: true,
    },
    serviceType: {
      type: String,
      enum: ['main-course', 'chakna', 'tiffin'],
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    image: {
      type: String,
      default: '',
    },
    isVeg: {
      type: Boolean,
      default: false,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    preparationTime: {
      type: Number,
      default: 25,
      min: 1,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {timestamps: true}
);

menuSchema.index(
  {serviceType: 1, slug: 1},
  {
    unique: true,
    partialFilterExpression: {
      slug: {$type: 'string'},
    },
  }
);

menuSchema.index({
  serviceType: 1,
  category: 1,
  isAvailable: 1,
  sortOrder: 1,
});

export default mongoose.model('Menu', menuSchema);
