const express = require('express');
const c = require('../controllers/messageController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('student', 'company'));

router.get('/threads', c.threads);
router.get('/unread', c.unread);
router.get('/application/:id', c.conversation);
router.post('/application/:id', c.send);

module.exports = router;
