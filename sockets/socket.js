import {Server} from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import User from '../models/User.js';
import Order from '../models/Order.js';

let io;

export const initializeSocket = httpServer => {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const clientType =
        socket.handshake.auth?.clientType || 'customer';

      if (!token || typeof token !== 'string') {
        return next(new Error('Authentication required'));
      }

      if (!['customer', 'admin'].includes(clientType)) {
        return next(new Error('Invalid client type'));
      }

      let decoded;

      if (clientType === 'admin') {
        decoded = jwt.verify(
          token,
          process.env.ADMIN_JWT_SECRET,
          {
            algorithms: ['HS256'],
            audience: 'food-admin',
          },
        );

        if (decoded.role !== 'admin') {
          return next(new Error('Admin access denied'));
        }
      } else {
        decoded = jwt.verify(
          token,
          process.env.JWT_SECRET,
          {
            algorithms: ['HS256'],
          },
        );
      }

      if (!mongoose.isValidObjectId(decoded.id)) {
        return next(new Error('Invalid user ID'));
      }

      const user = await User.findById(decoded.id)
        .select('_id name mobile email role isActive')
        .lean();

      if (!user || !user.isActive) {
        return next(new Error('Invalid user'));
      }

      if (clientType === 'admin' && user.role !== 'admin') {
        return next(new Error('Admin access denied'));
      }

      if (
        clientType === 'customer' &&
        user.role !== 'customer'
      ) {
        return next(new Error('Customer access denied'));
      }

      socket.user = user;
      socket.clientType = clientType;
      socket.tokenExpiresAt = decoded.exp
        ? decoded.exp * 1000
        : null;

      next();
    } catch (error) {
      console.error('Socket authentication:', error.message);

      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', socket => {
    const userId = socket.user._id.toString();
    const isAdmin = socket.clientType === 'admin';

    socket.join(`user:${userId}`);

    if (isAdmin) {
      socket.join('admins');
    }

    let expiryTimer;

    const scheduleExpiry = () => {
      if (!socket.tokenExpiresAt) {
        return;
      }

      const remaining =
        socket.tokenExpiresAt - Date.now();

      if (remaining <= 0) {
        socket.emit('session_expired', {
          message: 'Your session has expired',
        });

        socket.disconnect(true);
        return;
      }

      expiryTimer = setTimeout(
        scheduleExpiry,
        Math.min(remaining, 2147483647),
      );
    };

    scheduleExpiry();

    socket.emit('socket_connected', {
      success: true,
      userId,
      role: socket.user.role,
      clientType: socket.clientType,
    });

    if (isAdmin) {
      socket.emit('admin_connected', {
        success: true,
        message: 'Admin connected successfully',
      });
    }

    socket.on('join_order_room', async (payload = {}) => {
      try {
        const orderId = payload?.orderId;

        if (!mongoose.isValidObjectId(orderId)) {
          return socket.emit('socket_error', {
            message: 'Invalid order ID',
          });
        }

        const order = await Order.findById(orderId)
          .select('user');

        if (!order) {
          return socket.emit('socket_error', {
            message: 'Order not found',
          });
        }

        if (
          !isAdmin &&
          order.user.toString() !== userId
        ) {
          return socket.emit('socket_error', {
            message: 'Order access denied',
          });
        }

        socket.join(`order:${order._id}`);

        socket.emit('order_room_joined', {
          success: true,
          orderId: order._id.toString(),
        });
      } catch (error) {
        socket.emit('socket_error', {
          message: 'Unable to join order room',
        });
      }
    });

    socket.on('leave_order_room', (payload = {}) => {
      const orderId = payload?.orderId;

      if (mongoose.isValidObjectId(orderId)) {
        socket.leave(
          `order:${new mongoose.Types.ObjectId(orderId)}`,
        );
      }
    });

    socket.on('disconnect', reason => {
      clearTimeout(expiryTimer);

      console.log(
        `Socket disconnected: ${userId} | ${socket.clientType}`,
        reason,
      );
    });

    console.log(
      `Socket connected: ${userId} | ${socket.clientType}`,
    );
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error('Socket.IO has not been initialized');
  }

  return io;
};

export const disconnectUserSockets = async userId => {
  if (!io) {
    return;
  }

  io.in(`user:${userId}`).disconnectSockets(true);
};