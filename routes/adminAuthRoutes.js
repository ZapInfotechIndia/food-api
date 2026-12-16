import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  login,
  getMe,
  changePassword,
  logout,
} from '../controllers/adminAuthController.js';

import {adminAuth} from '../middleware/adminAuth.js';

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again later.',
  },
});

router.post('/login', loginLimiter, login);

router.get('/me', adminAuth, getMe);

router.put(
  '/change-password',
  adminAuth,
  loginLimiter,
  changePassword,
);

router.post('/logout', adminAuth, logout);

export default router;