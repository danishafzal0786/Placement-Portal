const User = require('../models/User');
const Job = require('../models/Job');
const Application = require('../models/Application');
const ActivityLog = require('../models/ActivityLog');

const STATUSES = ['applied', 'shortlisted', 'selected', 'rejected'];

/** Headline numbers for the placement-cell dashboard */
const overview = async () => {
  const [totalStudents, totalCompanies, pendingCompanies, totalJobs, openJobs, totalApplications] =
    await Promise.all([
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'company' }),
      User.countDocuments({ role: 'company', approvalStatus: 'pending' }),
      Job.countDocuments({ status: { $ne: 'removed' } }),
      Job.countDocuments({ status: 'open' }),
      Application.countDocuments({})
    ]);

  const placedIds = await Application.distinct('student', { status: 'selected' });

  return {
    totalStudents,
    totalCompanies,
    pendingCompanies,
    totalJobs,
    openJobs,
    totalApplications,
    studentsPlaced: placedIds.length,
    unplacedStudents: Math.max(0, totalStudents - placedIds.length),
    placementRate: totalStudents ? Number(((placedIds.length / totalStudents) * 100).toFixed(2)) : 0
  };
};

/** applications -> shortlisted -> selected funnel */
const funnel = async (match = {}) => {
  const rows = await Application.aggregate([
    { $match: match },
    { $group: { _id: '$status', count: { $sum: 1 } } }
  ]);

  const byStatus = STATUSES.reduce((acc, s) => ({ ...acc, [s]: 0 }), {});
  rows.forEach((r) => {
    byStatus[r._id] = r.count;
  });

  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const conversionRate = total ? Number(((byStatus.selected / total) * 100).toFixed(2)) : 0;

  return { byStatus, total, conversionRate };
};

/** applications per month for the last N months */
const monthlyTrend = async (months = 6, match = {}) => {
  const from = new Date();
  from.setDate(1);
  from.setHours(0, 0, 0, 0);
  from.setMonth(from.getMonth() - (months - 1));

  const rows = await Application.aggregate([
    { $match: { ...match, createdAt: { $gte: from } } },
    {
      $group: {
        _id: { y: { $year: '$createdAt' }, m: { $month: '$createdAt' } },
        applications: { $sum: 1 },
        selected: { $sum: { $cond: [{ $eq: ['$status', 'selected'] }, 1, 0] } }
      }
    },
    { $sort: { '_id.y': 1, '_id.m': 1 } }
  ]);

  const labels = [];
  const applications = [];
  const selected = [];
  const cursor = new Date(from);

  for (let i = 0; i < months; i += 1) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth() + 1;
    const hit = rows.find((r) => r._id.y === y && r._id.m === m);
    labels.push(cursor.toLocaleDateString('en-IN', { month: 'short' }));
    applications.push(hit ? hit.applications : 0);
    selected.push(hit ? hit.selected : 0);
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return { labels, applications, selected };
};

/** package statistics across live jobs */
const packageStats = async () => {
  const rows = await Job.aggregate([
    { $match: { status: { $ne: 'removed' }, package: { $gt: 0 } } },
    {
      $group: {
        _id: null,
        avg: { $avg: '$package' },
        max: { $max: '$package' },
        min: { $min: '$package' },
        count: { $sum: 1 }
      }
    }
  ]);

  const r = rows[0] || { avg: 0, max: 0, min: 0, count: 0 };
  return {
    averagePackage: Number((r.avg || 0).toFixed(2)),
    highestPackage: Number((r.max || 0).toFixed(2)),
    lowestPackage: Number((r.min || 0).toFixed(2)),
    jobsWithPackage: r.count
  };
};

/** companies ranked by selections */
const topRecruiters = async (limit = 5) =>
  Application.aggregate([
    { $match: { status: 'selected' } },
    { $group: { _id: '$company', selected: { $sum: 1 } } },
    { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'c' } },
    { $unwind: { path: '$c', preserveNullAndEmptyArrays: true } },
    { $project: { _id: 0, company: { $ifNull: ['$c.name', 'Deleted company'] }, selected: 1 } },
    { $sort: { selected: -1 } },
    { $limit: limit }
  ]);

const branchWise = async () => {
  const rows = await User.aggregate([
    { $match: { role: 'student' } },
    {
      $lookup: {
        from: Application.collection.name,
        let: { sid: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ['$student', '$$sid'] }, { $eq: ['$status', 'selected'] }] }
            }
          },
          { $limit: 1 }
        ],
        as: 'selection'
      }
    },
    {
      $group: {
        _id: { $ifNull: ['$studentProfile.branch', ''] },
        totalStudents: { $sum: 1 },
        placed: { $sum: { $cond: [{ $gt: [{ $size: '$selection' }, 0] }, 1, 0] } }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  return rows.map((r) => ({
    branch: r._id || 'Not set',
    totalStudents: r.totalStudents,
    placed: r.placed,
    unplaced: r.totalStudents - r.placed,
    placementRate: r.totalStudents ? Number(((r.placed / r.totalStudents) * 100).toFixed(2)) : 0
  }));
};

const companyWise = async () =>
  Application.aggregate([
    {
      $group: {
        _id: '$company',
        applications: { $sum: 1 },
        shortlisted: { $sum: { $cond: [{ $eq: ['$status', 'shortlisted'] }, 1, 0] } },
        selected: { $sum: { $cond: [{ $eq: ['$status', 'selected'] }, 1, 0] } },
        rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } }
      }
    },
    { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'c' } },
    { $unwind: { path: '$c', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        company: { $ifNull: ['$c.name', 'Deleted company'] },
        applications: 1,
        shortlisted: 1,
        selected: 1,
        rejected: 1
      }
    },
    { $sort: { selected: -1, applications: -1 } }
  ]);

const recentActivity = async (limit = 8) =>
  ActivityLog.find({}).sort({ createdAt: -1 }).limit(limit).populate('actor', 'name role').lean();

/** Everything the admin overview screen needs, in one round trip */
const dashboard = async () => {
  const [headline, funnelData, trend, packages, recruiters, branches, activity] = await Promise.all([
    overview(),
    funnel(),
    monthlyTrend(6),
    packageStats(),
    topRecruiters(5),
    branchWise(),
    recentActivity(8)
  ]);

  return {
    ...headline,
    funnel: funnelData,
    trend,
    packages,
    topRecruiters: recruiters,
    branchWise: branches,
    recentActivity: activity
  };
};

module.exports = {
  STATUSES,
  overview,
  funnel,
  monthlyTrend,
  packageStats,
  topRecruiters,
  branchWise,
  companyWise,
  recentActivity,
  dashboard
};
