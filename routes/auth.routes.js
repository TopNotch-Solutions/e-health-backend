const router = require('express').Router();
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth');
const { authLimiter, fingerprintLimiter } = require('../middleware/rateLimiter');

router.post('/login', authLimiter, authController.login);
router.get('/login/fingerprint/candidates', fingerprintLimiter, authController.fingerprintCandidates);
router.post('/login/fingerprint', fingerprintLimiter, authController.loginFingerprint);
router.post('/refresh', authController.refresh);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);

module.exports = router;
