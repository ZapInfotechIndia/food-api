import express from 'express';

import {adminAuth} from '../middleware/adminAuth.js';

import {
  getCustomerStats,
  getCustomers,
  getCustomerById,
  updateCustomerStatus,
} from '../controllers/adminCustomerController.js';

const router = express.Router();

router.use(adminAuth);

router.get('/stats', getCustomerStats);

router.get('/', getCustomers);

router.get('/:id', getCustomerById);

router.patch('/:id/status', updateCustomerStatus);

export default router;