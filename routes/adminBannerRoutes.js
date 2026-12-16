import express from 'express';

import {
  adminAuth,
} from '../middleware/adminAuth.js';

import {
  bannerUpload,
} from '../middleware/bannerUpload.js';

import {
  uploadBannerImage,
} from '../controllers/bannerUploadController.js';

import {
  createBanner,
  getAllBanners,
  getBannerById,
  updateBanner,
  updateBannerStatus,
  deleteBanner,
  getBannerStats,
} from '../controllers/adminBannerController.js';

const router = express.Router();

router.use(adminAuth);

router.get('/stats', getBannerStats);

router.post(
  '/upload',
  bannerUpload,
  uploadBannerImage,
);

router.get('/', getAllBanners);

router.post('/', createBanner);

router.get('/:id', getBannerById);

router.put('/:id', updateBanner);

router.patch('/:id/status', updateBannerStatus);

router.delete('/:id', deleteBanner);

export default router;