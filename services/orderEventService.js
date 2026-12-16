import Order from '../models/Order.js';
import {getIO} from '../sockets/socket.js';

import {
  notifyNewOrder,
} from './orderNotificationService.js';

import {
  ORDER_STATUS_LABELS,
} from '../utils/orderStatus.js';

export const publishNewOrder = async order => {
  let responseOrder = order;

  const userId = String(
    order.user?._id || order.user,
  );

  try {
    responseOrder =
      await Order.findById(order._id)
        .populate('user', 'name mobile') ||
      order;
  } catch (error) {
    console.error(
      'Order populate error:',
      error.message,
    );
  }

  try {
    const socket = getIO();

    socket.to(`user:${userId}`).emit(
      'order_created',
      {
        order: responseOrder,
      },
    );

    socket.to(`order:${order._id}`).emit(
      'order_status_updated',
      {
        orderId: order._id,
        status: 'placed',
        statusLabel: ORDER_STATUS_LABELS.placed,
      },
    );

    socket.to('admins').emit(
      'admin_order_created',
      {
        order: responseOrder,
      },
    );
  } catch (error) {
    console.error(
      'Order socket error:',
      error.message,
    );
  }

  notifyNewOrder(order).catch(error => {
    console.error(
      'New Order Notification Error:',
      error.message,
    );
  });

  return responseOrder;
};