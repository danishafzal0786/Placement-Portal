const User = require('../models/User');
const Job = require('../models/Job');
const Application = require('../models/Application');
const ActivityLog = require('../models/ActivityLog');
const analytics = require('../services/analyticsService');
const { getPaging, paged } = require('../utils/pagination');
const { logActivity } = require('../utils/activity');
const { notify } = require('../utils/notify');

const APPROVAL_STATES = ['pending', 'approved', 'rejected', 'revoked'];

/* ------------------------------ companies ------------------------------ */

// GET /api/admin/companies?status=&q=&page=&limit=&sort=
exports.listCompanies = async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 10, maxLimit: 100 });
    const filter = { role: 'company' };
    if (req.query.status && req.query.status !== 'all') filter.approvalStatus = req.query.status;
    if (req.query.q) {
      filter.$or = [
        { name: { $regex: req.query.q, $options: 'i' } },
        { email: { $regex: req.query.q, $options: 'i' } },
        { 'companyProfile.industry': { $regex: req.query.q, $options: 'i' } }
      ];
    }

    const companies = await User.find(filter).sort(sort).skip(skip).limit(limit);
    const total = await User.countDocuments(filter);

    const jobCounts = await Job.aggregate([
      { $match: { status: { $ne: 'removed' } } },
      { $group: { _id: '$company', jobs: { $sum: 1 } } }
    ]);
    const jobMap = new Map(jobCounts.map((j) => [String(j._id), j.jobs]));

    const applicationCounts = await Application.aggregate([
      { $group: { _id: '$company', applications: { $sum: 1 }, selected: { $sum: { $cond: [{ $eq: ['$status', 'selected'] }, 1, 0] } } } }
    ]);
    const appMap = new Map(applicationCounts.map((a) => [String(a._id), a]));

    const items = companies.map((c) => {
      const apps = appMap.get(String(c._id)) || { applications: 0, selected: 0 };
      return {
        ...c.toPublic(),
        jobsPosted: jobMap.get(String(c._id)) || 0,
        applications: apps.applications,
        selected: apps.selected
      };
    });

    const meta = paged({ items, total, page, limit }).meta;
    return res.json({ success: true, count: items.length, ...meta, companies: items });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/companies/:id
