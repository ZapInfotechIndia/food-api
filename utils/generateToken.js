
import jwt from 'jsonwebtoken';

const generateToken = user => {
  return jwt.sign(
    {
      id: user._id.toString(),
      mobile: user.mobile,
      role: user.role,
      isTestUser: user.isTestUser,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '30d',
    },
  );
};

export default generateToken;
