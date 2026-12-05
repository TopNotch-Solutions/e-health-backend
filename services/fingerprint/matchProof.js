'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { decodeTemplate, toBase64 } = require('./templateCrypto');

const MAX_AGE_MS = 10 * 60 * 1000;

const SECRET_FILE = path.resolve(__dirname, '../../config/fingerprint-match.secret');

let cached = null;

function readSecretFile() {
  const candidates = [
    process.env.FINGERPRINT_MATCH_SECRET_FILE,
    SECRET_FILE,
  ].filter(Boolean);

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8');
      const line = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
      if (line) {
        return { secret: line, source: `file:${path.basename(filePath)}` };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Shared HMAC secret for agent ↔ API match proofs.
 * Prefer config/fingerprint-match.secret (desk agents), else JWT_SECRET (API).
 */
function matchSecretInfo() {
  if (cached) return cached;

  const fromFile = readSecretFile();
  if (fromFile) {
    cached = fromFile;
    return cached;
  }

  if (process.env.JWT_SECRET) {
    cached = { secret: process.env.JWT_SECRET, source: 'JWT_SECRET' };
    return cached;
  }

  const err = new Error(
    'Fingerprint match secret missing. Create backend/config/fingerprint-match.secret '
    + '(copy from fingerprint-match.secret.example) or set JWT_SECRET. '
    + 'The value must match the API server.'
  );
  err.statusCode = 500;
  throw err;
}

function matchSecret() {
  return matchSecretInfo().secret;
}

function matchSecretSource() {
  return matchSecretInfo().source;
}

/** Clear cache (tests / after writing the secret file). */
function resetMatchSecretCache() {
  cached = null;
}

/** Stable form so agent and API hash the same bytes even if base64 padding differs. */
function canonicalTemplateBase64(templateBase64) {
  return toBase64(decodeTemplate(templateBase64));
}

function probeHash(templateBase64) {
  // Hash the canonical base64 string (utf8) so this stays compatible with the
  // API verify path already deployed on api-health.
  const canonical = canonicalTemplateBase64(templateBase64);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function signMatch({ userId, templateBase64, timestamp }) {
  const uid = String(userId);
  const canonical = canonicalTemplateBase64(templateBase64);
  const ts = String(timestamp);
  const payload = `${uid}.${ts}.${probeHash(canonical)}`;
  const token = crypto.createHmac('sha256', matchSecret()).update(payload).digest('hex');
  return {
    match_token: token,
    timestamp: Number(timestamp),
    user_id: uid,
    template: canonical,
  };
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
      'Fingerprint match proof was rejected. Ensure config/fingerprint-match.secret '
      + '(or JWT_SECRET) is identical on the fingerprint agent and the API server.'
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
  matchSecretSource,
  resetMatchSecretCache,
  canonicalTemplateBase64,
  SECRET_FILE,
};
