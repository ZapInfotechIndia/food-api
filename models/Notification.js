import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

    type: {
      type: String,
      enum: [
        'order',
        'tiffin',
        'promotion',
        'system',
      ],
      default: 'system',
      index: true,
    },

    image: {
      type: String,
      default: '',
    },

    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    eventKey: {
      type: String,
      default: undefined,
    },

    isRead: {
      type: Boolean,
      default: false,
    },

    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

notificationSchema.index({
  user: 1,
  createdAt: -1,
});

notificationSchema.index({
  user: 1,
  isRead: 1,
});

notificationSchema.index(
  {
    eventKey: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      eventKey: {
        $type: 'string',
      },
    },
  },
);

export default mongoose.model(
  'Notification',
  notificationSchema,
);