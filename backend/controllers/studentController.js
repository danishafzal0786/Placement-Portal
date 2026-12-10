const fs = require('fs');
const path = require('path');
const Job = require('../models/Job');
const Application = require('../models/Application');
const User = require('../models/User');
const { checkEligibility } = require('../utils/eligibility');
const { getPaging, paged } = require('../utils/pagination');
const { logActivity } = require('../utils/activity');
const { notify } = require('../utils/notify');
const analytics = require('../services/analyticsService');
const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');

const PROFILE_FIELDS = ['rollNumber', 'branch', 'cgpa', 'backlogs', 'skills', 'resumeUrl', 'phone'];

const profileCompleteness = (profile = {}) => {
  const filled = PROFILE_FIELDS.filter((f) => {
    const v = profile[f];
    if (Array.isArray(v)) return v.length > 0;
    if (f === 'cgpa') return Number(v) > 0;
    return v !== undefined && v !== null && String(v).trim() !== '';
  });
  const missing = PROFILE_FIELDS.filter((f) => !filled.includes(f));
  return {
    percent: Math.round((filled.length / PROFILE_FIELDS.length) * 100),
    missing
  };
};

// GET /api/student/profile
exports.getProfile = async (req, res) => {
  res.json({
    success: true,
    profile: req.user.studentProfile,
    completeness: profileCompleteness(req.user.studentProfile),
    user: req.user.toPublic()
  });
};

