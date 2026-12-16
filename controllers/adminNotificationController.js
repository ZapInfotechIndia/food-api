import mongoose from 'mongoose';

import User from '../models/User.js';
import Menu from '../models/Menu.js';
import DeviceToken from '../models/DeviceToken.js';
import NotificationCampaign from '../models/NotificationCampaign.js';

import {
    sendNotificationToUsers,
} from '../services/notificationService.js';

const MAX_SELECTED_CUSTOMERS = 500;
const MAX_CAMPAIGN_CUSTOMERS = 500;

const VALID_TYPES = [
    'promotion',
    'system',
];

const VALID_AUDIENCES = [
    'all',
    'single',
    'selected',
];

const VALID_ACTIONS = [
    'none',
    'food',
    'chakna',
    'tiffin',
    'product',
];

const getCustomerFilter = type => {
    const filter = {
        role: 'customer',
        isActive: true,
    };

    if (type === 'promotion') {
        filter['preferences.promotionalNotifications'] = {
            $ne: false,
        };
    }

    return filter;
};

const handleError = (res, error) => {
    console.error(
        'Admin Notification Error:',
        error.message,
    );

    return res.status(500).json({
        success: false,
        message: 'Something went wrong',
    });
};

const getPagination = query => {
    const page = Math.max(
        1,
        Math.min(
            10000,
            parseInt(query.page, 10) || 1,
        ),
    );

    const limit = Math.max(
        1,
        Math.min(
            100,
            parseInt(query.limit, 10) || 20,
        ),
    );

    return {
        page,
        limit,
        skip: (page - 1) * limit,
    };
};

const escapeRegex = value => {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&',
    );
};

