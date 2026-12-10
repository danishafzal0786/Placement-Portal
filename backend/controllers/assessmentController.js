const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const Job = require('../models/Job');
const User = require('../models/User');
const { logActivity } = require('../utils/activity');
const { notify } = require('../utils/notify');

const stripAnswers = (assessment) => {
  const obj = assessment.toObject ? assessment.toObject({ virtuals: true }) : { ...assessment };
  obj.questions = (obj.questions || []).map((q) => ({
    text: q.text,
    options: q.options,
    marks: q.marks
  }));
  delete obj.__v;
  return obj;
};

const validateQuestions = (questions) => {
  if (!Array.isArray(questions) || !questions.length) {
    return 'At least one question is required';
  }
  if (questions.length > 50) return 'A maximum of 50 questions is allowed';

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q.text || !String(q.text).trim()) return `Question ${i + 1} has no text`;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
      return `Question ${i + 1} needs between 2 and 6 options`;
    }
    if (q.options.some((o) => !String(o || '').trim())) {
      return `Question ${i + 1} has an empty option`;
    }
    const correct = Number(q.correctIndex);
    if (!Number.isInteger(correct) || correct < 0 || correct >= q.options.length) {
      return `Question ${i + 1} must have a valid correct option`;
    }
  }
  return null;
};

/* ================================ company ================================ */

// PUT /api/company/jobs/:id/assessment
exports.saveAssessment = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const { title, instructions, durationMinutes, passMark, questions, isActive } = req.body;

    const error = validateQuestions(questions);
    if (error) return res.status(400).json({ success: false, message: error });

    const payload = {
      job: job._id,
      company: req.user._id,
      title: title || `${job.title} · Screening test`,
      instructions: instructions || '',
      durationMinutes: Number(durationMinutes) || 20,
      passMark: Number(passMark) || 50,
      isActive: isActive === undefined ? true : Boolean(isActive),
      questions: questions.map((q) => ({
        text: String(q.text).trim(),
        options: q.options.map((o) => String(o).trim()),
        correctIndex: Number(q.correctIndex),
        marks: Number(q.marks) || 1
      }))
    };

    const assessment = await Assessment.findOneAndUpdate(
      { job: job._id },
      { $set: payload },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    job.assessmentRequired = true;
    await job.save();

    logActivity({
      actor: req.user,
      action: 'assessment.saved',
      entity: 'assessment',
      entityId: assessment._id,
      description: `${req.user.name} saved a screening test for ${job.title}`,
      req
    });

    return res.json({
      success: true,
      message: 'Screening test saved',
      assessment: { ...assessment.toObject({ virtuals: true }) }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/jobs/:id/assessment
exports.getAssessmentForCompany = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const assessment = await Assessment.findOne({ job: job._id });
    const attemptCount = assessment
      ? await AssessmentAttempt.countDocuments({ assessment: assessment._id, status: 'submitted' })
      : 0;

    return res.json({
      success: true,
      job: { _id: job._id, title: job.title, assessmentRequired: job.assessmentRequired },
      assessment: assessment ? assessment.toObject({ virtuals: true }) : null,
      attemptCount
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/company/jobs/:id/assessment
exports.deleteAssessment = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, company: req.user._id });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const assessment = await Assessment.findOne({ job: job._id });
    if (!assessment) return res.status(404).json({ success: false, message: 'No screening test for this job' });

    await AssessmentAttempt.deleteMany({ assessment: assessment._id });
    await assessment.deleteOne();

    job.assessmentRequired = false;
    await job.save();

    logActivity({
      actor: req.user,
      action: 'assessment.deleted',
      entity: 'assessment',
      entityId: assessment._id,
      description: `${req.user.name} removed the screening test for ${job.title}`,
      req
    });

    return res.json({ success: true, message: 'Screening test removed' });
  } catch (err) {
    return next(err);
  }
};

// GET /api/company/assessments/:id/results
exports.assessmentResults = async (req, res, next) => {
  try {
    const assessment = await Assessment.findOne({ _id: req.params.id, company: req.user._id });
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });

    const attempts = await AssessmentAttempt.find({ assessment: assessment._id, status: { $ne: 'in_progress' } })
      .populate('student', 'name email studentProfile')
      .sort({ percentage: -1 });

    const passed = attempts.filter((a) => a.passed).length;

    return res.json({
      success: true,
      assessment: {
        _id: assessment._id,
        title: assessment.title,
        passMark: assessment.passMark,
        durationMinutes: assessment.durationMinutes,
        totalMarks: assessment.totalMarks,
        questionCount: assessment.questions.length
      },
      summary: {
        attempts: attempts.length,
        passed,
        failed: attempts.length - passed,
        passRate: attempts.length ? Number(((passed / attempts.length) * 100).toFixed(1)) : 0
      },
      attempts
    });
  } catch (err) {
    return next(err);
  }
};

/* ================================ student ================================ */

