'use strict';

const crypto = require('crypto');

const MAX_AGE_MS = 2 * 60 * 1000;

function matchSecret() {
  return (
    process.env.FINGERPRINT_MATCH_SECRET
    || process.env.FINGERPRINT_ENCRYPTION_KEY
    || process.env.JWT_SECRET
    || 'e-health-fingerprint-match-dev'
  );
}

function probeHash(templateBase64) {
  return crypto.createHash('sha256').update(String(templateBase64 || ''), 'utf8').digest('hex');
}

function signMatch({ userId, templateBase64, timestamp }) {
  const ts = String(timestamp);
  const payload = `${userId}.${ts}.${probeHash(templateBase64)}`;
  const token = crypto.createHmac('sha256', matchSecret()).update(payload).digest('hex');
  return { match_token: token, timestamp: Number(timestamp), user_id: userId };
}

function verifyMatchProof({ userId, templateBase64, matchToken, timestamp }) {
  if (!userId || !templateBase64 || !matchToken || !timestamp) {
    const err = new Error('Fingerprint match proof is incomplete');
    err.statusCode = 400;
    throw err;
  }
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) {
    const err = new Error('Invalid fingerprint match timestamp');
    err.statusCode = 400;
    throw err;
  }
  if (Math.abs(Date.now() - ts) > MAX_AGE_MS) {
    const err = new Error('Fingerprint match expired. Scan again.');
    err.statusCode = 401;
    throw err;
  }
  const expected = signMatch({ userId, templateBase64, timestamp: ts }).match_token;
  const a = Buffer.from(String(matchToken));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    const err = new Error(
      'Fingerprint match proof was rejected. Ensure FINGERPRINT_MATCH_SECRET (or JWT_SECRET) is identical on the fingerprint agent and the API server.'
    );
    err.statusCode = 401;
    throw err;
  }
  return true;
}

module.exports = {
  signMatch,
  verifyMatchProof,
  probeHash,
  matchSecret,
};
