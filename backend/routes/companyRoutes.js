const express = require('express');
const c = require('../controllers/companyController');
const a = require('../controllers/assessmentController');
const { protect, authorize, requireApprovedCompany } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('company'));

router.get('/dashboard', c.dashboard);
router.get('/stats', c.companyStats);

// a pending company can still see its own (empty) job list, but cannot post
router.get('/jobs', c.myJobs);
router.post('/jobs', requireApprovedCompany, c.createJob);
router.put('/jobs/:id', requireApprovedCompany, c.updateJob);
router.delete('/jobs/:id', requireApprovedCompany, c.removeJob);

router.get('/jobs/:id/applicants', requireApprovedCompany, c.jobApplicants);

// online screening tests
router.get('/jobs/:id/assessment', a.getAssessmentForCompany);
router.put('/jobs/:id/assessment', requireApprovedCompany, a.saveAssessment);
router.delete('/jobs/:id/assessment', requireApprovedCompany, a.deleteAssessment);
router.get('/assessments/:id/results', a.assessmentResults);

// interviews (video / in person / phone)
router.get('/meeting-providers', c.meetingProviders);
router.get('/interviews', c.listInterviews);
router.patch('/applications/:id/interview', requireApprovedCompany, c.scheduleInterview);
router.delete('/applications/:id/interview', requireApprovedCompany, c.cancelInterview);
router.patch('/applications/bulk', requireApprovedCompany, c.bulkUpdateStatus);
router.patch('/applications/:id', requireApprovedCompany, c.updateApplicationStatus);

module.exports = router;
