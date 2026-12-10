const express = require('express');
const c = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// the whole admin surface is placement-cell only
router.use(protect, authorize('admin'));

router.get('/dashboard', c.dashboard);
router.get('/stats', c.stats);

router.get('/companies', c.listCompanies);
router.get('/companies/:id', c.companyDetail);
router.patch('/companies/:id/approval', c.setCompanyApproval);

router.get('/students', c.listStudents);

router.patch('/users/:id/active', c.setUserActive);
router.delete('/users/:id', c.deleteUser);

router.get('/applications', c.listApplications);
router.get('/jobs', c.listJobs);
router.get('/activity', c.activityFeed);

router.get('/reports/branch-wise', c.branchWiseReport);
router.get('/reports/company-wise', c.companyWiseReport);
router.get('/reports/placed.csv', c.buildCsv);

module.exports = router;
