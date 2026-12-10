const express = require('express');
const c = require('../controllers/studentController');
const a = require('../controllers/assessmentController');
const wall = require('../controllers/publicController');
const { protect, authorize } = require('../middleware/auth');
const { uploadResume } = require('../middleware/upload');

const router = express.Router();

// every route here is for students only
router.use(protect, authorize('student'));

router.get('/dashboard', c.dashboard);
router.get('/wall', wall.wall);

router.get('/profile', c.getProfile);
router.put('/profile', c.updateProfile);
router.post('/resume', uploadResume, c.uploadResume);

router.get('/jobs', c.listJobs);
router.get('/jobs/:id', c.getJob);
router.get('/jobs/:id/assessment', a.getAssessmentForStudent);
router.post('/jobs/:id/apply', c.applyToJob);

// online screening tests
router.get('/assessments', a.myAssessments);
router.post('/assessments/:id/start', a.startAttempt);
router.post('/assessments/:id/submit', a.submitAttempt);

router.get('/applications', c.myApplications);
router.delete('/applications/:id', c.withdrawApplication);

module.exports = router;
