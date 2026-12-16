import express from 'express';

import {
    protect,
} from '../middleware/authMiddleware.js';

import {
    getMyRefundStats,
    getMyRefunds,
    getMyRefundById,
    getMyOrderRefund,
} from '../controllers/refundController.js';

const router = express.Router();

router.use(protect);

router.get('/stats', getMyRefundStats);

router.get('/my-refunds', getMyRefunds);

router.get('/order/:orderId', getMyOrderRefund);

router.get('/:id', getMyRefundById);

export default router;