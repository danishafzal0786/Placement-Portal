const jwt = require('jsonwebtoken');
const User = require('../models/User');

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s) {
    console.warn('WARNING: JWT_SECRET is not set. Using an insecure development fallback.');
    return 'dev_only_secret_change_me';
  }
  return s;
};

const signToken = (id) =>
  jwt.sign({ id }, secret(), { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

// Verifies the bearer token and loads the user onto req.user
const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Not authorized, token missing' });
    }
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, secret());
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'User no longer exists' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account is deactivated. Contact the placement cell.' });
    }
    req.user = user;
    return next();
  } catch (err) {
    const message =
      err.name === 'TokenExpiredError'
        ? 'Session expired, please log in again'
        : 'Not authorized, token invalid';
    return res.status(401).json({ success: false, message });
  }
};

// Role based access control
const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: `Access denied. Role '${req.user.role}' cannot use this resource`
    });
  }
  return next();
};

// Companies can only post jobs / see applicants after placement cell approval
const requireApprovedCompany = (req, res, next) => {
  if (req.user.role === 'company' && req.user.approvalStatus !== 'approved') {
    return res.status(403).json({
      success: false,
      message: `Company is ${req.user.approvalStatus}. Wait for the placement cell to approve your account.`
    });
  }
  return next();
};

module.exports = { protect, authorize, requireApprovedCompany, signToken };