export const getNotificationStats = async (req, res) => {
    try {
        const [
            totalCampaigns,
            completedCampaigns,
            partialCampaigns,
            failedCampaigns,
            processingCampaigns,
            totalCustomers,
            eligibleCustomers,
            deliveryStats,
            activeDeviceUsers,
        ] = await Promise.all([
            NotificationCampaign.countDocuments(),

            NotificationCampaign.countDocuments({
                status: 'completed',
            }),

            NotificationCampaign.countDocuments({
                status: 'partial',
            }),

            NotificationCampaign.countDocuments({
                status: 'failed',
            }),

            NotificationCampaign.countDocuments({
                status: 'processing',
            }),

            User.countDocuments({
                role: 'customer',
                isActive: true,
            }),

            User.countDocuments(
                getCustomerFilter('promotion'),
            ),

            NotificationCampaign.aggregate([
                {
                    $group: {
                        _id: null,

                        totalNotifications: {
                            $sum: '$stats.savedNotifications',
                        },

                        totalSuccessfulPush: {
                            $sum: '$stats.successCount',
                        },

                        totalFailedPush: {
                            $sum: '$stats.failureCount',
                        },
                    },
                },
            ]),

            DeviceToken.aggregate([
                {
                    $match: {
                        appType: 'customer',
                        isActive: true,
                    },
                },
                {
                    $group: {
                        _id: '$user',
                    },
                },
                {
                    $lookup: {
                        from: User.collection.name,
                        localField: '_id',
                        foreignField: '_id',
                        as: 'customer',
                    },
                },
                {
                    $unwind: '$customer',
                },
                {
                    $match: {
                        'customer.role': 'customer',
                        'customer.isActive': true,
                    },
                },
                {
                    $count: 'total',
                },
            ]),
        ]);

        const stats = deliveryStats[0] || {};

        return res.status(200).json({
            success: true,

            data: {
                totalCampaigns,
                completedCampaigns,
                partialCampaigns,
                failedCampaigns,
                processingCampaigns,
                totalCustomers,
                eligibleCustomers,

                customersWithPush:
                    activeDeviceUsers[0]?.total || 0,

                totalNotifications:
                    stats.totalNotifications || 0,

                totalSuccessfulPush:
                    stats.totalSuccessfulPush || 0,

                totalFailedPush:
                    stats.totalFailedPush || 0,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const getNotificationCustomers = async (req, res) => {
    try {
        const {page, limit, skip} =
            getPagination(req.query);

        const {
            search = '',
            type = 'promotion',
        } = req.query;

        if (!VALID_TYPES.includes(type)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification type',
            });
        }

        const filter = getCustomerFilter(type);

        const query = String(search)
            .trim()
            .slice(0, 100);

        if (query) {
            const regex = new RegExp(
                escapeRegex(query),
                'i',
            );

            filter.$or = [
                {name: regex},
                {mobile: regex},
                {email: regex},
            ];
        }

        const [customers, total] =
            await Promise.all([
                User.find(filter)
                    .select(
                        '_id name mobile email createdAt',
                    )
                    .sort({
                        createdAt: -1,
                        _id: -1,
                    })
                    .skip(skip)
                    .limit(limit)
                    .lean(),

                User.countDocuments(filter),
            ]);

        const devices = await DeviceToken.aggregate([
            {
                $match: {
                    user: {
                        $in: customers.map(
                            customer => customer._id,
                        ),
                    },

                    appType: 'customer',
                    isActive: true,
                },
            },
            {
                $group: {
                    _id: '$user',
                    deviceCount: {
                        $sum: 1,
                    },
                },
            },
        ]);

        const deviceMap = new Map(
            devices.map(device => [
                String(device._id),
                device.deviceCount,
            ]),
        );

        const data = customers.map(customer => {
            const deviceCount =
                deviceMap.get(
                    String(customer._id),
                ) || 0;

            return {
                ...customer,
                deviceCount,
                hasPushEnabled: deviceCount > 0,
            };
        });

        return res.status(200).json({
            success: true,
            data,

            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
                hasMore: page * limit < total,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const sendAdminNotification = async (req, res) => {
    let campaign = null;

    try {
        const {
            title,
            body,
            type = 'promotion',
            image = '',
            audience = 'all',
            recipients = [],
            actionType = 'none',
            productId = null,
        } = req.body;

        if (
            typeof title !== 'string' ||
            !title.trim() ||
            title.trim().length > 150
        ) {
            return res.status(400).json({
                success: false,
                message: 'Valid notification title is required',
            });
        }

        if (
            typeof body !== 'string' ||
            !body.trim() ||
            body.trim().length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message: 'Valid notification message is required',
            });
        }

        if (!VALID_TYPES.includes(type)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification type',
            });
        }

        if (!VALID_AUDIENCES.includes(audience)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid audience type',
            });
        }

        if (!VALID_ACTIONS.includes(actionType)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification action',
            });
        }

        if (
            typeof image !== 'string' ||
            image.length > 2048 ||
            (image && !/^https:\/\//i.test(image))
        ) {
            return res.status(400).json({
                success: false,
                message: 'Image must be a valid HTTPS URL',
            });
        }

        let selectedProduct = null;

        if (actionType === 'product') {
            if (
                !productId ||
                !mongoose.isValidObjectId(productId)
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Valid product ID is required',
                });
            }

            selectedProduct = await Menu.findOne({
                _id: productId,
                isAvailable: true,
            })
                .populate('category', 'isActive')
                .select('_id name category')
                .lean();

            if (
                !selectedProduct ||
                !selectedProduct.category ||
                selectedProduct.category.isActive === false
            ) {
                return res.status(404).json({
                    success: false,
                    message: 'Product is unavailable',
                });
            }
        }

        const filter = getCustomerFilter(type);

        let selectedIds = [];

        if (audience !== 'all') {
            if (
                !Array.isArray(recipients) ||
                !recipients.length ||
                recipients.length > MAX_SELECTED_CUSTOMERS
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Select between 1 and 500 customers',
                });
            }

            if (
                recipients.some(
                    id =>
                        typeof id !== 'string' ||
                        !mongoose.isValidObjectId(id),
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid customer ID',
                });
            }

            selectedIds = [
                ...new Set(
                    recipients.map(
                        id => id.toLowerCase(),
                    ),
                ),
            ];

            if (
                audience === 'single' &&
                selectedIds.length !== 1
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Select exactly one customer',
                });
            }

            filter._id = {
                $in: selectedIds,
            };
        }

        const customers = await User.find(filter)
            .select('_id')
            .sort({_id: 1})
            .limit(MAX_CAMPAIGN_CUSTOMERS + 1)
            .lean();

        if (!customers.length) {
            return res.status(400).json({
                success: false,
                message: 'No eligible customers found',
            });
        }

        if (
            customers.length >
            MAX_CAMPAIGN_CUSTOMERS
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'Campaign exceeds 500 customers. Use selected customers until background processing is configured.',
            });
        }

        if (
            audience !== 'all' &&
            customers.length !== selectedIds.length
        ) {
            return res.status(400).json({
                success: false,
                message:
                    'One or more selected customers are inactive or not eligible',
            });
        }

        campaign = await NotificationCampaign.create({
            title: title.trim(),
            body: body.trim(),
            type,
            image: image.trim(),
            audience,

            recipients:
                audience === 'all'
                    ? []
                    : customers.map(
                          customer => customer._id,
                      ),

            actionType,

            productId:
                actionType === 'product'
                    ? selectedProduct._id
                    : null,

            status: 'processing',

            sentBy: req.admin._id,

            stats: {
                totalUsers: customers.length,
            },
        });

        const notificationData = {
            campaignId: String(campaign._id),
            actionType,
        };

        const screens = {
            food: 'Food',
            chakna: 'Chakna',
            tiffin: 'Tiffin',
            product: 'FoodDetails',
        };

        if (screens[actionType]) {
            notificationData.screen =
                screens[actionType];
        }

        if (actionType === 'product') {
            notificationData.productId =
                String(selectedProduct._id);
        }

        const result = await sendNotificationToUsers({
            userIds: customers.map(
                customer => customer._id,
            ),

            title: campaign.title,
            body: campaign.body,
            type: campaign.type,
            image: campaign.image,

            appType: 'customer',

            data: notificationData,

            saveToDatabase: true,
            sendPush: true,
        });

        let status = 'completed';

        if (result.processedUsers === 0) {
            status = 'failed';
        } else if (
            result.failedUsers > 0 ||
            result.failureCount > 0
        ) {
            status = 'partial';
        }

        campaign.stats = {
            totalUsers: result.totalUsers,
            processedUsers: result.processedUsers,
            failedUsers: result.failedUsers,
            savedNotifications: result.savedNotifications,
            totalTokens: result.totalTokens,
            successCount: result.successCount,
            failureCount: result.failureCount,
        };

        campaign.status = status;
        campaign.sentAt = new Date();

        await campaign.save();

        return res.status(201).json({
            success: status !== 'failed',

            message:
                status === 'completed'
                    ? 'Notification campaign processed successfully'
                    : status === 'partial'
                      ? 'Campaign processed with some failures'
                      : 'Notification campaign failed',

            data: campaign,
        });
    } catch (error) {
        if (campaign) {
            try {
                await NotificationCampaign.updateOne(
                    {
                        _id: campaign._id,
                        status: 'processing',
                    },
                    {
                        $set: {
                            status: 'failed',
                            errorMessage:
                                'Campaign processing interrupted',
                        },
                    },
                );
            } catch (updateError) {
                console.error(
                    'Campaign Update Error:',
                    updateError.message,
                );
            }
        }

        return handleError(res, error);
    }
};

