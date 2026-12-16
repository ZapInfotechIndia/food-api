import express from 'express';

import {
  getCategories,
  getAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../controllers/categoryController.js';

import {adminAuth} from '../middleware/adminAuth.js';

const router = express.Router();

router.get('/', getCategories);

router.get('/admin/all', adminAuth, getAllCategories);

router.post('/', adminAuth, createCategory);

router.put('/:id', adminAuth, updateCategory);

router.delete('/:id', adminAuth, deleteCategory);

export default router;