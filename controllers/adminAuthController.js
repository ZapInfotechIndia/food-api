import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const generateToken = user => {
  return jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
    },
    process.env.ADMIN_JWT_SECRET,
    {
      algorithm: 'HS256',
      audience: 'food-admin',
      expiresIn: process.env.ADMIN_JWT_EXPIRES_IN || '7d',
    },
  );
};

const formatAdmin = user => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  mobile: user.mobile,
  role: user.role,
  isActive: user.isActive,
  lastLogin: user.lastLogin,
});

export const login = async (req, res) => {
  try {
    const {email, password} = req.body;

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
      });
    }

    if (
      email.length > 254 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const admin = await User.findOne({
      email: email.trim().toLowerCase(),
      role: 'admin',
    }).select('+password');

    if (!admin || !admin.password || !admin.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      admin.password,
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    admin.lastLogin = new Date();

    await admin.save();

    const token = generateToken(admin);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: formatAdmin(admin),
    });
  } catch (error) {
    console.error('Admin login error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to login. Please try again.',
    });
  }
};

export const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: formatAdmin(req.admin),
  });
};

export const changePassword = async (req, res) => {
  try {
    const {currentPassword, newPassword} = req.body;

    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      !currentPassword ||
      !newPassword
    ) {
      return res.status(400).json({
        success: false,
        message: 'Current and new password are required',
      });
    }

    if (
      newPassword.length < 8 ||
      Buffer.byteLength(newPassword, 'utf8') > 72 ||
      Buffer.byteLength(currentPassword, 'utf8') > 72
    ) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters and at most 72 bytes',
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different',
      });
    }

    const admin = await User.findById(req.admin._id)
      .select('+password');

    if (!admin || !admin.password) {
      return res.status(404).json({
        success: false,
        message: 'Admin account not found',
      });
    }

    const isPasswordValid = await bcrypt.compare(
      currentPassword,
      admin.password,
    );

    if (!isPasswordValid) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    admin.password = await bcrypt.hash(newPassword, 12);

    await admin.save();

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    console.error('Change password error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to change password',
    });
  }
};

export const logout = async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Logout successful',
  });
};