// GET /api/student/jobs/:id/assessment
exports.getAssessmentForStudent = async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, status: 'open' });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });

    const assessment = await Assessment.findOne({ job: job._id, isActive: true });
    if (!assessment) {
      return res.json({ success: true, required: false, assessment: null, attempt: null });
    }

    const attempt = await AssessmentAttempt.findOne({
      assessment: assessment._id,
      student: req.user._id
    });

    return res.json({
      success: true,
      required: Boolean(job.assessmentRequired),
      assessment: stripAnswers(assessment),
      attempt: attempt
        ? {
            _id: attempt._id,
            status: attempt.status,
            score: attempt.score,
            totalMarks: attempt.totalMarks,
            percentage: attempt.percentage,
            passed: attempt.passed,
            expiresAt: attempt.expiresAt,
            submittedAt: attempt.submittedAt
          }
        : null
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/student/assessments/:id/start
exports.startAttempt = async (req, res, next) => {
  try {
    const assessment = await Assessment.findOne({ _id: req.params.id, isActive: true });
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not available' });

    const job = await Job.findById(assessment.job);
    if (!job || job.status !== 'open') {
      return res.status(400).json({ success: false, message: 'This job is no longer open' });
    }
    if (new Date(job.deadline).getTime() < Date.now()) {
      return res.status(400).json({ success: false, message: 'The application deadline has passed' });
    }

    let attempt = await AssessmentAttempt.findOne({
      assessment: assessment._id,
      student: req.user._id
    });

    if (attempt && attempt.status !== 'in_progress') {
      return res.status(400).json({
        success: false,
        message: 'You have already attempted this screening test',
        attempt
      });
    }

    if (!attempt) {
      attempt = await AssessmentAttempt.create({
        assessment: assessment._id,
        job: assessment.job,
        company: assessment.company,
        student: req.user._id,
        status: 'in_progress',
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + assessment.durationMinutes * 60 * 1000)
      });

      logActivity({
        actor: req.user,
        action: 'assessment.started',
        entity: 'assessment',
        entityId: assessment._id,
        description: `${req.user.name} started the screening test for ${job.title}`,
        req
      });
    }

    return res.json({
      success: true,
      attempt: {
        _id: attempt._id,
        status: attempt.status,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt
      },
      assessment: stripAnswers(assessment)
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ success: false, message: 'You already started this test' });
    }
    return next(err);
  }
};

// POST /api/student/assessments/:id/submit   { answers: [{ questionIndex, selectedIndex }] }
exports.submitAttempt = async (req, res, next) => {
  try {
    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) return res.status(404).json({ success: false, message: 'Assessment not found' });

    const attempt = await AssessmentAttempt.findOne({
      assessment: assessment._id,
      student: req.user._id
    });
    if (!attempt) {
      return res.status(400).json({ success: false, message: 'Start the test before submitting' });
    }
    if (attempt.status !== 'in_progress') {
      return res.status(400).json({ success: false, message: 'This attempt is already closed' });
    }

    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];
    const byIndex = new Map();
    answers.forEach((a) => {
      const idx = Number(a.questionIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < assessment.questions.length) {
        byIndex.set(idx, a.selectedIndex === null || a.selectedIndex === undefined ? null : Number(a.selectedIndex));
      }
    });

    let score = 0;
    let totalMarks = 0;
    const graded = assessment.questions.map((q, index) => {
      const marks = Number(q.marks) || 1;
      totalMarks += marks;
      const selected = byIndex.has(index) ? byIndex.get(index) : null;
      if (selected !== null && selected === q.correctIndex) score += marks;
      return { questionIndex: index, selectedIndex: selected };
    });

    const percentage = totalMarks ? Number(((score / totalMarks) * 100).toFixed(2)) : 0;
    const late = Date.now() > new Date(attempt.expiresAt).getTime() + 60 * 1000;

    attempt.answers = graded;
    attempt.score = score;
    attempt.totalMarks = totalMarks;
    attempt.percentage = percentage;
    attempt.passed = !late && percentage >= assessment.passMark;
    attempt.status = late ? 'expired' : 'submitted';
    attempt.submittedAt = new Date();
    await attempt.save();

    const student = await User.findById(req.user._id).select('name');

    logActivity({
      actor: req.user,
      action: 'assessment.submitted',
      entity: 'assessment',
      entityId: assessment._id,
      description: `${student?.name || 'A student'} scored ${percentage}% on ${assessment.title}`,
      req
    });

    notify({
      user: assessment.company,
      type: 'application',
      title: 'Screening test submitted',
      message: `${student?.name || 'A student'} scored ${percentage}% (${attempt.passed ? 'passed' : 'did not pass'}).`,
      link: '/company.html#assessments'
    });

    notify({
      user: req.user._id,
      type: 'status',
      title: attempt.passed ? 'Screening test cleared' : 'Screening test result',
      message: `You scored ${percentage}% (pass mark ${assessment.passMark}%). ${
        attempt.passed ? 'You can now apply for the job.' : 'You did not clear this screening test.'
      }`,
      link: '/student.html#jobs'
    });

    return res.json({
      success: true,
      message: attempt.passed ? 'You cleared the screening test' : 'Test submitted',
      result: {
        score: attempt.score,
        totalMarks: attempt.totalMarks,
        percentage: attempt.percentage,
        passed: attempt.passed,
        passMark: assessment.passMark,
        status: attempt.status
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/student/assessments
exports.myAssessments = async (req, res, next) => {
  try {
    const attempts = await AssessmentAttempt.find({ student: req.user._id })
      .populate('job', 'title location package deadline status')
      .populate('company', 'name')
      .populate('assessment', 'title passMark durationMinutes questions')
      .sort({ createdAt: -1 });

    const items = attempts.map((a) => ({
      _id: a._id,
      job: a.job,
      company: a.company,
      title: a.assessment?.title || 'Screening test',
      questionCount: a.assessment?.questions?.length || 0,
      status: a.status,
      score: a.score,
      totalMarks: a.totalMarks,
      percentage: a.percentage,
      passed: a.passed,
      passMark: a.assessment?.passMark,
      submittedAt: a.submittedAt,
      expiresAt: a.expiresAt
    }));

    return res.json({ success: true, count: items.length, assessments: items });
  } catch (err) {
    return next(err);
  }
};
