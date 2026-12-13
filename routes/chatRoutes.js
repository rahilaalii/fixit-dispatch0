const router = require('express').Router();
const { chat } = require('../controllers/chatController');
const rateLimit = require('../middleware/rateLimit');

// 20 messages per 10 minutes per visitor (protects our free AI quota)
router.post('/', rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: 'You are sending messages too fast. Please wait a few minutes.' }), chat);

module.exports = router;