// PUT /api/student/profile
exports.updateProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const p = user.studentProfile || {};

    const { rollNumber, branch, cgpa, backlogs, graduationYear, phone, skills } = req.body;
    if (rollNumber !== undefined) p.rollNumber = String(rollNumber).trim();
    if (branch !== undefined) p.branch = String(branch).trim();
    if (cgpa !== undefined) {
      const value = Number(cgpa);
      if (Number.isNaN(value) || value < 0 || value > 10) {
        return res.status(400).json({ success: false, message: 'CGPA must be between 0 and 10' });
      }
      p.cgpa = value;
    }
    if (backlogs !== undefined) {
      const value = Number(backlogs);
      if (Number.isNaN(value) || value < 0) {
        return res.status(400).json({ success: false, message: 'Backlogs cannot be negative' });
      }
      p.backlogs = value;
    }
    if (graduationYear !== undefined) p.graduationYear = Number(graduationYear) || null;
    if (phone !== undefined) p.phone = String(phone).trim();
    if (skills !== undefined) {
      p.skills = Array.isArray(skills)
        ? skills.map((s) => String(s).trim()).filter(Boolean)
        : String(skills)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }

    user.studentProfile = p;
    await user.save();

    logActivity({
      actor: user,
      action: 'student.profile_updated',
      entity: 'student',
      entityId: user._id,
      description: `${user.name} updated their profile`,
      req
    });

    return res.json({
      success: true,
      message: 'Profile updated',
      profile: user.studentProfile,
      completeness: profileCompleteness(user.studentProfile)
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/student/resume  (multipart, field name = resume)
exports.uploadResume = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please attach a PDF file in the "resume" field' });
    }
    const user = await User.findById(req.user._id);
    const oldResume = user.studentProfile.resumeUrl;

    user.studentProfile.resumeUrl = `/uploads/resumes/${req.file.filename}`;
    await user.save();

    if (oldResume) {
      const oldPath = path.join(__dirname, '..', oldResume.replace(/^\//, ''));
      fs.promises.unlink(oldPath).catch(() => {});
    }

    logActivity({
      actor: user,
      action: 'student.resume_uploaded',
      entity: 'student',
      entityId: user._id,
      description: `${user.name} uploaded a resume`,
      req
    });

    return res.json({
      success: true,
      message: 'Resume uploaded',
      resumeUrl: user.studentProfile.resumeUrl,
      completeness: profileCompleteness(user.studentProfile)
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/student/dashboard
exports.dashboard = async (req, res, next) => {
  try {
    const studentId = req.user._id;

    const [applications, funnel, openJobs, unread] = await Promise.all([
      Application.find({ student: studentId })
        .populate('job', 'title location package deadline status')
        .populate('company', 'name')
        .sort({ updatedAt: -1 })
        .limit(6)
        .lean(),
      analytics.funnel({ student: studentId }),
      Job.countDocuments({ status: 'open', deadline: { $gte: new Date() } }),
      require('../models/Notification').countDocuments({ user: studentId, read: false })
    ]);

    const upcomingInterviews = await Application.find({
      student: studentId,
      interviewDate: { $gte: new Date() }
    })
      .populate('job', 'title')
      .populate('company', 'name')
      .sort({ interviewDate: 1 })
      .limit(5)
      .lean();

    return res.json({
      success: true,
      dashboard: {
        stats: {
          applications: funnel.total,
          shortlisted: funnel.byStatus.shortlisted,
          selected: funnel.byStatus.selected,
          rejected: funnel.byStatus.rejected,
          interviews: upcomingInterviews.length,
          openJobs,
          unreadNotifications: unread
        },
        funnel,
        profileCompleteness: profileCompleteness(req.user.studentProfile),
        recentApplications: applications,
        upcomingInterviews
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/student/jobs?q=&branch=&minPackage=&sort=&page=&limit=&onlyEligible=
exports.listJobs = async (req, res, next) => {
  try {
    const { q, branch, minPackage, onlyEligible } = req.query;
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 10, maxLimit: 50 });

    const filter = { status: 'open' };
    if (q) {
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } }
      ];
    }
    if (branch) filter.eligibleBranches = { $in: [branch, new RegExp(`^${branch}$`, 'i')] };
    if (minPackage) filter.package = { $gte: Number(minPackage) };

    const jobs = await Job.find(filter)
      .populate('company', 'name companyProfile approvalStatus')
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Job.countDocuments(filter);

    const profile = req.user.studentProfile || {};
    const appliedIds = new Set(
      (await Application.find({ student: req.user._id }).select('job').lean()).map((a) => String(a.job))
    );

    // screening tests attached to these jobs (plus this student's attempts)
    const assessments = await Assessment.find({ job: { $in: jobs.map((j) => j._id) }, isActive: true }).lean();
    const attempts = await AssessmentAttempt.find({
      assessment: { $in: assessments.map((a) => a._id) },
      student: req.user._id
    }).lean();
    const assessmentByJob = new Map(assessments.map((a) => [String(a.job), a]));
    const attemptByAssessment = new Map(attempts.map((a) => [String(a.assessment), a]));

    let items = jobs.map((job) => {
      const result = checkEligibility(job, profile);
      const assessment = assessmentByJob.get(String(job._id));
      const attempt = assessment ? attemptByAssessment.get(String(assessment._id)) : null;

      const reasons = [...result.reasons];
      if (job.assessmentRequired && assessment && !attempt?.passed) {
        reasons.push(
          attempt
            ? 'You did not clear the screening test for this job'
            : 'Clear the online screening test before applying'
        );
      }

      return {
        ...job.toObject(),
        eligible: reasons.length === 0,
        reasons,
        alreadyApplied: appliedIds.has(String(job._id)),
        assessment: assessment
          ? {
              required: Boolean(job.assessmentRequired),
              assessmentId: assessment._id,
              passMark: assessment.passMark,
              durationMinutes: assessment.durationMinutes,
              questionCount: assessment.questions.length,
              attempt: attempt
                ? {
                    status: attempt.status,
                    percentage: attempt.percentage,
                    passed: attempt.passed
                  }
                : null
            }
          : null
      };
    });

    if (onlyEligible === 'true') items = items.filter((j) => j.eligible);

    const meta = paged({ items, total, page, limit }).meta;
    return res.json({ success: true, count: items.length, ...meta, jobs: items });
  } catch (err) {
    return next(err);
  }
};

// GET /api/student/jobs/:id
exports.getJob = async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id).populate('company', 'name companyProfile');
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const alreadyApplied = await Application.exists({ job: job._id, student: req.user._id });
    const eligibility = checkEligibility(job, req.user.studentProfile || {});

    const assessment = await Assessment.findOne({ job: job._id, isActive: true });
    const attempt = assessment
      ? await AssessmentAttempt.findOne({ assessment: assessment._id, student: req.user._id })
      : null;

    return res.json({
      success: true,
      job,
      eligibility,
      alreadyApplied: Boolean(alreadyApplied),
      assessment: assessment
        ? {
            required: Boolean(job.assessmentRequired),
            assessmentId: assessment._id,
            title: assessment.title,
            passMark: assessment.passMark,
            durationMinutes: assessment.durationMinutes,
            questionCount: assessment.questions.length,
            attempt: attempt
              ? {
                  status: attempt.status,
                  percentage: attempt.percentage,
                  passed: attempt.passed,
                  expiresAt: attempt.expiresAt
                }
              : null
          }
        : null
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/student/jobs/:id/apply
exports.applyToJob = async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id).populate('company', 'name');
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
    if (job.status !== 'open') {
      return res.status(400).json({ success: false, message: `This job is ${job.status}` });
    }

    const { eligible, reasons } = checkEligibility(job, req.user.studentProfile || {});
    if (!eligible) {
      return res.status(400).json({
        success: false,
        message: `You are not eligible for this job: ${reasons.join('; ')}`,
        reasons
      });
    }

    if (job.assessmentRequired) {
      const assessment = await Assessment.findOne({ job: job._id, isActive: true });
      if (assessment) {
        const attempt = await AssessmentAttempt.findOne({
          assessment: assessment._id,
          student: req.user._id
        });
        if (!attempt || !attempt.passed) {
          return res.status(400).json({
            success: false,
            message: attempt
              ? 'You did not clear the online screening test for this job'
              : 'Clear the online screening test before applying to this job',
            requiresAssessment: true,
            assessmentId: assessment._id
          });
        }
      }
    }

    const duplicate = await Application.findOne({ job: job._id, student: req.user._id });
    if (duplicate) {
      return res.status(400).json({ success: false, message: 'You have already applied to this job' });
    }

    const application = await Application.create({
      job: job._id,
      student: req.user._id,
      company: job.company._id,
      status: 'applied',
      statusHistory: [{ status: 'applied', by: req.user._id }]
    });

    logActivity({
      actor: req.user,
      action: 'application.created',
      entity: 'application',
      entityId: application._id,
      description: `${req.user.name} applied to ${job.title}`,
      req
    });

    notify({
      user: job.company._id,
      type: 'application',
      title: 'New application received',
      message: `${req.user.name} applied to ${job.title}.`,
      link: '/company.html#jobs',
      meta: { jobId: job._id, applicationId: application._id }
    });

    notify({
      user: req.user._id,
      type: 'application',
      title: 'Application submitted',
      message: `Your application for ${job.title} at ${job.company.name} was submitted.`,
      link: '/student.html#applications'
    });

    return res.status(201).json({ success: true, message: 'Application submitted', application });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ success: false, message: 'You have already applied to this job' });
    }
    return next(err);
  }
};

// GET /api/student/applications?status=
exports.myApplications = async (req, res, next) => {
  try {
    const filter = { student: req.user._id };
    if (req.query.status) filter.status = req.query.status;

    const applications = await Application.find(filter)
      .populate({ path: 'job', select: 'title location package deadline status jobType' })
      .populate({ path: 'company', select: 'name companyProfile' })
      .sort({ updatedAt: -1 });

    return res.json({ success: true, count: applications.length, applications });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/student/applications/:id  (withdraw while still 'applied')
exports.withdrawApplication = async (req, res, next) => {
  try {
    const application = await Application.findOne({ _id: req.params.id, student: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }
    if (application.status !== 'applied') {
      return res.status(400).json({
        success: false,
        message: `Cannot withdraw an application that is already ${application.status}`
      });
    }

    await application.deleteOne();

    logActivity({
      actor: req.user,
      action: 'application.withdrawn',
      entity: 'application',
      entityId: application._id,
      description: `${req.user.name} withdrew an application`,
      req
    });

    return res.json({ success: true, message: 'Application withdrawn' });
  } catch (err) {
    return next(err);
  }
};
