import express from 'express';

import {
  getAdminOrders,
  getAdminOrderStats,
  getAdminOrderById,
  updateAdminOrderStatus,
  cancelAdminOrder,
} from '../controllers/adminOrderController.js';

import {adminAuth} from '../middleware/adminAuth.js';

const router = express.Router();

router.use(adminAuth);

router.get('/', getAdminOrders);

router.get('/stats', getAdminOrderStats);

router.get('/:id', getAdminOrderById);

router.patch('/:id/status', updateAdminOrderStatus);

router.patch('/:id/cancel', cancelAdminOrder);

export default router;