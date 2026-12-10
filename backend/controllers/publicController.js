const Application = require('../models/Application');
const User = require('../models/User');
const Job = require('../models/Job');
const analytics = require('../services/analyticsService');

const shortName = (name = '') => {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
};

const placementRows = async (limit = 12) => {
  const rows = await Application.find({ status: 'selected' })
    .populate('student', 'name studentProfile')
    .populate('company', 'name companyProfile')
    .populate('job', 'title package location')
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean();

  return rows.map((r) => ({
    student: shortName(r.student?.name),
    branch: r.student?.studentProfile?.branch || '',
    company: r.company?.name || '',
    role: r.job?.title || '',
    package: r.job?.package || 0,
    location: r.job?.location || '',
    placedOn: r.updatedAt
  }));
};

// GET /api/public/overview  (no auth — powers the landing page)
exports.overview = async (req, res, next) => {
  try {
    const [headline, branches, placements, topCompanies] = await Promise.all([
      analytics.overview(),
      analytics.branchWise(),
      placementRows(9),
      analytics.topRecruiters(6)
    ]);

    const offers = await Application.find({ status: 'selected' })
      .populate('job', 'package')
      .select('job')
      .lean();

    const packages = offers.map((o) => o.job?.package || 0).filter((p) => p > 0);
    const highestPackage = packages.length ? Math.max(...packages) : 0;

    return res.json({
      success: true,
      overview: {
        students: headline.totalStudents,
        companies: headline.totalCompanies,
        jobs: headline.totalJobs,
        applications: headline.totalApplications,
        placed: headline.studentsPlaced,
        placementRate: headline.placementRate,
        highestPackage,
        averagePackage: headline.studentsPlaced
          ? Number((packages.reduce((a, b) => a + b, 0) / packages.length).toFixed(2))
          : 0,
        branches: branches.filter((b) => b.totalStudents > 0),
        recentPlacements: placements,
        topCompanies
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/student/wall  (placement wall + leaderboard for the student)
exports.wall = async (req, res, next) => {
  try {
    const [placements, branches, me] = await Promise.all([
      placementRows(24),
      analytics.branchWise(),
      Application.findOne({ student: req.user._id, status: 'selected' })
        .populate('company', 'name')
        .populate('job', 'title package')
        .lean()
    ]);

    const topStudents = await Application.aggregate([
      { $match: { status: 'selected' } },
      { $group: { _id: '$student', offers: { $sum: 1 } } },
      { $sort: { offers: -1 } },
      { $limit: 8 },
      { $lookup: { from: User.collection.name, localField: '_id', foreignField: '_id', as: 'student' } },
      { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          name: { $ifNull: ['$student.name', 'Student'] },
          branch: { $ifNull: ['$student.studentProfile.branch', ''] },
          offers: 1
        }
      }
    ]);

    const myOffers = await Application.countDocuments({ student: req.user._id, status: 'selected' });
    const rank = topStudents.findIndex((s) => s.name === req.user.name) + 1;

    return res.json({
      success: true,
      wall: {
        placements,
        leaderboard: topStudents.map((s, i) => ({
          rank: i + 1,
          name: i === 0 || s.name === req.user.name ? s.name : shortName(s.name),
          branch: s.branch,
          offers: s.offers,
          isMe: s.name === req.user.name
        })),
        branches,
        myOffers,
        myRank: rank > 0 ? rank : null,
        placement: me
          ? { company: me.company?.name, role: me.job?.title, package: me.job?.package }
          : null
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/public/jobs  (marketing page: a taste of live openings, no auth)
exports.openJobs = async (req, res, next) => {
  try {
    const jobs = await Job.find({ status: 'open', deadline: { $gte: new Date() } })
      .populate('company', 'name')
      .sort({ package: -1 })
      .limit(6)
      .lean();

    return res.json({
      success: true,
      jobs: jobs.map((j) => ({
        title: j.title,
        company: j.company?.name || '',
        location: j.location,
        package: j.package,
        minCGPA: j.minCGPA,
        branches: j.eligibleBranches,
        deadline: j.deadline
      }))
    });
  } catch (err) {
    return next(err);
  }
};
