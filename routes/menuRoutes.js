import express from 'express';

import {
  getMenuItems,
  getMenuItemById,
  getAllMenuItems,
  createMenuItem,
  updateMenuItem,
  updateMenuAvailability,
  deleteMenuItem,
} from '../controllers/menuController.js';

import {adminAuth} from '../middleware/adminAuth.js';

const router = express.Router();

router.get('/', getMenuItems);

router.get('/admin/all', adminAuth, getAllMenuItems);

router.get('/:id', getMenuItemById);

router.post('/', adminAuth, createMenuItem);

router.put('/:id', adminAuth, updateMenuItem);

router.patch('/:id/availability', adminAuth, updateMenuAvailability);

router.delete('/:id', adminAuth, deleteMenuItem);

export default router;