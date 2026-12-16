import Banner from '../models/Banner.js';

export const getActiveBanners = async (req, res) => {
  try {
    const now = new Date();

    const banners = await Banner.find({
      isActive: true,
      startDate: {$lte: now},
      $or: [
        {expiryDate: null},
        {expiryDate: {$gt: now}},
      ],
    })
      .select(
        'title subtitle image actionType productId sortOrder',
      )
      .sort({
        sortOrder: 1,
        createdAt: -1,
      })
      .limit(20)
      .lean();

    return res.status(200).json({
      success: true,
      count: banners.length,
      data: banners,
    });
  } catch (error) {
    console.error('Get active banners:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch banners',
    });
  }
};