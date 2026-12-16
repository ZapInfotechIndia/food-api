import express from 'express';

import {
    adminAuth,
} from '../middleware/adminAuth.js';

import {
    registerDeviceToken,
    removeDeviceToken,
    getNotifications,
    getUnreadCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearReadNotifications,
} from '../controllers/notificationController.js';

import {
    getNotificationStats,
    getNotificationCustomers,
    sendAdminNotification,
    getNotificationCampaigns,
    getNotificationCampaignById,
} from '../controllers/adminNotificationController.js';

const router = express.Router();

router.use(adminAuth);

router.get(
    '/stats',
    getNotificationStats,
);

router.get(
    '/customers',
    getNotificationCustomers,
);

router.post(
    '/send',
    sendAdminNotification,
);

router.get(
    '/campaigns',
    getNotificationCampaigns,
);

router.get(
    '/campaigns/:id',
    getNotificationCampaignById,
);

router.post(
    '/register-device',
    registerDeviceToken,
);

router.post(
    '/remove-device',
    removeDeviceToken,
);

router.get(
    '/unread-count',
    getUnreadCount,
);

router.patch(
    '/read-all',
    markAllNotificationsAsRead,
);

router.delete(
    '/clear-read',
    clearReadNotifications,
);

router.get(
    '/',
    getNotifications,
);

router.patch(
    '/:id/read',
    markNotificationAsRead,
);

router.delete(
    '/:id',
    deleteNotification,
);

export default router;