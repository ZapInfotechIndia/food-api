import express from 'express';

import {
  createOrder,
  getMyOrders,
  getOrderById,
} from '../controllers/orderController.js';

import {
  createOrderPayment,
  verifyOrderPayment,
  getOrderPaymentStatus,
  recoverOrderPayment,
  switchToCOD,
} from '../controllers/orderPaymentController.js';

import {protect} from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.post('/', createOrder);

router.post('/create-payment', createOrderPayment);

router.post('/verify-payment', verifyOrderPayment);

router.post('/switch-to-cod', switchToCOD);

router.get('/payment-status/:id', getOrderPaymentStatus);

router.post('/recover-payment', recoverOrderPayment);

router.post('/recover-payment/:id', recoverOrderPayment);

router.get('/my-orders', getMyOrders);

router.get('/:id', getOrderById);

export default router;