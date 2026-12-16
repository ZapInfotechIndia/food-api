import express from 'express';

import {adminAuth} from '../middleware/adminAuth.js';

import {
  getAdminTiffinStats,
  getAdminPackages,
  getAdminPackageById,
  getAdminSubscriptions,
  getAdminSubscriptionById,
  getAdminDeliveries,
} from '../controllers/adminTiffinController.js';

import {
  createPackage,
  updatePackage,
  updateDeliveryStatus,
} from '../controllers/tiffinController.js';

const router = express.Router();

router.use(adminAuth);

router.get('/stats', getAdminTiffinStats);

router.get('/packages', getAdminPackages);

router.get('/packages/:id', getAdminPackageById);

router.post('/packages', createPackage);

router.put('/packages/:id', updatePackage);

router.get('/subscriptions', getAdminSubscriptions);

router.get(
  '/subscriptions/:id',
  getAdminSubscriptionById,
);

router.get('/deliveries', getAdminDeliveries);

router.patch(
  '/deliveries/:deliveryId/status',
  updateDeliveryStatus,
);

export default router;