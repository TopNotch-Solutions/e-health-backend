'use strict';

const crypto = require('crypto');
const usbSdk = require('./usbSdk');
const { diagnoseUsb } = require('./usbDiagnostics');
const { TEMPLATE_SIZE, DEVICE_MODEL, MIN_QUALITY } = require('./constants');
const { decodeTemplate, toBase64 } = require('./templateCrypto');
const { isMatch, matchThreshold } = require('./matcher');
const { signMatch } = require('./matchProof');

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

/**
 * Compare a live probe against enrolled templates using the Hikvision SDK when
 * available (required for real DS-K1F820-F templates). Falls back to the
 * portable matcher only for mock/test drivers.
 */
async function matchProbe({ probeBase64, candidates = [] }) {
  return withLock(async () => {
    if (!Array.isArray(candidates) || candidates.length === 0) {
      const err = new Error('No enrolled fingerprints are available to match');
      err.statusCode = 400;
      throw err;
    }
    const probe = decodeTemplate(probeBase64);
    const normalized = candidates.map((c) => ({
      id: c.id || c.user_id,
      template: decodeTemplate(c.template),
    })).filter((c) => c.id);

    let matchedId = null;
    let method = 'sdk';

    if (nativeAvailable()) {
      for (const candidate of normalized) {
        const hit = nativeMatch(probe, candidate.template);
        if (hit === true) {
          matchedId = candidate.id;
          break;
        }
      }
      // Same-finger capture vs enroll should match via SDK. If nothing hits,
      // fall through to a clear failure (do not use Hamming on real templates).
    } else if (useMockDriver()) {
      method = 'mock';
      const threshold = matchThreshold();
      let best = null;
      for (const candidate of normalized) {
        if (!isMatch(probe, candidate.template, threshold)) continue;
        const { matchScore } = require('./matcher');
        const score = matchScore(probe, candidate.template);
        if (!best || score > best.score) best = { id: candidate.id, score };
      }
      matchedId = best?.id || null;
    } else {
      const err = new Error(
        'Hikvision FPModule_SDK.dll is required on this PC to match fingerprints. Start the agent where the DLL is installed.'
      );
      err.statusCode = 503;
      throw err;
    }

    if (!matchedId) {
      const err = new Error(
        `Fingerprint was not recognised against ${normalized.length} enrolled template(s). `
        + 'Use the same finger that was enrolled, or re-enroll that user in admin.'
      );
      err.statusCode = 401;
      throw err;
    }

    const timestamp = Date.now();
    const proof = signMatch({
      userId: matchedId,
      templateBase64: probeBase64,
      timestamp,
    });

    return {
      matched: true,
      method,
      ...proof,
    };
  });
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
  matchProbe,
  nativeMatch,
  nativeAvailable,
  getStatus,
  getStatusDetailed,
  mockEnabled,
  mockTemplateFromKey,
};
