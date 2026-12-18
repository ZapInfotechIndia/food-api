import express from 'express';
import {
  adminAuth,
} from '../middleware/adminAuth.js';

import {
  getAdminAddons,
  getAddonById,
  createAddon,
  updateAddon,
  updateAddonAvailability,
  deleteAddon,
} from '../controllers/addonController.js';

const router = express.Router();

router.use(adminAuth);

router.get('/', getAdminAddons);

router.get('/:id', getAddonById);

router.post('/', createAddon);

router.put('/:id', updateAddon);

router.patch(
  '/:id/availability',
  updateAddonAvailability,
);

router.delete('/:id', deleteAddon);

export default router;