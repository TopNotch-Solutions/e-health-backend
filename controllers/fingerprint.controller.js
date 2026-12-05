'use strict';

const { success, error } = require('../utils/response');
const device = require('../services/fingerprint/device');

exports.status = async (req, res) => {
  try {
    return success(res, device.getStatus(), 'Fingerprint device status');
  } catch (err) {
    return error(res, err.message || 'Failed to read fingerprint device status', 500);
  }
};

function allowServerCapture() {
  return device.mockEnabled() || process.env.FINGERPRINT_ALLOW_REMOTE_CAPTURE === '1';
}

exports.capture = async (req, res) => {
  try {
    if (!allowServerCapture()) {
      return error(
        res,
        'Start the local fingerprint agent on this Windows PC to capture from the DS-K1F820-F scanner.',
        503
      );
    }
    const result = await device.capture({ mockKey: req.body?.mock_key });
    return success(res, {
      template: result.template_base64,
      quality: result.quality,
      model: result.model,
      device: result.device,
      driver: result.driver,
    }, 'Fingerprint captured');
  } catch (err) {
    return error(res, err.message || 'Fingerprint capture failed', err.statusCode || 400);
  }
};

exports.enroll = async (req, res) => {
  try {
    if (!allowServerCapture()) {
      return error(
        res,
        'Start the local fingerprint agent on this Windows PC to enroll from the DS-K1F820-F scanner.',
        503
      );
    }
    const result = await device.enroll({ mockKey: req.body?.mock_key });
    return success(res, {
      template: result.template_base64,
      quality: result.quality,
      model: result.model,
      device: result.device,
      driver: result.driver,
      collectTimes: result.collectTimes,
    }, 'Fingerprint enrolled from scanner');
  } catch (err) {
    return error(res, err.message || 'Fingerprint enrollment failed', err.statusCode || 400);
  }
};
