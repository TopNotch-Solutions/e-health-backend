'use strict';

const TEMPLATE_SIZE = 512;
const MIN_TEMPLATE_SIZE = 256;
const MAX_TEMPLATE_SIZE = 768;
const DEFAULT_MATCH_THRESHOLD = 78;
const MIN_QUALITY = 40;
const SECURITY_LEVEL = 3;
const AGENT_PORT = parseInt(process.env.FINGERPRINT_AGENT_PORT, 10) || 17341;
const DEVICE_MODEL = 'DS-K1F820-F';

const FP_SUCCESS = 0;
const FP_CONNECTION_ERR = 1;
const FP_TIMEOUT = 2;
const FP_ENROLL_FAIL = 3;
const FP_PARAM_ERR = 4;
const FP_INIT_ERR = 5;
const FP_MATCH_FAIL = 6;

const FP_ERROR_MESSAGES = {
  [FP_SUCCESS]: 'OK',
  [FP_CONNECTION_ERR]: 'Fingerprint scanner is not connected',
  [FP_TIMEOUT]: 'Fingerprint capture timed out. Place the finger firmly on the scanner and try again.',
  [FP_ENROLL_FAIL]: 'Fingerprint enrollment failed. Lift and rest the same finger, then try again.',
  [FP_PARAM_ERR]: 'Invalid fingerprint scanner parameter',
  [FP_INIT_ERR]: 'Fingerprint SDK is not initialized',
  [FP_MATCH_FAIL]: 'Fingerprints do not match',
};

module.exports = {
  TEMPLATE_SIZE,
  MIN_TEMPLATE_SIZE,
  MAX_TEMPLATE_SIZE,
  DEFAULT_MATCH_THRESHOLD,
  MIN_QUALITY,
  SECURITY_LEVEL,
  AGENT_PORT,
  DEVICE_MODEL,
  FP_SUCCESS,
  FP_CONNECTION_ERR,
  FP_TIMEOUT,
  FP_ENROLL_FAIL,
  FP_PARAM_ERR,
  FP_INIT_ERR,
  FP_MATCH_FAIL,
  FP_ERROR_MESSAGES,
};
