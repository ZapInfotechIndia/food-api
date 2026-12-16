import express from 'express';

import {protect} from '../middleware/authMiddleware.js';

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

const router = express.Router();

router.use(protect);

router.post('/register-device', registerDeviceToken);

router.post('/remove-device', removeDeviceToken);

router.get('/unread-count', getUnreadCount);

router.patch('/read-all', markAllNotificationsAsRead);

router.delete('/clear-read', clearReadNotifications);

router.get('/', getNotifications);

router.patch('/:id/read', markNotificationAsRead);

router.delete('/:id', deleteNotification);

export default router;