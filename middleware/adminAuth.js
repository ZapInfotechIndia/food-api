import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const adminAuth = async (req, res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    const token = authorization.split(' ')[1];

    const decoded = jwt.verify(
      token,
      process.env.ADMIN_JWT_SECRET,
      {
        algorithms: ['HS256'],
        audience: 'food-admin',
      },
    );

    if (decoded.role !== 'admin' || !decoded.id) {
      return res.status(403).json({
        success: false,
        message: 'Admin access required',
      });
    }

    const user = await User.findById(decoded.id)
      .select('_id name email mobile role isActive lastLogin');

    if (!user || !user.isActive || user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin account unavailable',
      });
    }

    req.admin = user;

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired session',
    });
  }
};