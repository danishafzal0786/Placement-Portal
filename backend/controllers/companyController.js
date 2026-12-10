const Job = require('../models/Job');
const Application = require('../models/Application');
const Notification = require('../models/Notification');
const { getPaging, paged } = require('../utils/pagination');
const { logActivity } = require('../utils/activity');
const { notify } = require('../utils/notify');
const analytics = require('../services/analyticsService');
const meetingService = require('../services/meetingService');

const ALLOWED_STATUS = ['applied', 'shortlisted', 'rejected', 'selected'];

const STATUS_LABEL = {
  applied: 'received',
  shortlisted: 'shortlisted',
  rejected: 'not selected',
  selected: 'selected'
};

// GET /api/company/dashboard
exports.dashboard = async (req, res, next) => {
  try {
    const companyId = req.user._id;

    const [jobs, funnel, recentApplicants, upcoming, unread, topJobs] = await Promise.all([
      Job.find({ company: companyId }).sort({ createdAt: -1 }).lean(),
      analytics.funnel({ company: companyId }),
      Application.find({ company: companyId })
        .populate('student', 'name email studentProfile')
        .populate('job', 'title')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      Application.find({ company: companyId, interviewDate: { $gte: new Date() } })
        .populate('student', 'name')
        .populate('job', 'title')
        .sort({ interviewDate: 1 })
        .limit(5)
        .lean(),
      Notification.countDocuments({ user: companyId, read: false }),
      Job.aggregate([
        { $match: { company: companyId } },
        {
          $lookup: {
            from: Application.collection.name,
            localField: '_id',
            foreignField: 'job',
            as: 'apps'
          }
        },
        {
          $project: {
            title: 1,
            status: 1,
            deadline: 1,
            openings: 1,
            applicants: { $size: '$apps' },
            selected: {
              $size: {
                $filter: { input: '$apps', as: 'a', cond: { $eq: ['$$a.status', 'selected'] } }
              }
            }
          }
        },
        { $sort: { applicants: -1 } },
        { $limit: 5 }
      ])
    ]);

    const openJobs = jobs.filter((j) => j.status === 'open').length;
    const expiredJobs = jobs.filter((j) => j.status === 'open' && new Date(j.deadline) < new Date()).length;

    return res.json({
      success: true,
      dashboard: {
        stats: {
          jobs: jobs.length,
          openJobs,
          expiredJobs,
          applications: funnel.total,
          shortlisted: funnel.byStatus.shortlisted,
          selected: funnel.byStatus.selected,
          interviews: upcoming.length,
          unreadNotifications: unread
        },
        funnel,
        recentApplicants,
        upcomingInterviews: upcoming,
        topJobs
      }
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/company/jobs
exports.createJob = async (req, res, next) => {
  try {
    const {
      title,
      description,
      location,
      jobType,
      package: pkg,
      openings,
      minCGPA,
      maxBacklogs,
      eligibleBranches,
      deadline
    } = req.body;

    if (!title || !deadline) {
      return res.status(400).json({ success: false, message: 'Title and deadline are required' });
    }
    if (new Date(deadline).getTime() < Date.now()) {
      return res.status(400).json({ success: false, message: 'Deadline must be in the future' });
    }
    if (minCGPA !== undefined && (Number(minCGPA) < 0 || Number(minCGPA) > 10)) {
      return res.status(400).json({ success: false, message: 'Minimum CGPA must be between 0 and 10' });
    }

    const job = await Job.create({
      company: req.user._id,
      title,
      description: description || '',
      location: location || '',
      jobType: jobType || 'Full-time',
      package: Number(pkg) || 0,
      openings: Number(openings) || 1,
      minCGPA: Number(minCGPA) || 0,
      maxBacklogs: Number(maxBacklogs) || 0,
      eligibleBranches: Array.isArray(eligibleBranches)
        ? eligibleBranches
        : String(eligibleBranches || '')
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean),
      deadline: new Date(deadline)
    });

    logActivity({
      actor: req.user,
      action: 'job.created',
      entity: 'job',
      entityId: job._id,
      description: `${req.user.name} posted ${title}`,
      req
    });

    return res.status(201).json({ success: true, message: 'Job posted', job });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/jobs?page=&limit=&status=
exports.myJobs = async (req, res, next) => {
  try {
    const { page, limit, skip, sort } = getPaging(req.query, { defaultLimit: 10, maxLimit: 50 });
    const filter = { company: req.user._id };
    if (req.query.status) filter.status = req.query.status;

    const jobs = await Job.find(filter).sort(sort).skip(skip).limit(limit);
    const total = await Job.countDocuments(filter);

    const counts = await Application.aggregate([
      { $match: { company: req.user._id } },
      {
        $group: {
          _id: '$job',
          applicants: { $sum: 1 },
          shortlisted: { $sum: { $cond: [{ $eq: ['$status', 'shortlisted'] }, 1, 0] } },
          selected: { $sum: { $cond: [{ $eq: ['$status', 'selected'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } }
        }
      }
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c]));

    const items = jobs.map((job) => {
      const stat = map.get(String(job._id)) || { applicants: 0, shortlisted: 0, selected: 0, rejected: 0 };
      return {
        ...job.toObject(),
        applicants: stat.applicants,
        shortlisted: stat.shortlisted,
        selected: stat.selected,
        rejected: stat.rejected
      };
    });

    const meta = paged({ items, total, page, limit }).meta;
    return res.json({ success: true, count: items.length, ...meta, jobs: items });
  } catch (err) {
    return next(err);
  }
};

// PUT /api/company/jobs/:id
exports.updateJob = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const fields = [
      'title',
      'description',
      'location',
      'jobType',
      'package',
      'openings',
      'minCGPA',
      'maxBacklogs',
      'deadline',
      'status'
    ];
    fields.forEach((f) => {
      if (req.body[f] !== undefined) job[f] = req.body[f];
    });
    if (req.body.eligibleBranches !== undefined) {
      job.eligibleBranches = Array.isArray(req.body.eligibleBranches)
        ? req.body.eligibleBranches
        : String(req.body.eligibleBranches)
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean);
    }

    await job.save();

    logActivity({
      actor: req.user,
      action: 'job.updated',
      entity: 'job',
      entityId: job._id,
      description: `${req.user.name} updated ${job.title}`,
      req
    });

    return res.json({ success: true, message: 'Job updated', job });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/company/jobs/:id  (soft delete)
exports.removeJob = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    job.status = 'removed';
    await job.save();

    logActivity({
      actor: req.user,
      action: 'job.removed',
      entity: 'job',
      entityId: job._id,
      description: `${req.user.name} removed ${job.title}`,
      req
    });

    return res.json({ success: true, message: 'Job removed from the portal' });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/jobs/:id/applicants?status=
exports.jobApplicants = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const filter = { job: job._id };
    if (req.query.status) filter.status = req.query.status;

    const applications = await Application.find(filter)
      .populate('student', 'name email studentProfile')
      .sort({ createdAt: -1 });

    const grouped = ALLOWED_STATUS.reduce((acc, s) => {
      acc[s] = applications.filter((a) => a.status === s);
      return acc;
    }, {});

    return res.json({ success: true, job, count: applications.length, grouped, applications });
  } catch (err) {
    return next(err);
  }
};

const applyStatusChange = async (application, { status, interviewDate, note }, actor) => {
  const changes = [];

  if (status && status !== application.status) {
    changes.push(`${application.status} → ${status}`);
    application.status = status;
    application.statusHistory.push({ status, by: actor._id });
  }
  if (interviewDate !== undefined) {
    application.interviewDate = interviewDate ? new Date(interviewDate) : null;
  }
  if (note !== undefined) application.note = note;

  await application.save();
  return changes;
};

// PATCH /api/company/applications/:id
exports.updateApplicationStatus = async (req, res, next) => {
  try {
    const { status, interviewDate, note } = req.body;
    if (status && !ALLOWED_STATUS.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${ALLOWED_STATUS.join(', ')}`
      });
    }

    const application = await Application.findOne({ _id: req.params.id, company: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found for your company' });
    }

    const changes = await applyStatusChange(application, { status, interviewDate, note }, req.user);

    const populated = await Application.findById(application._id)
      .populate('student', 'name email studentProfile')
      .populate('job', 'title');

    if (changes.length) {
      logActivity({
        actor: req.user,
        action: 'application.status_changed',
        entity: 'application',
        entityId: application._id,
        description: `${req.user.name} changed status: ${changes.join(', ')}`,
        req
      });

      notify({
        user: application.student,
        type: status === 'selected' ? 'status' : 'status',
        title: `Application ${STATUS_LABEL[application.status] || application.status}`,
        message: `Your application for ${populated.job?.title || 'a role'} at ${req.user.name} is now ${
          STATUS_LABEL[application.status] || application.status
        }.${application.interviewDate ? ` Interview: ${new Date(application.interviewDate).toLocaleString('en-IN')}.` : ''}`,
        link: '/student.html#applications',
        meta: { applicationId: application._id }
      });
    }

    return res.json({ success: true, message: 'Applicant updated', application: populated });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/company/applications/bulk   { ids: [...], status }
exports.bulkUpdateStatus = async (req, res, next) => {
  try {
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ success: false, message: 'ids must be a non-empty array' });
    }
    if (!ALLOWED_STATUS.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${ALLOWED_STATUS.join(', ')}`
      });
    }

    const applications = await Application.find({ _id: { $in: ids }, company: req.user._id });
    let updated = 0;

    for (const application of applications) {
      // eslint-disable-next-line no-await-in-loop
      const changes = await applyStatusChange(application, { status }, req.user);
      if (changes.length) {
        updated += 1;
        // eslint-disable-next-line no-await-in-loop
        await notify({
          user: application.student,
          type: 'status',
          title: `Application ${STATUS_LABEL[status] || status}`,
          message: `Your application status was updated to ${STATUS_LABEL[status] || status} by ${req.user.name}.`,
          link: '/student.html#applications'
        });
      }
    }

    logActivity({
      actor: req.user,
      action: 'application.bulk_status_changed',
      entity: 'application',
      description: `${req.user.name} bulk-updated ${updated} application(s) to ${status}`,
      req
    });

    return res.json({ success: true, message: `${updated} application(s) updated`, updated });
  } catch (err) {
    return next(err);
  }
};


/* ---------------------------- interviews ---------------------------- */

const INTERVIEW_MODES = ['video', 'in_person', 'phone'];

// GET /api/company/meeting-providers
exports.meetingProviders = async (req, res) => {
  res.json({ success: true, providers: meetingService.availability() });
};

// PATCH /api/company/applications/:id/interview
exports.scheduleInterview = async (req, res, next) => {
  try {
    const { mode, scheduledAt, durationMinutes, meetingLink, provider, location, notes, timezone } = req.body;

    const chosenMode = mode || 'video';
    if (!INTERVIEW_MODES.includes(chosenMode)) {
      return res.status(400).json({ success: false, message: `Mode must be one of: ${INTERVIEW_MODES.join(', ')}` });
    }
    if (!scheduledAt || Number.isNaN(new Date(scheduledAt).getTime())) {
      return res.status(400).json({ success: false, message: 'A valid interview date and time is required' });
    }

    const application = await Application.findOne({ _id: req.params.id, company: req.user._id })
      .populate('job', 'title')
      .populate('student', 'name email');
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found for your company' });
    }

    let link = meetingLink ? String(meetingLink).trim() : '';
    let meetingProvider = link ? meetingService.detectProvider(link) : 'none';
    let meetingId = '';
    let meetingPasscode = '';
    let createdBy = 'manual';

    // Video interview without a pasted link -> ask the provider to create the meeting
    if (chosenMode === 'video' && !link) {
      const wanted = String(provider || meetingService.availability().defaultProvider || 'jitsi').toLowerCase();
      const topic = `Interview · ${application.job?.title || 'Campus placement'} · ${application.student?.name || ''}`.trim();

      const created = await meetingService.createMeeting({
        provider: wanted,
        seed: String(application._id),
        topic,
        description: `Campus placement interview with ${req.user.name}`,
        startsAt: new Date(scheduledAt),
        durationMinutes: Number(durationMinutes) || 30,
        timezone: timezone || 'Asia/Kolkata',
        attendees: [application.student?.email].filter(Boolean)
      });

      if (!created.ok) {
        return res.status(400).json({
          success: false,
          message: created.error || 'Could not create the meeting link',
          hint: 'Paste a Zoom / Google Meet link manually, or configure the provider credentials on the server.'
        });
      }

      link = created.meetingLink;
      meetingProvider = created.provider;
      meetingId = created.meetingId || '';
      meetingPasscode = created.meetingPasscode || '';
      createdBy = 'api';
    }

    if (chosenMode === 'video' && !link) {
      return res.status(400).json({
        success: false,
        message: 'A meeting link is required for a video interview'
      });
    }

    // cancel a previously created meeting if this is a reschedule with a new provider
    if (
      application.interview?.meetingId &&
      application.interview?.meetingProvider !== 'custom' &&
      application.interview?.meetingProvider !== 'none' &&
      (application.interview.meetingId !== meetingId || application.interview.meetingProvider !== meetingProvider)
    ) {
      await meetingService.cancelMeeting({
        provider: application.interview.meetingProvider,
        meetingId: application.interview.meetingId
      });
    }

    application.interview = {
      mode: chosenMode,
      scheduledAt: new Date(scheduledAt),
      durationMinutes: Number(durationMinutes) || 30,
      meetingProvider,
      meetingLink: link,
      meetingId,
      meetingPasscode,
      location: location ? String(location).trim() : '',
      status: 'scheduled',
      notes: notes ? String(notes).trim() : ''
    };
    application.interviewDate = application.interview.scheduledAt;

    if (application.status === 'applied') {
      application.status = 'shortlisted';
      application.statusHistory.push({ status: 'shortlisted', by: req.user._id });
    }

    await application.save();

    logActivity({
      actor: req.user,
      action: 'interview.scheduled',
      entity: 'application',
      entityId: application._id,
      description: `${req.user.name} scheduled a ${chosenMode} interview (${
        meetingProvider === 'none' ? 'no link' : meetingProvider
      }) for ${application.student?.name || 'a candidate'}`,
      req
    });

    const providerLabel =
      meetingProvider === 'google_meet'
        ? 'Google Meet'
        : meetingProvider === 'zoom'
        ? 'Zoom'
        : meetingProvider === 'jitsi'
        ? 'video call'
        : 'video call';

    notify({
      user: application.student._id,
      type: 'interview',
      title: `${chosenMode === 'video' ? providerLabel : 'Interview'} scheduled`,
      message: `${application.job?.title || 'Interview'} with ${req.user.name} on ${new Date(
        application.interview.scheduledAt
      ).toLocaleString('en-IN')}${link ? ` · Join: ${link}` : ''}`,
      link: '/student.html#applications',
      meta: { applicationId: application._id, meetingLink: link, provider: meetingProvider }
    });

    return res.json({
      success: true,
      message: 'Interview scheduled',
      createdBy,
      application
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/company/applications/:id/interview
exports.cancelInterview = async (req, res, next) => {
  try {
    const application = await Application.findOne({ _id: req.params.id, company: req.user._id });
    if (!application) {
      return res.status(404).json({ success: false, message: 'Application not found for your company' });
    }

    if (application.interview?.meetingId) {
      await meetingService.cancelMeeting({
        provider: application.interview.meetingProvider,
        meetingId: application.interview.meetingId
      });
    }

    application.interview = {
      mode: application.interview?.mode || 'video',
      scheduledAt: null,
      durationMinutes: application.interview?.durationMinutes || 30,
      meetingProvider: 'none',
      meetingLink: '',
      meetingId: '',
      meetingPasscode: '',
      location: '',
      status: 'cancelled',
      notes: application.interview?.notes || ''
    };
    application.interviewDate = null;
    await application.save();

    logActivity({
      actor: req.user,
      action: 'interview.cancelled',
      entity: 'application',
      entityId: application._id,
      description: `${req.user.name} cancelled an interview`,
      req
    });

    notify({
      user: application.student,
      type: 'interview',
      title: 'Interview cancelled',
      message: `Your interview with ${req.user.name} was cancelled. The company will contact you with new dates.`,
      link: '/student.html#applications'
    });

    return res.json({ success: true, message: 'Interview cancelled', application });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/interviews?from=&to=
exports.listInterviews = async (req, res, next) => {
  try {
    const filter = {
      company: req.user._id,
      'interview.status': 'scheduled'
    };
    if (req.query.from || req.query.to) {
      filter['interview.scheduledAt'] = {};
      if (req.query.from) filter['interview.scheduledAt'].$gte = new Date(req.query.from);
      if (req.query.to) filter['interview.scheduledAt'].$lte = new Date(req.query.to);
    }

    const interviews = await Application.find(filter)
      .populate('student', 'name email studentProfile')
      .populate('job', 'title')
      .sort({ 'interview.scheduledAt': 1 });

    return res.json({ success: true, count: interviews.length, interviews });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/stats
exports.companyStats = async (req, res, next) => {
  try {
    const [jobs, funnel] = await Promise.all([
      Job.countDocuments({ company: req.user._id }),
      analytics.funnel({ company: req.user._id })
    ]);

    return res.json({
      success: true,
      stats: {
        jobs,
        totalApplications: funnel.total,
        byStatus: Object.entries(funnel.byStatus).map(([status, count]) => ({ status, count })),
        conversionRate: funnel.conversionRate
      }
    });
  } catch (err) {
    return next(err);
  }
};
