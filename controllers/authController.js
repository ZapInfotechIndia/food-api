
import { getAuth } from 'firebase-admin/auth';
import '../config/firebaseAdmin.js';
import User from '../models/User.js';
import generateToken from '../utils/generateToken.js';

const normalizeMobile = value =>
  String(value || '').replace(/\D/g, '').slice(-10);

export const sendOtp = async (req, res) => {
  const mobile = normalizeMobile(req.body.mobile);

  if (!/^[6-9]\d{9}$/.test(mobile)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid mobile number',
    });
  }

  const isTestNumber =
    process.env.TEST_LOGIN_ENABLED === 'true' &&
    mobile === process.env.TEST_MOBILE;

  return res.json({
    success: true,
    mode: isTestNumber ? 'test' : 'firebase',
    message: isTestNumber
      ? 'Test login enabled'
      : 'Send Firebase OTP from the mobile app',
  });
};

export const verifyOtp = async (req, res) => {
  try {
    const mobile = normalizeMobile(req.body.mobile);
    const { mode, otp, firebaseIdToken } = req.body;

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mobile number',
      });
    }

    let firebaseUid = null;
    let isTestUser = false;

    if (mode === 'test') {
      const testEnabled =
        process.env.TEST_LOGIN_ENABLED === 'true';

      if (
        !testEnabled ||
        mobile !== process.env.TEST_MOBILE ||
        String(otp) !== process.env.TEST_OTP
      ) {
        return res.status(401).json({
          success: false,
          message: 'Invalid test credentials',
        });
      }

      isTestUser = true;
      firebaseUid = `test-user-${mobile}`;
    } else if (mode === 'firebase') {
      if (!firebaseIdToken) {
        return res.status(400).json({
          success: false,
          message: 'Firebase ID token required',
        });
      }

      const decoded = await getAuth().verifyIdToken(firebaseIdToken);

      const verifiedMobile = normalizeMobile(
        decoded.phone_number,
      );

      if (verifiedMobile !== mobile) {
        return res.status(401).json({
          success: false,
          message: 'Phone verification failed',
        });
      }

      firebaseUid = decoded.uid;
    } else {
      return res.status(400).json({
        success: false,
        message: 'Invalid authentication mode',
      });
    }

    const user = await User.findOneAndUpdate(
      { mobile },
      {
        $set: {
          firebaseUid,
          isTestUser,
        },
        $setOnInsert: {
          mobile,
          role: 'customer',
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
      },
    );

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Account is disabled',
      });
    }

    const token = generateToken(user);

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        mobile: user.mobile,
        name: user.name,
        role: user.role,
        isTestUser: user.isTestUser,
      },
    });
  } catch (error) {
    console.error('OTP verification error:', error);

    return res.status(401).json({
      success: false,
      message: 'Authentication failed',
    });
  }
};

export const getMe = async (req, res) => {
  return res.json({
    success: true,
    user: {
      id: req.user._id,
      mobile: req.user.mobile,
      name: req.user.name,
      role: req.user.role,
      isTestUser: req.user.isTestUser,
    },
  });
};
