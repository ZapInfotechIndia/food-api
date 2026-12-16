
import express from 'express';

import {
  getProfile,
  updateProfile,
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  getFavourites,
  addFavourite,
  removeFavourite,
  updatePreferences,
} from '../controllers/profileController.js';

import {protect} from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/', getProfile);
router.put('/', updateProfile);

router.get('/addresses', getAddresses);
router.post('/addresses', addAddress);
router.put('/addresses/:id', updateAddress);
router.delete('/addresses/:id', deleteAddress);
router.patch('/addresses/:id/default', setDefaultAddress);

router.get('/favourites', getFavourites);
router.post('/favourites/:menuId', addFavourite);
router.delete('/favourites/:menuId', removeFavourite);

router.put('/preferences', updatePreferences);

export default router;
