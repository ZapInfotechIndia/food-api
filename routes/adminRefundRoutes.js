import express from 'express';

import {
    getRefundStats,
    getRefunds,
    getRefundById,
    initiateRefund,
    checkRefundStatus,
} from '../controllers/adminRefundController.js';

import {
    adminAuth,
} from '../middleware/adminAuth.js';

const router = express.Router();

router.use(adminAuth);

router.get('/stats', getRefundStats);

router.get('/', getRefunds);

router.get('/:id', getRefundById);

router.post('/:id/process', initiateRefund);

router.post('/:id/sync', checkRefundStatus);

export default router;