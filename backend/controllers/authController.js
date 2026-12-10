const User = require('../models/User');
const { signToken } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');
const { notify, notifyMany } = require('../utils/notify');

const publicUser = (user) => {
  const obj = user.toObject();
  delete obj.password;
  return obj;
};

// POST /api/auth/register  (student or company only)
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email and password are required' });
    }
    if (!['student', 'company'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Role must be either student or company. Admin accounts are created by the placement cell.'
      });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const exists = await User.findOne({ email: String(email).toLowerCase() });
    if (exists) {
      return res.status(400).json({ success: false, message: 'This email is already registered' });
    }

    const payload = { name, email, password, role };

    if (role === 'student') {
      payload.studentProfile = {
        rollNumber: req.body.rollNumber || '',
        branch: req.body.branch || '',
        cgpa: Number(req.body.cgpa) || 0,
        backlogs: Number(req.body.backlogs) || 0,
        graduationYear: Number(req.body.graduationYear) || null,
        phone: req.body.phone || '',
        skills: []
      };
      payload.approvalStatus = 'approved';
    } else {
      payload.companyProfile = {
        website: req.body.website || '',
        industry: req.body.industry || '',
        hrName: req.body.hrName || '',
        hrContact: req.body.hrContact || '',
        location: req.body.location || '',
        description: req.body.description || ''
      };
      payload.approvalStatus = 'pending';
    }

    const user = await User.create(payload);
    const token = signToken(user._id);

    logActivity({
      actor: user,
      action: role === 'student' ? 'student.registered' : 'company.registered',
      entity: role,
      entityId: user._id,
      description: `${name} (${email}) registered as ${role}`,
      req
    });

    if (role === 'company') {
      // tell the placement cell there is something to verify
      const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
      notifyMany(
        admins.map((a) => a._id),
        {
          type: 'approval',
          title: 'New company awaiting approval',
          message: `${name} registered and is waiting for verification.`,
          link: '/admin.html#companies',
          meta: { companyId: user._id }
        }
      );

      notify({
        user: user._id,
        type: 'account',
        title: 'Registration received',
        message: 'Your company account is pending approval by the placement cell.',
        link: '/company.html'
      });
    } else {
      notify({
        user: user._id,
        type: 'account',
        title: 'Welcome to the placement portal',
        message: 'Complete your profile and upload your resume to start applying.',
        link: '/student.html#profile'
      });
    }

    return res.status(201).json({
      success: true,
      message:
        role === 'company'
          ? 'Registered. Your company account is pending approval by the placement cell.'
          : 'Registered successfully',
      token,
      user: publicUser(user)
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    const user = await User.findOne({ email: String(email).toLowerCase() }).select('+password');
    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account deactivated. Contact the placement cell.' });
    }

    const token = signToken(user._id);

    logActivity({
      actor: user,
      action: 'auth.login',
      entity: 'auth',
      entityId: user._id,
      description: `${user.name} logged in`,
      req
    });

    return res.json({ success: true, token, user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
};

// GET /api/auth/me
exports.getMe = async (req, res) => {
  res.json({ success: true, user: publicUser(req.user) });
};

// PUT /api/auth/password
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new password are required' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.matchPassword(currentPassword))) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }

    user.password = newPassword;
    await user.save();

    logActivity({
      actor: user,
      action: 'auth.password_changed',
      entity: 'auth',
      entityId: user._id,
      description: `${user.name} changed their password`,
      req
    });

    return res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    return next(err);
  }
};
