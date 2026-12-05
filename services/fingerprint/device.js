'use strict';

const crypto = require('crypto');
const usbSdk = require('./usbSdk');
const { diagnoseUsb } = require('./usbDiagnostics');
const { TEMPLATE_SIZE, DEVICE_MODEL, MIN_QUALITY } = require('./constants');
const { toBase64 } = require('./templateCrypto');

let lock = Promise.resolve();
const MOCK_STORE = new Map();

function mockEnabled() {
  return process.env.FINGERPRINT_MOCK === '1' || process.env.NODE_ENV === 'test';
}

function mockTemplateFromKey(key) {
  const seed = String(key || process.env.FINGERPRINT_MOCK_KEY || 'demo-finger');
  const hash = crypto.createHash('sha512').update(seed).digest();
  const template = Buffer.alloc(TEMPLATE_SIZE);
  for (let i = 0; i < TEMPLATE_SIZE; i += 1) {
    template[i] = hash[i % hash.length] ^ ((i * 31 + seed.length) & 0xff);
  }
  return template;
}

function withLock(fn) {
  const run = lock.then(fn, fn);
  lock = run.then(() => undefined, () => undefined);
  return run;
}

function mockResult(mode, mockKey) {
  const template = mockTemplateFromKey(mockKey);
  MOCK_STORE.set(mockKey || 'default', template);
  return {
    template,
    template_base64: toBase64(template),
    quality: 88,
    collectTimes: mode === 'enroll' ? 3 : 1,
    model: DEVICE_MODEL,
    device: `${DEVICE_MODEL} mock`,
    sdk: 'mock',
    driver: 'mock',
  };
}

function useMockDriver(mockKey) {
  if (process.env.FINGERPRINT_FORCE_DEVICE === '1') return false;
  return mockEnabled() || Boolean(mockKey);
}

async function enroll({ mockKey } = {}) {
  return withLock(async () => {
    if (useMockDriver(mockKey)) {
      return mockResult('enroll', mockKey);
    }
    const result = usbSdk.enrollTemplate({ collectTimes: 3, timeoutSec: 25 });
    if (result.quality < MIN_QUALITY) {
      const err = new Error(
        `Fingerprint quality is too low (${result.quality}). Place the finger in the centre of the scanner and try again.`
      );
      err.statusCode = 400;
      throw err;
    }
    return {
      ...result,
      template_base64: toBase64(result.template),
      driver: 'usb',
    };
  });
}

async function capture({ mockKey } = {}) {
  return withLock(async () => {
    if (useMockDriver(mockKey)) {
      return mockResult('capture', mockKey);
    }
    const result = usbSdk.captureTemplate({ timeoutSec: 20 });
    return {
      ...result,
      template_base64: toBase64(result.template),
      driver: 'usb',
    };
  });
}

function nativeAvailable() {
  return usbSdk.isLoaded();
}

function nativeMatch(left, right) {
  if (!nativeAvailable()) return null;
  try {
    return usbSdk.matchTemplates(left, right);
  } catch {
    return null;
  }
}

function getStatus() {
  if (useMockDriver()) {
    return {
      available: true,
      driver: 'mock',
      model: DEVICE_MODEL,
      mock: true,
      message: 'Mock fingerprint driver is active (no scanner required).',
    };
  }
  return {
    ...usbSdk.getStatus(),
    mock: false,
  };
}

async function getStatusDetailed() {
  const status = getStatus();
  if (status.available || status.mock) {
    return status;
  }
  const usb = await diagnoseUsb();
  return {
    ...status,
    usb,
    message: usb.hints?.[0] || status.error,
  };
}

module.exports = {
  enroll,
  capture,
  nativeMatch,
  nativeAvailable,
  getStatus,
  getStatusDetailed,
  mockEnabled,
  mockTemplateFromKey,
};
