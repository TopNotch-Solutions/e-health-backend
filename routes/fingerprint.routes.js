'use strict';

const router = require('express').Router();
const fingerprintController = require('../controllers/fingerprint.controller');
const { authenticate } = require('../middleware/auth');
const { fingerprintLimiter } = require('../middleware/rateLimiter');

router.get('/status', fingerprintController.status);
router.post('/capture', fingerprintLimiter, fingerprintController.capture);
router.post('/enroll', authenticate, fingerprintController.enroll);

module.exports = router;