exports.companyDetail = async (req, res, next) => {
  try {
    const company = await User.findOne({ _id: req.params.id, role: 'company' });
    if (!company) return res.status(404).json({ success: false, message: 'Company not found' });

    const [jobs, funnel, applications] = await Promise.all([
      Job.find({ company: company._id }).sort({ createdAt: -1 }).lean(),
      analytics.funnel({ company: company._id }),
      Application.find({ company: company._id })
        .populate('student', 'name email studentProfile')
        .populate('job', 'title')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
    ]);

    return res.json({
      success: true,
      company: company.toPublic(),
      jobs,
      funnel,
      applications
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/admin/companies/:id/approval   { status }
exports.setCompanyApproval = async (req, res, next) => {
  try {
    const { status, note } = req.body;
    if (!APPROVAL_STATES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${APPROVAL_STATES.join(', ')}`
      });
    }

    const company = await User.findOne({ _id: req.params.id, role: 'company' });
    if (!company) return res.status(404).json({ success: false, message: 'Company not found' });

    const previous = company.approvalStatus;
    company.approvalStatus = status;
    await company.save();

    if (status === 'revoked' || status === 'rejected') {
      await Job.updateMany({ company: company._id, status: 'open' }, { $set: { status: 'removed' } });
    }

    logActivity({
      actor: req.user,
      action: `company.${status}`,
      entity: 'company',
      entityId: company._id,
      description: `${req.user.name} marked ${company.name} as ${status} (was ${previous})`,
      req
    });

    notify({
      user: company._id,
      type: 'approval',
      title: `Company account ${status}`,
      message:
        status === 'approved'
          ? 'Your company has been verified by the placement cell. You can now post jobs.'
          : `Your company account was marked ${status}.${note ? ` Note: ${note}` : ''}`,
      link: '/company.html'
    });

    return res.json({
      success: true,
      message: `Company ${company.name} marked as ${status}`,
      company: company.toPublic()
    });
  } catch (err) {
    return next(err);
  }
};

/* ------------------------------- students ------------------------------ */

// GET /api/admin/students?q=&branch=&placed=&minCgpa=&page=&limit=&sort=
exports.listStudents = async (req, res, next) => {
  try {
    const { q, branch, placed, minCgpa } = req.query;
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 10, maxLimit: 100 });

    const filter = { role: 'student' };
    if (branch) filter['studentProfile.branch'] = branch;
    if (minCgpa) filter['studentProfile.cgpa'] = { $gte: Number(minCgpa) };
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { 'studentProfile.rollNumber': { $regex: q, $options: 'i' } }
      ];
    }

    const students = await User.find(filter).sort(sort).skip(skip).limit(limit);
    const total = await User.countDocuments(filter);

    const ids = students.map((s) => s._id);
    const selected = await Application.find({ student: { $in: ids }, status: 'selected' })
      .populate('company', 'name')
      .populate('job', 'title');
    const placedMap = new Map();
    selected.forEach((a) => placedMap.set(String(a.student), a));

    let items = students.map((s) => {
      const hit = placedMap.get(String(s._id));
      return {
        ...s.toPublic(),
        placed: Boolean(hit),
        placement: hit ? { company: hit.company?.name, role: hit.job?.title } : null
      };
    });

    if (placed === 'true') items = items.filter((s) => s.placed);
    if (placed === 'false') items = items.filter((s) => !s.placed);

    const meta = paged({ items, total, page, limit }).meta;
    return res.json({ success: true, count: items.length, ...meta, students: items });
  } catch (err) {
    return next(err);
  }
};

/* ---------------------------- user management --------------------------- */

// PATCH /api/admin/users/:id/active  { isActive }
exports.setUserActive = async (req, res, next) => {
  try {
    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isActive must be true or false' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Admin accounts cannot be deactivated' });
    }

    user.isActive = isActive;
    await user.save();

    logActivity({
      actor: req.user,
      action: isActive ? 'user.activated' : 'user.deactivated',
      entity: user.role,
      entityId: user._id,
      description: `${req.user.name} ${isActive ? 'activated' : 'deactivated'} ${user.name}`,
      req
    });

    notify({
      user: user._id,
      type: 'account',
      title: isActive ? 'Account re-activated' : 'Account deactivated',
      message: isActive
        ? 'Your account has been re-activated by the placement cell.'
        : 'Your account was deactivated by the placement cell. Contact the office for details.'
    });

    return res.json({
      success: true,
      message: `${user.name} ${isActive ? 'activated' : 'deactivated'}`,
      user: user.toPublic()
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/admin/users/:id
exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'admin') {
      return res.status(400).json({ success: false, message: 'Admin accounts cannot be deleted' });
    }

    if (user.role === 'student') {
      await Application.deleteMany({ student: user._id });
    } else {
      const jobs = await Job.find({ company: user._id }).select('_id');
      await Application.deleteMany({ job: { $in: jobs.map((j) => j._id) } });
      await Job.deleteMany({ company: user._id });
    }

    await user.deleteOne();

    logActivity({
      actor: req.user,
      action: 'user.deleted',
      entity: user.role,
      entityId: user._id,
      description: `${req.user.name} deleted ${user.role} ${user.name} (${user.email})`,
      req
    });

    return res.json({ success: true, message: `${user.name} and related records deleted` });
  } catch (err) {
    return next(err);
  }
};

/* ------------------------------- monitoring ----------------------------- */

// GET /api/admin/applications?status=&company=&job=&page=&limit=
exports.listApplications = async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 15, maxLimit: 100 });
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.company) filter.company = req.query.company;
    if (req.query.job) filter.job = req.query.job;

    const applications = await Application.find(filter)
      .populate('student', 'name email studentProfile')
      .populate('job', 'title package deadline')
      .populate('company', 'name')
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Application.countDocuments(filter);
    const meta = paged({ items: applications, total, page, limit }).meta;

    return res.json({ success: true, count: applications.length, ...meta, applications });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/jobs?status=&page=&limit=
exports.listJobs = async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 15, maxLimit: 100 });
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.company) filter.company = req.query.company;

    const jobs = await Job.find(filter)
      .populate('company', 'name approvalStatus')
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Job.countDocuments(filter);
    const meta = paged({ items: jobs, total, page, limit }).meta;

    return res.json({ success: true, count: jobs.length, ...meta, jobs });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/activity?action=&page=&limit=
exports.activityFeed = async (req, res, next) => {
  try {
    const { page, limit, skip } = getPaging(req.query, { defaultLimit: 20, maxLimit: 100 });
    const filter = {};
    if (req.query.action) filter.action = { $regex: req.query.action, $options: 'i' };
    if (req.query.role) filter.actorRole = req.query.role;

    const logs = await ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('actor', 'name role email')
      .lean();

    const total = await ActivityLog.countDocuments(filter);
    const meta = paged({ items: logs, total, page, limit }).meta;

    return res.json({ success: true, count: logs.length, ...meta, activity: logs });
  } catch (err) {
    return next(err);
  }
};

/* -------------------------------- reports ------------------------------- */

// GET /api/admin/stats
exports.stats = async (req, res, next) => {
  try {
    const [headline, funnelData] = await Promise.all([analytics.overview(), analytics.funnel()]);
    return res.json({
      success: true,
      stats: {
        ...headline,
        byStatus: funnelData.byStatus,
        conversionRate: funnelData.conversionRate
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/dashboard  (everything for the overview screen)
exports.dashboard = async (req, res, next) => {
  try {
    const data = await analytics.dashboard();
    return res.json({ success: true, dashboard: data });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/reports/branch-wise
exports.branchWiseReport = async (req, res, next) => {
  try {
    const report = await analytics.branchWise();
    return res.json({ success: true, report });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/reports/company-wise
exports.companyWiseReport = async (req, res, next) => {
  try {
    const report = await analytics.companyWise();
    return res.json({ success: true, report });
  } catch (err) {
    return next(err);
  }
};

// GET /api/admin/reports/placed.csv
exports.buildCsv = async (req, res, next) => {
  try {
    const rows = await Application.find({ status: 'selected' })
      .populate('student', 'name studentProfile')
      .populate('company', 'name')
      .populate('job', 'title package');

    const header = 'student,rollNumber,branch,cgpa,company,role,package_lpa,selectedOn\n';
    const body = rows
      .map((r) =>
        [
          r.student?.name || '',
          r.student?.studentProfile?.rollNumber || '',
          r.student?.studentProfile?.branch || '',
          r.student?.studentProfile?.cgpa ?? '',
          r.company?.name || '',
          r.job?.title || '',
          r.job?.package || '',
          r.updatedAt ? new Date(r.updatedAt).toISOString().slice(0, 10) : ''
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    logActivity({
      actor: req.user,
      action: 'report.exported',
      entity: 'report',
      description: `${req.user.name} exported the placed students CSV`,
      req
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="placed_students.csv"');
    return res.send(header + body);
  } catch (err) {
    return next(err);
  }
};
