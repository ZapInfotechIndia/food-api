import express from 'express';

import {adminAuth} from '../middleware/adminAuth.js';
import {menuUpload} from '../middleware/menuUpload.js';
import {uploadMenuImage} from '../controllers/uploadController.js';
import {
  uploadAddonImage,
} from '../controllers/addonUploadController.js';

import {
  addonUpload,
} from '../middleware/addonUpload.js';

const router = express.Router();

router.post(
  '/menu',
  adminAuth,
  (req, res, next) => {
    menuUpload.single('image')(req, res, error => {
      if (error) {
        return res.status(400).json({
          success: false,
          message:
            error.code === 'LIMIT_FILE_SIZE'
              ? 'Image size must be less than 5 MB'
              : error.message,
        });
      }

      next();
    });
  },
  uploadMenuImage,
);

router.post(
  '/addon',
  adminAuth,
  addonUpload,
  uploadAddonImage,
);

export default router;