export const getNotificationCampaigns = async (req, res) => {
    try {
        const {page, limit, skip} =
            getPagination(req.query);

        const {
            status = 'all',
            type = 'all',
            search = '',
        } = req.query;

        const filter = {};

        const validStatuses = [
            'all',
            'processing',
            'completed',
            'partial',
            'failed',
        ];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid campaign status',
            });
        }

        if (
            type !== 'all' &&
            !VALID_TYPES.includes(type)
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid notification type',
            });
        }

        if (status !== 'all') {
            filter.status = status;
        }

        if (type !== 'all') {
            filter.type = type;
        }

        const query = String(search)
            .trim()
            .slice(0, 100);

        if (query) {
            const regex = new RegExp(
                escapeRegex(query),
                'i',
            );

            filter.$or = [
                {title: regex},
                {body: regex},
            ];
        }

        const [campaigns, total] =
            await Promise.all([
                NotificationCampaign.find(filter)
                    .select('-recipients')
                    .populate(
                        'sentBy',
                        'name email',
                    )
                    .populate(
                        'productId',
                        'name image price',
                    )
                    .sort({
                        createdAt: -1,
                        _id: -1,
                    })
                    .skip(skip)
                    .limit(limit)
                    .lean(),

                NotificationCampaign.countDocuments(
                    filter,
                ),
            ]);

        return res.status(200).json({
            success: true,
            data: campaigns,

            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
                hasMore: page * limit < total,
            },
        });
    } catch (error) {
        return handleError(res, error);
    }
};

export const getNotificationCampaignById = async (
    req,
    res,
) => {
    try {
        const {id} = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid campaign ID',
            });
        }

        const campaign =
            await NotificationCampaign.findById(id)
                .populate(
                    'sentBy',
                    'name email',
                )
                .populate(
                    'recipients',
                    'name mobile email',
                )
                .populate(
                    'productId',
                    'name image price',
                )
                .lean();

        if (!campaign) {
            return res.status(404).json({
                success: false,
                message: 'Notification campaign not found',
            });
        }

        return res.status(200).json({
            success: true,
            data: campaign,
        });
    } catch (error) {
        return handleError(res, error);
    }
};