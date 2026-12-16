import Category from '../models/Category.js';
import Menu from '../models/Menu.js';
import mongoose from 'mongoose';

const SERVICE_TYPES = ['main-course', 'chakna'];

const createSlug = value =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const handleError = (res, error) => {
  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'Category already exists for this service',
    });
  }

  if (
    error.name === 'ValidationError' ||
    error.name === 'CastError'
  ) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  console.error('Category controller error:', error);

  return res.status(500).json({
    success: false,
    message: 'Something went wrong',
  });
};

export const createCategory = async (req, res) => {
  try {
    const {
      name,
      description = '',
      image = '',
      serviceType,
      sortOrder = 0,
      isActive = true,
    } = req.body || {};

    if (
      typeof name !== 'string' ||
      !name.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Category name is required',
      });
    }

    if (!SERVICE_TYPES.includes(serviceType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid service type',
      });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'isActive must be true or false',
      });
    }

    if (
      typeof sortOrder !== 'number' ||
      !Number.isInteger(sortOrder) ||
      sortOrder < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'Sort order must be a non-negative integer',
      });
    }

    if (
      typeof description !== 'string' ||
      typeof image !== 'string'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid description or image',
      });
    }

    const slug = createSlug(name);

    if (!slug) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category name',
      });
    }

    const category = await Category.create({
      name: name.trim(),
      slug,
      description: description.trim(),
      image: image.trim(),
      serviceType,
      sortOrder,
      isActive,
    });

    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: category,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getCategories = async (req, res) => {
  try {
    const filter = {
      isActive: true,
    };

    if (req.query.serviceType !== undefined) {
      if (!SERVICE_TYPES.includes(req.query.serviceType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid service type',
        });
      }

      filter.serviceType = req.query.serviceType;
    }

    const categories = await Category.find(filter)
      .sort({
        sortOrder: 1,
        name: 1,
      })
      .lean();

    return res.json({
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAllCategories = async (req, res) => {
  try {
    const filter = {};

    if (req.query.serviceType !== undefined) {
      if (!SERVICE_TYPES.includes(req.query.serviceType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid service type',
        });
      }

      filter.serviceType = req.query.serviceType;
    }

    if (req.query.isActive !== undefined) {
      if (
        !['true', 'false'].includes(req.query.isActive)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Invalid active status',
        });
      }

      filter.isActive = req.query.isActive === 'true';
    }

    const categories = await Category.find(filter)
      .sort({
        serviceType: 1,
        sortOrder: 1,
        name: 1,
      })
      .lean();

    return res.json({
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateCategory = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID',
      });
    }

    const currentCategory = await Category.findById(id);

    if (!currentCategory) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    const allowedFields = [
      'name',
      'description',
      'image',
      'serviceType',
      'sortOrder',
      'isActive',
    ];

    const updates = {};

    allowedFields.forEach(field => {
      if (req.body?.[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields provided for update',
      });
    }

    if (updates.name !== undefined) {
      if (
        typeof updates.name !== 'string' ||
        !updates.name.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: 'Category name is required',
        });
      }

      updates.name = updates.name.trim();
      updates.slug = createSlug(updates.name);

      if (!updates.slug) {
        return res.status(400).json({
          success: false,
          message: 'Invalid category name',
        });
      }
    }

    if (updates.description !== undefined) {
      if (typeof updates.description !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Invalid description',
        });
      }

      updates.description = updates.description.trim();
    }

    if (updates.image !== undefined) {
      if (typeof updates.image !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'Invalid image',
        });
      }

      updates.image = updates.image.trim();
    }

    if (updates.sortOrder !== undefined) {
      if (
        typeof updates.sortOrder !== 'number' ||
        !Number.isInteger(updates.sortOrder) ||
        updates.sortOrder < 0
      ) {
        return res.status(400).json({
          success: false,
          message: 'Sort order must be a non-negative integer',
        });
      }
    }

    if (
      updates.isActive !== undefined &&
      typeof updates.isActive !== 'boolean'
    ) {
      return res.status(400).json({
        success: false,
        message: 'isActive must be true or false',
      });
    }

    if (updates.serviceType !== undefined) {
      if (!SERVICE_TYPES.includes(updates.serviceType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid service type',
        });
      }

      if (
        updates.serviceType !== currentCategory.serviceType
      ) {
        const menuCount = await Menu.countDocuments({
          category: id,
        });

        if (menuCount > 0) {
          return res.status(409).json({
            success: false,
            message:
              'Cannot change service type while menu items are linked',
            menuCount,
          });
        }
      }
    }

    const category = await Category.findByIdAndUpdate(
      id,
      {
        $set: updates,
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    return res.json({
      success: true,
      message: 'Category updated successfully',
      data: category,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteCategory = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID',
      });
    }

    const category = await Category.findById(id);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    const menuCount = await Menu.countDocuments({
      category: id,
    });

    if (menuCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete category. ${menuCount} menu items are linked to this category.`,
        menuCount,
      });
    }

    const deletedCategory = await Category.findByIdAndDelete(id);

    if (!deletedCategory) {
      return res.status(404).json({
        success: false,
        message: 'Category not found',
      });
    }

    return res.json({
      success: true,
      message: 'Category deleted successfully',
    });
  } catch (error) {
    return handleError(res, error);
  }
};