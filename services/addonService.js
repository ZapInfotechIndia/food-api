import mongoose from 'mongoose';
import Addon from '../models/Addon.js';
import Menu from '../models/Menu.js';
import Category from '../models/Category.js';

export const isValidId = value =>
  typeof value === 'string' &&
  /^[a-f\d]{24}$/i.test(value);

export const isAddonApplicable = (addon, menuItem) => {
  const serviceTypes = addon.serviceTypes || [];
  const categories = addon.categories || [];
  const menuItems = addon.menuItems || [];

  if (
    serviceTypes.length &&
    !serviceTypes.includes(menuItem.serviceType)
  ) {
    return false;
  }

  if (menuItems.length) {
    return menuItems.some(
      id => String(id) === String(menuItem._id),
    );
  }

  if (categories.length) {
    return categories.some(
      id => String(id) === String(menuItem.category),
    );
  }

  return true;
};

export const getAvailableAddonsForMenu = async menuItemId => {
  if (!isValidId(menuItemId)) {
    throw Object.assign(
      new Error('Invalid menu item ID'),
      {statusCode: 400},
    );
  }

  const menuItem = await Menu.findOne({
    _id: menuItemId,
    isAvailable: true,
  }).lean();

  if (!menuItem) {
    throw Object.assign(
      new Error('Menu item not available'),
      {statusCode: 404},
    );
  }

  const category = await Category.exists({
    _id: menuItem.category,
    serviceType: menuItem.serviceType,
    isActive: true,
  });

  if (!category) {
    throw Object.assign(
      new Error('Category not available'),
      {statusCode: 404},
    );
  }

  const addons = await Addon.find({
    isAvailable: true,
    serviceTypes: menuItem.serviceType,
  })
    .sort({sortOrder: 1, name: 1})
    .lean();

  return addons.filter(addon =>
    isAddonApplicable(addon, menuItem),
  );
};

export const validateOrderAddons = async (
  addons,
  menuItem,
  session = null,
) => {
  if (addons == null) {
    return {
      addons: [],
      addonTotal: 0,
    };
  }

  if (!Array.isArray(addons) || addons.length > 30) {
    throw Object.assign(
      new Error('Invalid addons'),
      {statusCode: 400},
    );
  }

  if (!addons.length) {
    return {
      addons: [],
      addonTotal: 0,
    };
  }

  const quantities = new Map();

  for (const item of addons) {
    const addonId = item?.addonId;
    const quantity = item?.quantity;

    if (
      !isValidId(addonId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 100
    ) {
      throw Object.assign(
        new Error('Invalid addon or quantity'),
        {statusCode: 400},
      );
    }

    const key = addonId.toLowerCase();

    quantities.set(
      key,
      (quantities.get(key) || 0) + quantity,
    );
  }

  const query = Addon.find({
    _id: {
      $in: [...quantities.keys()].map(
        id => new mongoose.Types.ObjectId(id),
      ),
    },
    isAvailable: true,
    serviceTypes: menuItem.serviceType,
  });

  if (session) {
    query.session(session);
  }

  const availableAddons = await query.lean();

  if (availableAddons.length !== quantities.size) {
    throw Object.assign(
      new Error('One or more addons are unavailable'),
      {statusCode: 400},
    );
  }

  const safeAddons = [];
  let addonTotalPaise = 0;

  for (const addon of availableAddons) {
    const quantity = quantities.get(String(addon._id));

    if (!isAddonApplicable(addon, menuItem)) {
      throw Object.assign(
        new Error(`${addon.name} is not applicable`),
        {statusCode: 400},
      );
    }

    if (quantity > addon.maxQuantity) {
      throw Object.assign(
        new Error(
          `Maximum ${addon.maxQuantity} ${addon.name} allowed`,
        ),
        {statusCode: 400},
      );
    }

    const price = Number(addon.price);

    if (!Number.isFinite(price) || price < 0) {
      throw Object.assign(
        new Error('Invalid addon price'),
        {statusCode: 400},
      );
    }

    const pricePaise = Math.round(price * 100);
    const totalPaise = pricePaise * quantity;

    safeAddons.push({
      addonId: addon._id,
      name: addon.name,
      price: pricePaise / 100,
      quantity,
      unit: addon.unit,
      total: totalPaise / 100,
    });

    addonTotalPaise += totalPaise;
  }

  return {
    addons: safeAddons,
    addonTotal: addonTotalPaise / 100,
  };
};

export const uploadAddonImage = async (
  asset,
  onProgress,
) => {
  const formData = new FormData();

  formData.append('image', {
    uri: asset.uri,
    type: asset.type || 'image/jpeg',
    name: asset.fileName || `addon-${Date.now()}.jpg`,
  });

  const response = await api.post(
    '/upload/addon',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },

      timeout: 120000,

      onUploadProgress: event => {
        if (event.total > 0) {
          const progress = Math.round(
            (event.loaded * 100) / event.total,
          );

          onProgress?.(
            Math.min(progress, 100),
          );
        }
      },
    },
  );

  return response.data;
};