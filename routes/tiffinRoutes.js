
import express from 'express';

import {
  getPackages,
  createPackage,
  updatePackage,
  createSubscriptionOrder,
  verifySubscriptionPayment,
  getMySubscription,
  getSubscriptionCalendar,
  skipDinner,
  pauseSubscription,
  resumeSubscription,
  updateDeliveryStatus,
} from '../controllers/tiffinController.js';

import { protect, adminOnly } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/packages', getPackages);

router.post('/packages', protect, adminOnly, createPackage);
router.put('/packages/:id', protect, adminOnly, updatePackage);

router.post('/subscribe', protect, createSubscriptionOrder);
router.post('/renew', protect, createSubscriptionOrder);
router.post('/verify-payment', protect, verifySubscriptionPayment);

router.get('/my-subscription', protect, getMySubscription);
router.get('/calendar', protect, getSubscriptionCalendar);

router.post('/skip', protect, skipDinner);
router.post('/pause', protect, pauseSubscription);
router.post('/resume', protect, resumeSubscription);

router.patch(
  '/deliveries/:deliveryId/status',
  protect,
  adminOnly,
  updateDeliveryStatus,
);

export default router;
