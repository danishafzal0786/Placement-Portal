const Application = require('../models/Application');
const Message = require('../models/Message');
const Job = require('../models/Job');
const User = require('../models/User');
const { notify } = require('../utils/notify');
const { logActivity } = require('../utils/activity');

/** The logged-in user is either the student or the company of this application */
const loadApplication = async (applicationId, user) => {
  const application = await Application.findById(applicationId)
    .populate('job', 'title')
    .populate('student', 'name email')
    .populate('company', 'name');
  if (!application) return { error: { status: 404, message: 'Application not found' } };

  const isStudent = user.role === 'student' && String(application.student?._id) === String(user._id);
  const isCompany = user.role === 'company' && String(application.company?._id) === String(user._id);
  if (!isStudent && !isCompany) {
    return { error: { status: 403, message: 'You do not have access to this conversation' } };
  }

  return { application, role: isStudent ? 'student' : 'company' };
};

// GET /api/messages/threads
exports.threads = async (req, res, next) => {
  try {
    const isStudent = req.user.role === 'student';
    const applications = await Application.find(
      isStudent ? { student: req.user._id } : { company: req.user._id }
    )
      .populate('job', 'title')
      .populate('student', 'name')
      .populate('company', 'name')
      .sort({ updatedAt: -1 })
      .limit(100);

    if (!applications.length) {
      return res.json({ success: true, count: 0, threads: [] });
    }

    const ids = applications.map((a) => a._id);
    const messages = await Message.find({ application: { $in: ids } }).sort({ createdAt: 1 }).lean();

    const byApplication = new Map();
    messages.forEach((m) => {
      const key = String(m.application);
      if (!byApplication.has(key)) byApplication.set(key, []);
      byApplication.get(key).push(m);
    });

    const threads = applications
      .map((a) => {
        const list = byApplication.get(String(a._id)) || [];
        const last = list[list.length - 1];
        const unread = list.filter((m) =>
          isStudent ? m.senderRole === 'company' && !m.readByStudent : m.senderRole === 'student' && !m.readByCompany
        ).length;

        return {
          application: a._id,
          job: { _id: a.job?._id, title: a.job?.title },
          peer: isStudent
            ? { name: a.company?.name || 'Company', role: 'company' }
            : { name: a.student?.name || 'Student', role: 'student' },
          status: a.status,
          lastMessage: last
            ? { body: last.body, senderRole: last.senderRole, createdAt: last.createdAt }
            : null,
          messageCount: list.length,
          unread
        };
      })
      .filter((t) => t.messageCount > 0)
      .sort((a, b) => new Date(b.lastMessage.createdAt) - new Date(a.lastMessage.createdAt));

    const unreadTotal = threads.reduce((sum, t) => sum + t.unread, 0);
    return res.json({ success: true, count: threads.length, unread: unreadTotal, threads });
  } catch (err) {
    return next(err);
  }
};

// GET /api/messages/unread
exports.unread = async (req, res, next) => {
  try {
    const isStudent = req.user.role === 'student';
    const applications = await Application.find(
      isStudent ? { student: req.user._id } : { company: req.user._id }
    ).select('_id');

    const count = await Message.countDocuments({
      application: { $in: applications.map((a) => a._id) },
      ...(isStudent ? { senderRole: 'company', readByStudent: false } : { senderRole: 'student', readByCompany: false })
    });

    return res.json({ success: true, unread: count });
  } catch (err) {
    return next(err);
  }
};

// GET /api/messages/application/:id
exports.conversation = async (req, res, next) => {
  try {
    const { application, role, error } = await loadApplication(req.params.id, req.user);
    if (error) return res.status(error.status).json({ success: false, message: error.message });

    await Message.updateMany(
      { application: application._id, ...(role === 'student' ? { readByStudent: false } : { readByCompany: false }) },
      role === 'student' ? { $set: { readByStudent: true } } : { $set: { readByCompany: true } }
    );

    const messages = await Message.find({ application: application._id }).sort({ createdAt: 1 }).lean();

    return res.json({
      success: true,
      role,
      context: {
        applicationId: application._id,
        job: { _id: application.job?._id, title: application.job?.title },
        student: { name: application.student?.name },
        company: { name: application.company?.name },
        status: application.status
      },
      messages
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/messages/application/:id   { body }
exports.send = async (req, res, next) => {
  try {
    const body = String(req.body.body || '').trim();
    if (!body) return res.status(400).json({ success: false, message: 'Message cannot be empty' });
    if (body.length > 1000) return res.status(400).json({ success: false, message: 'Message is too long (max 1000 characters)' });

    const { application, role, error } = await loadApplication(req.params.id, req.user);
    if (error) return res.status(error.status).json({ success: false, message: error.message });

    const message = await Message.create({
      application: application._id,
      job: application.job._id,
      student: application.student._id,
      company: application.company._id,
      sender: req.user._id,
      senderRole: role,
      body,
      readByStudent: role === 'student',
      readByCompany: role === 'company'
    });

    const recipient = role === 'student' ? application.company._id : application.student._id;

    notify({
      user: recipient,
      type: 'system',
      title: role === 'student' ? 'New message from a student' : 'New message from a company',
      message: `${req.user.name}: ${body.slice(0, 90)}${body.length > 90 ? '…' : ''}`,
      link: role === 'student' ? '/company.html#jobs' : '/student.html#applications',
      meta: { applicationId: application._id }
    });

    logActivity({
      actor: req.user,
      action: 'message.sent',
      entity: 'application',
      entityId: application._id,
      description: `${req.user.name} sent a message about ${application.job?.title || 'an application'}`,
      req
    });

    return res.status(201).json({ success: true, message });
  } catch (err) {
    return next(err);
  }
};
