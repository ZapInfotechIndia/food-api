import express from 'express';

import {adminAuth} from '../middleware/adminAuth.js';

import {
  createCoupon,
  getCoupons,
  getCouponById,
  updateCoupon,
  updateCouponStatus,
  getCouponStats,
} from '../controllers/adminCouponController.js';

const router = express.Router();

router.use(adminAuth);

router.get('/stats', getCouponStats);

router.get('/', getCoupons);

router.post('/', createCoupon);

router.get('/:id', getCouponById);

router.put('/:id', updateCoupon);

router.patch('/:id/status', updateCouponStatus);

export default router;