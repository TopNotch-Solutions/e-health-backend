'use strict';

const router = require('express').Router();
const bloodRoomController = require('../controllers/bloodRoom.controller');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/rbac');
const { auditMiddleware } = require('../middleware/audit');

router.use(authenticate);

router.get('/tests', authorize('lab_request', 'read'), bloodRoomController.getTestCatalog);
router.get('/queue', authorize('lab_request', 'read'), bloodRoomController.getQueue);
router.get('/retention', authorize('lab_result', 'read'), bloodRoomController.listRetention);
router.get('/visit/:visitId', authorize('lab_result', 'read'), bloodRoomController.getByVisit);
router.get('/orders/:id', authorize('lab_request', 'read'), bloodRoomController.getById);

router.post(
  '/orders/:id/start',
  authorize('lab_request', 'update'),
  auditMiddleware('lab_request'),
  bloodRoomController.startOrder
);
router.post(
  '/orders/:id/collect',
  authorize('lab_request', 'update'),
  auditMiddleware('lab_request'),
  bloodRoomController.collectSample
);
router.post(
  '/orders/:id/reject',
  authorize('lab_request', 'update'),
  auditMiddleware('lab_request'),
  bloodRoomController.rejectSample
);
router.post(
  '/orders/:id/scan',
  authorize('lab_request', 'update'),
  auditMiddleware('lab_request'),
  bloodRoomController.scanBarcode
);
router.post(
  '/orders/:id/results',
  authorize('lab_result', 'create'),
  auditMiddleware('lab_result'),
  bloodRoomController.publishResults
);
router.post(
  '/samples/:id/dispose',
  authorize('lab_result', 'update'),
  auditMiddleware('lab_result'),
  bloodRoomController.disposeSample
);

module.exports = router;
