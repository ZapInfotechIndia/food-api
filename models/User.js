
import mongoose from 'mongoose';

const addressSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      enum: ['Home', 'Work', 'Other'],
      default: 'Home',
    },
    fullName: {
      type: String,
      default: '',
      trim: true,
    },
    mobile: {
      type: String,
      default: '',
      trim: true,
    },
    addressLine: {
      type: String,
      required: true,
      trim: true,
    },
    landmark: {
      type: String,
      default: '',
      trim: true,
    },
    city: {
      type: String,
      default: 'Delhi',
      trim: true,
    },
    state: {
      type: String,
      default: 'Delhi',
      trim: true,
    },
    pincode: {
      type: String,
      default: '',
      trim: true,
    },
    latitude: {
      type: Number,
      default: null,
    },
    longitude: {
      type: Number,
      default: null,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

const preferencesSchema = new mongoose.Schema(
  {
    orderUpdates: { type: Boolean, default: true },
    promotionalNotifications: { type: Boolean, default: true },
    tiffinReminders: { type: Boolean, default: true },
    promotionalNotifications: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    mobile: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      default: '',
      trim: true,
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      default: undefined,
      select: false,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    firebaseUid: {
      type: String,
      default: null,
    },
    isTestUser: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    role: {
      type: String,
      enum: ['customer', 'admin'],
      default: 'customer',
    },
    addresses: {
      type: [addressSchema],
      default: [],
    },
    favourites: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Menu',
    }],
    preferences: {
      type: preferencesSchema,
      default: () => ({}),
    },
    orderRevision: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  { timestamps: true },
);

userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: 'admin',
      email: { $type: 'string', $gt: '' },
    },
  },
);
export default mongoose.model('User', userSchema);
