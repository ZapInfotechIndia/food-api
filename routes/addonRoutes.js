import express from 'express';

import {
  getAvailableAddons,
} from '../controllers/addonController.js';

const router = express.Router();

router.get('/', getAvailableAddons);

export default router;