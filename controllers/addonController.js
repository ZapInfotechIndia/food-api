import Addon from '../models/Addon.js';
import Category from '../models/Category.js';
import Menu from '../models/Menu.js';

import {
  isValidId,
  getAvailableAddonsForMenu,
} from '../services/addonService.js';

const SERVICE_TYPES = ['main-course', 'chakna'];

const badRequest = message => {
  throw Object.assign(
    new Error(message),
    {statusCode: 400},
  );
};

const handleError = (res, error) => {
  console.error('Addon Error:', error.message);

  const status =
    error.statusCode ||
    (error.name === 'ValidationError' ? 400 : 500);

  return res.status(status).json({
    success: false,
    message:
      status === 500
        ? 'Something went wrong'
        : error.message,
  });
};

const validateIds = (values, label) => {
  if (
    !Array.isArray(values) ||
    values.length > 200 ||
    values.some(value => !isValidId(value))
  ) {
    badRequest(`Invalid ${label}`);
  }

  return [
    ...new Set(values.map(value => value.toLowerCase())),
  ];
};

const validateAddonData = async body => {
  const {
    name,
    description = '',
    price,
    serviceTypes = [],
    categories = [],
    menuItems = [],
    image = '',
    unit = 'piece',
    maxQuantity = 20,
    isAvailable = true,
    sortOrder = 0,
  } = body;

  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 100
  ) {
    badRequest('Valid addon name is required');
  }

  if (
    typeof description !== 'string' ||
    description.length > 500
  ) {
    badRequest('Invalid description');
  }

  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    price > 100000
  ) {
    badRequest('Invalid addon price');
  }

  if (
    !Array.isArray(serviceTypes) ||
    !serviceTypes.length ||
    serviceTypes.some(
      type => !SERVICE_TYPES.includes(type),
    )
  ) {
    badRequest('Select valid service types');
  }

  if (
    !Number.isInteger(maxQuantity) ||
    maxQuantity < 1 ||
    maxQuantity > 100
  ) {
    badRequest('Maximum quantity must be between 1 and 100');
  }

  if (
    typeof unit !== 'string' ||
    !unit.trim() ||
    unit.length > 30
  ) {
    badRequest('Invalid addon unit');
  }

  if (
    typeof image !== 'string' ||
    image.length > 2000
  ) {
    badRequest('Invalid image');
  }

  if (typeof isAvailable !== 'boolean') {
    badRequest('Invalid availability status');
  }

  if (
    !Number.isInteger(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > 100000
  ) {
    badRequest('Invalid sort order');
  }

  const categoryIds = validateIds(
    categories,
    'categories',
  );

  const menuItemIds = validateIds(
    menuItems,
    'menu items',
  );

  if (categoryIds.length && menuItemIds.length) {
    badRequest(
      'Select either categories or specific menu items',
    );
  }

  if (categoryIds.length) {
    const count = await Category.countDocuments({
      _id: {$in: categoryIds},
      serviceType: {$in: serviceTypes},
    });

    if (count !== categoryIds.length) {
      badRequest('One or more categories are invalid');
    }
  }

  if (menuItemIds.length) {
    const count = await Menu.countDocuments({
      _id: {$in: menuItemIds},
      serviceType: {$in: serviceTypes},
    });

    if (count !== menuItemIds.length) {
      badRequest('One or more menu items are invalid');
    }
  }

  return {
    name: name.trim(),
    description: description.trim(),
    price: Math.round(price * 100) / 100,
    serviceTypes: [...new Set(serviceTypes)],
    categories: categoryIds,
    menuItems: menuItemIds,
    image: image.trim(),
    unit: unit.trim(),
    maxQuantity,
    isAvailable,
    sortOrder,
  };
};

