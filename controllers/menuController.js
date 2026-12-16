
import Menu from '../models/Menu.js';
import Category from '../models/Category.js';

const createSlug = value =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const createMenuItem = async (req, res) => {
  try {
    const {
      name,
      description,
      category,
      serviceType,
      price,
      image,
      isVeg,
      isAvailable,
      isFeatured,
      preparationTime,
      sortOrder,
    } = req.body;

    if (!name || !category || !serviceType || price === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Name, category, service type and price are required',
      });
    }

    const categoryData = await Category.findById(category);

    if (!categoryData) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    if (categoryData.serviceType !== serviceType) {
      return res.status(400).json({
        success: false,
        message: 'Category does not belong to this service type',
      });
    }

    const slug = createSlug(name);

    const menuItem = await Menu.create({
      name,
      slug,
      description,
      category,
      serviceType,
      price,
      image,
      isVeg,
      isAvailable,
      isFeatured,
      preparationTime,
      sortOrder,
    });

    const populatedItem = await Menu.findById(menuItem._id).populate(
      'category',
      'name slug'
    );

    return res.status(201).json({
      success: true,
      message: 'Menu item created successfully',
      data: populatedItem,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Menu item with this name already exists in this service',
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getMenuItems = async (req, res) => {
  try {
    const categoryFilter = {
      isActive: true,
    };

    if (req.query.serviceType) {
      categoryFilter.serviceType = req.query.serviceType;
    }

    if (req.query.category) {
      categoryFilter._id = req.query.category;
    }

    const activeCategories = await Category.find(
      categoryFilter,
    ).distinct('_id');

    const filter = {
      isAvailable: true,
      category: {
        $in: activeCategories,
      },
    };

    if (req.query.serviceType) {
      filter.serviceType = req.query.serviceType;
    }

    if (req.query.isFeatured !== undefined) {
      filter.isFeatured =
        req.query.isFeatured === 'true';
    }

    const menuItems = await Menu.find(filter)
      .populate('category', 'name slug')
      .sort({
        sortOrder: 1,
        createdAt: -1,
      });

    return res.json({
      success: true,
      count: menuItems.length,
      data: menuItems,
    });
  } catch (error) {
    return res.status(
      error.name === 'CastError' ? 400 : 500,
    ).json({
      success: false,
      message: error.message,
    });
  }
};

export const getAllMenuItems = async (req, res) => {
  try {
    const filter = {};

    if (req.query.serviceType) {
      filter.serviceType = req.query.serviceType;
    }

    if (req.query.category) {
      filter.category = req.query.category;
    }

    if (req.query.isAvailable !== undefined) {
      filter.isAvailable = req.query.isAvailable === 'true';
    }

    const menuItems = await Menu.find(filter)
      .populate('category', 'name slug')
      .sort({serviceType: 1, sortOrder: 1, createdAt: -1});

    return res.json({
      success: true,
      count: menuItems.length,
      data: menuItems,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const getMenuItemById = async (req, res) => {
  try {
    const menuItem = await Menu.findById(req.params.id).populate(
      'category',
      'name slug'
    );

    if (!menuItem) {
      return res.status(404).json({
        success: false,
        message: 'Menu item not found',
      });
    }

    return res.json({
      success: true,
      data: menuItem,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateMenuItem = async (req, res) => {
  try {
    const updates = {...req.body};

    delete updates._id;
    delete updates.createdAt;
    delete updates.updatedAt;

    if (updates.name) {
      updates.slug = createSlug(updates.name);
    }

    const currentItem = await Menu.findById(req.params.id);

    if (!currentItem) {
      return res.status(404).json({
        success: false,
        message: 'Menu item not found',
      });
    }

    const nextCategory = updates.category || currentItem.category;
    const nextServiceType = updates.serviceType || currentItem.serviceType;

    const categoryData = await Category.findById(nextCategory);

    if (!categoryData) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    if (categoryData.serviceType !== nextServiceType) {
      return res.status(400).json({
        success: false,
        message: 'Category does not belong to this service type',
      });
    }

    const menuItem = await Menu.findByIdAndUpdate(
      req.params.id,
      updates,
      {new: true, runValidators: true}
    ).populate('category', 'name slug');

    return res.json({
      success: true,
      message: 'Menu item updated successfully',
      data: menuItem,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Menu item slug already exists in this service',
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateMenuAvailability = async (req, res) => {
  try {
    const {isAvailable} = req.body;

    if (typeof isAvailable !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'isAvailable must be true or false',
      });
    }

    const menuItem = await Menu.findByIdAndUpdate(
      req.params.id,
      {isAvailable},
      {new: true}
    );

    if (!menuItem) {
      return res.status(404).json({
        success: false,
        message: 'Menu item not found',
      });
    }

    return res.json({
      success: true,
      message: 'Availability updated successfully',
      data: menuItem,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteMenuItem = async (req, res) => {
  try {
    const menuItem = await Menu.findByIdAndDelete(req.params.id);

    if (!menuItem) {
      return res.status(404).json({
        success: false,
        message: 'Menu item not found',
      });
    }

    return res.json({
      success: true,
      message: 'Menu item deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
