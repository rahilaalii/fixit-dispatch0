const router = require('express').Router();
const a = require('../controllers/automationController');
const apiKey = require('../middleware/apiKey');

router.use(apiKey); // every route here needs the x-api-key header
router.get('/meta', a.meta);
router.post('/jobs', a.createJob);
router.get('/jobs/:id', a.getJob);
router.patch('/jobs/:id/urgency', a.setUrgency);
router.get('/expired', a.expired);
router.post('/jobs/:id/reassign', a.reassign);

module.exports = router;
