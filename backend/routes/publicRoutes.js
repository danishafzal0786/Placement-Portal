const express = require('express');
const rateLimit = require('express-rate-limit');
const c = require('../controllers/publicController');

const router = express.Router();

// public marketing data — light rate limit, no auth
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests' }
});

router.use(publicLimiter);

router.get('/overview', c.overview);
router.get('/jobs', c.openJobs);

module.exports = router;
