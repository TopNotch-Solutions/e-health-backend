'use strict';

const router = require('express').Router();
const selfRegistrationController = require('../controllers/selfRegistration.controller');
const { selfRegistrationLimiter, selfRegistrationOtpLimiter } = require('../middleware/rateLimiter');

router.use(selfRegistrationLimiter);

router.post('/search', selfRegistrationController.search);
router.get('/search', selfRegistrationController.search);
router.post('/send-otp', selfRegistrationOtpLimiter, selfRegistrationController.sendOtp);
router.post('/verify-otp', selfRegistrationOtpLimiter, selfRegistrationController.verifyOtp);
router.post('/register', selfRegistrationController.register);

module.exports = router;
