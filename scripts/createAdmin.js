import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';

dotenv.config();

const createAdmin = async () => {
  try {
    const {
      MONGODB_URI,
      ADMIN_NAME,
      ADMIN_EMAIL,
      ADMIN_MOBILE,
      ADMIN_PASSWORD,
    } = process.env;

    if (
      !MONGODB_URI ||
      !ADMIN_NAME ||
      !ADMIN_EMAIL ||
      !ADMIN_MOBILE ||
      !ADMIN_PASSWORD
    ) {
      throw new Error('Missing required environment variables');
    }

    if (
      ADMIN_PASSWORD.length < 8 ||
      Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72
    ) {
      throw new Error('Invalid password length');
    }

    await mongoose.connect(MONGODB_URI);

    console.log('MongoDB connected');

    const email = ADMIN_EMAIL.trim().toLowerCase();
    const mobile = ADMIN_MOBILE.trim();

    const existingUser = await User.findOne({
      $or: [
        {email},
        {mobile},
      ],
    });

    if (existingUser) {
      throw new Error('Email or mobile already registered');
    }

    const hashedPassword = await bcrypt.hash(
      ADMIN_PASSWORD,
      12,
    );

    const admin = await User.create({
      name: ADMIN_NAME.trim(),
      email,
      mobile,
      password: hashedPassword,
      role: 'admin',
      isActive: true,
      isTestUser: false,
    });

    console.log('Admin created successfully');

    console.log({
      id: admin._id.toString(),
      name: admin.name,
      email: admin.email,
      mobile: admin.mobile,
      role: admin.role,
    });
  } catch (error) {
    console.error('Error:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

createAdmin();