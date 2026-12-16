import express from 'express';

import {
  protect,
} from '../middleware/authMiddleware.js';

import {
  getAvailableCoupons,
  applyCoupon,
} from '../controllers/couponController.js';

const router = express.Router();

router.use(protect);

router.get('/available', getAvailableCoupons);

router.post('/validate', applyCoupon);

export default router;