export const getAvailableAddons = async (req, res) => {
  try {
    const {menuItemId, serviceType} = req.query;

    if (menuItemId !== undefined) {
      const addons =
        await getAvailableAddonsForMenu(menuItemId);

      return res.json({
        success: true,
        count: addons.length,
        data: addons,
      });
    }

    const filter = {
      isAvailable: true,
    };

    if (serviceType !== undefined) {
      if (!SERVICE_TYPES.includes(serviceType)) {
        badRequest('Invalid service type');
      }

      filter.serviceTypes = serviceType;
    }

    const addons = await Addon.find(filter)
      .sort({sortOrder: 1, name: 1})
      .lean();

    return res.json({
      success: true,
      count: addons.length,
      data: addons,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAdminAddons = async (req, res) => {
  try {
    const {
      serviceType,
      isAvailable,
      search,
    } = req.query;

    const filter = {};

    if (serviceType !== undefined) {
      if (!SERVICE_TYPES.includes(serviceType)) {
        badRequest('Invalid service type');
      }

      filter.serviceTypes = serviceType;
    }

    if (isAvailable !== undefined) {
      if (!['true', 'false'].includes(isAvailable)) {
        badRequest('Invalid availability filter');
      }

      filter.isAvailable = isAvailable === 'true';
    }

    if (search !== undefined) {
      if (
        typeof search !== 'string' ||
        search.length > 100
      ) {
        badRequest('Invalid search');
      }

      const escapedSearch = search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      if (escapedSearch) {
        filter.name = {
          $regex: escapedSearch,
          $options: 'i',
        };
      }
    }

    const addons = await Addon.find(filter)
      .populate('categories', 'name slug serviceType')
      .populate('menuItems', 'name price serviceType')
      .sort({sortOrder: 1, createdAt: -1})
      .lean();

    return res.json({
      success: true,
      count: addons.length,
      data: addons,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAddonById = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      badRequest('Invalid addon ID');
    }

    const addon = await Addon.findById(req.params.id)
      .populate('categories', 'name slug serviceType')
      .populate('menuItems', 'name price serviceType')
      .lean();

    if (!addon) {
      return res.status(404).json({
        success: false,
        message: 'Addon not found',
      });
    }

    return res.json({
      success: true,
      data: addon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const createAddon = async (req, res) => {
  try {
    const data = await validateAddonData(req.body);

    const addon = await Addon.create(data);

    return res.status(201).json({
      success: true,
      message: 'Addon created successfully',
      data: addon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateAddon = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      badRequest('Invalid addon ID');
    }

    const existing = await Addon.findById(
      req.params.id,
    ).lean();

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Addon not found',
      });
    }

    const data = await validateAddonData({
      ...existing,
      categories: existing.categories.map(String),
      menuItems: existing.menuItems.map(String),
      ...req.body,
    });

    const addon = await Addon.findByIdAndUpdate(
      req.params.id,
      {$set: data},
      {
        new: true,
        runValidators: true,
      },
    );

    if (!addon) {
      return res.status(404).json({
        success: false,
        message: 'Addon not found',
      });
    }

    return res.json({
      success: true,
      message: 'Addon updated successfully',
      data: addon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateAddonAvailability = async (
  req,
  res,
) => {
  try {
    if (!isValidId(req.params.id)) {
      badRequest('Invalid addon ID');
    }

    const {isAvailable} = req.body;

    if (typeof isAvailable !== 'boolean') {
      badRequest('Availability must be true or false');
    }

    const addon = await Addon.findByIdAndUpdate(
      req.params.id,
      {$set: {isAvailable}},
      {new: true, runValidators: true},
    );

    if (!addon) {
      return res.status(404).json({
        success: false,
        message: 'Addon not found',
      });
    }

    return res.json({
      success: true,
      message: isAvailable
        ? 'Addon enabled successfully'
        : 'Addon disabled successfully',
      data: addon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteAddon = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      badRequest('Invalid addon ID');
    }

    const addon = await Addon.findByIdAndUpdate(
      req.params.id,
      {$set: {isAvailable: false}},
      {new: true},
    );

    if (!addon) {
      return res.status(404).json({
        success: false,
        message: 'Addon not found',
      });
    }

    return res.json({
      success: true,
      message: 'Addon deactivated successfully',
      data: addon,
    });
  } catch (error) {
    return handleError(res, error);
  }
};