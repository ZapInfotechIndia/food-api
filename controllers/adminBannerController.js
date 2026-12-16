import mongoose from 'mongoose';
import Banner from '../models/Banner.js';
import Menu from '../models/Menu.js';

const ALLOWED_FIELDS = [
  'title',
  'subtitle',
  'image',
  'actionType',
  'productId',
  'isActive',
  'sortOrder',
  'startDate',
  'expiryDate',
];

const getPayload = body => {
  const payload = {};

  ALLOWED_FIELDS.forEach(field => {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      payload[field] = body[field];
    }
  });

  return payload;
};

const handleError = (res, error) => {
  if (
    error.name === 'ValidationError' ||
    error.name === 'CastError'
  ) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  console.error('Banner error:', error);

  return res.status(500).json({
    success: false,
    message: 'Something went wrong',
  });
};

const validateProduct = async banner => {
  if (banner.actionType !== 'product') {
    banner.productId = null;
    return true;
  }

  if (!mongoose.isValidObjectId(banner.productId)) {
    return false;
  }

  const product = await Menu.exists({
    _id: banner.productId,
  });

  return Boolean(product);
};

export const createBanner = async (req, res) => {
  try {
    const payload = getPayload(req.body);

    const banner = new Banner({
      ...payload,
      createdBy: req.admin._id,
    });

    if (!(await validateProduct(banner))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product selected',
      });
    }

    await banner.save();

    return res.status(201).json({
      success: true,
      message: 'Banner created successfully',
      data: banner,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getAllBanners = async (req, res) => {
  try {
    const {status = 'all'} = req.query;

    const now = new Date();

    const filter = {};

    if (status === 'active') {
      filter.isActive = true;
      filter.startDate = {$lte: now};

      filter.$or = [
        {expiryDate: null},
        {expiryDate: {$gt: now}},
      ];
    } else if (status === 'inactive') {
      filter.isActive = false;
    } else if (status === 'expired') {
      filter.expiryDate = {$lte: now};
    } else if (status === 'upcoming') {
      filter.startDate = {$gt: now};
    } else if (status !== 'all') {
      return res.status(400).json({
        success: false,
        message: 'Invalid banner status',
      });
    }

    const banners = await Banner.find(filter)
      .populate('productId', 'name price image')
      .sort({
        sortOrder: 1,
        createdAt: -1,
      })
      .lean();

    return res.status(200).json({
      success: true,
      count: banners.length,
      data: banners,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getBannerById = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid banner ID',
      });
    }

    const banner = await Banner.findById(id)
      .populate('productId', 'name price image')
      .lean();

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    return res.status(200).json({
      success: true,
      data: banner,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateBanner = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid banner ID',
      });
    }

    const banner = await Banner.findById(id);

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    banner.set(getPayload(req.body));

    if (!(await validateProduct(banner))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product selected',
      });
    }

    await banner.save();

    return res.status(200).json({
      success: true,
      message: 'Banner updated successfully',
      data: banner,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateBannerStatus = async (req, res) => {
  try {
    const {id} = req.params;
    const {isActive} = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid banner ID',
      });
    }

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        message: 'isActive must be boolean',
      });
    }

    const banner = await Banner.findByIdAndUpdate(
      id,
      {$set: {isActive}},
      {
        new: true,
        runValidators: true,
      },
    );

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: isActive
        ? 'Banner activated successfully'
        : 'Banner deactivated successfully',
      data: banner,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteBanner = async (req, res) => {
  try {
    const {id} = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid banner ID',
      });
    }

    const banner = await Banner.findByIdAndDelete(id);

    if (!banner) {
      return res.status(404).json({
        success: false,
        message: 'Banner not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Banner deleted successfully',
    });
  } catch (error) {
    return handleError(res, error);
  }
};

export const getBannerStats = async (req, res) => {
  try {
    const now = new Date();

    const [
      totalBanners,
      activeBanners,
      inactiveBanners,
      expiredBanners,
      upcomingBanners,
    ] = await Promise.all([
      Banner.countDocuments(),

      Banner.countDocuments({
        isActive: true,
        startDate: {$lte: now},
        $or: [
          {expiryDate: null},
          {expiryDate: {$gt: now}},
        ],
      }),

      Banner.countDocuments({
        isActive: false,
      }),

      Banner.countDocuments({
        expiryDate: {$lte: now},
      }),

      Banner.countDocuments({
        startDate: {$gt: now},
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        totalBanners,
        activeBanners,
        inactiveBanners,
        expiredBanners,
        upcomingBanners,
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
};