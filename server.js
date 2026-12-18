
import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'node:path';
import connectDB from './config/database.js';
import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import serviceRoutes from './routes/serviceRoutes.js';
import tiffinRoutes from './routes/tiffinRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import menuRoutes from './routes/menuRoutes.js';
import { initializeSocket } from './sockets/socket.js';
import profileRoutes from './routes/profileRoutes.js';

import adminAuthRoutes from './routes/adminAuthRoutes.js';
import adminOrderRoutes from './routes/adminOrderRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import adminTiffinRoutes from './routes/adminTiffinRoutes.js';
import adminCustomerRoutes from './routes/adminCustomerRoutes.js';
import adminCouponRoutes from './routes/adminCouponRoutes.js';
import couponRoutes from './routes/couponRoutes.js';
import bannerRoutes from './routes/bannerRoutes.js';
import adminBannerRoutes from './routes/adminBannerRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminNotificationRoutes from './routes/adminNotificationRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import adminRefundRoutes from './routes/adminRefundRoutes.js';
import refundRoutes from './routes/refundRoutes.js';
import addonRoutes from './routes/addonRoutes.js';
import adminAddonRoutes from './routes/adminAddonRoutes.js';

import {
    startRefundReconciliationJob,
} from './jobs/refundReconciliationJob.js';

import {
    startTiffinExpiryJob,
} from './jobs/tiffinExpiryJob.js';
import mongoose from 'mongoose';

const app = express();
const httpServer = http.createServer(app);
app.use('/api/webhooks', webhookRoutes);
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.use(
  '/uploads',
  express.static(path.join(process.cwd(), 'uploads')),
);

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Food API is running',
    environment: process.env.NODE_ENV,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/tiffin', tiffinRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/admin/auth', adminAuthRoutes);
app.use('/api/admin/orders', adminOrderRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/admin/tiffin', adminTiffinRoutes);
app.use('/api/admin/customers', adminCustomerRoutes);
app.use('/api/admin/coupons', adminCouponRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/admin/banners', adminBannerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin/notifications', adminNotificationRoutes);
app.use('/api/admin/refunds', adminRefundRoutes);
app.use('/api/refunds', refundRoutes);
app.use('/api/addons', addonRoutes);
app.use('/api/admin/addons', adminAddonRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found',
  });
});

app.use((error, req, res, next) => {
  console.error(error);

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
});

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is missing');
    }

    await connectDB();

    initializeSocket(httpServer);
    startTiffinExpiryJob();
    startRefundReconciliationJob();

    const PORT = process.env.PORT || 5000;

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Food API running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Server startup failed:', error);
    process.exit(1);
  }
};

startServer();
