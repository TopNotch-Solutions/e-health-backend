'use strict';

const { DEFAULT_MATCH_THRESHOLD } = require('./constants');

const POPCOUNT = new Uint8Array(256);
for (let i = 0; i < 256; i += 1) {
  let n = i;
  let bits = 0;
  while (n) {
    bits += n & 1;
    n >>= 1;
  }
  POPCOUNT[i] = bits;
}

function hammingBits(a, b) {
  const left = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const right = Buffer.isBuffer(b) ? b : Buffer.from(b);
  const n = Math.min(left.length, right.length);
  let bits = 0;
  for (let i = 0; i < n; i += 1) {
    bits += POPCOUNT[left[i] ^ right[i]];
  }
  bits += 8 * Math.abs(left.length - right.length);
  return bits;
}

function matchScore(a, b) {
  const left = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const right = Buffer.isBuffer(b) ? b : Buffer.from(b);
  const totalBits = Math.max(left.length, right.length, 1) * 8;
  const distance = hammingBits(left, right);
  return Math.round(100 * (1 - distance / totalBits));
}

function isMatch(a, b, threshold = DEFAULT_MATCH_THRESHOLD) {
  return matchScore(a, b) >= threshold;
}

function findBestMatch(probe, records, threshold = DEFAULT_MATCH_THRESHOLD) {
  let best = null;
  for (const record of records) {
    const score = matchScore(probe, record.template);
    if (score < threshold) continue;
    if (!best || score > best.score) {
      best = { id: record.id, score, user: record.user || null };
    }
  }
  return best;
}

function matchThreshold() {
  const raw = parseInt(process.env.FINGERPRINT_MATCH_THRESHOLD, 10);
  if (Number.isFinite(raw) && raw >= 50 && raw <= 99) return raw;
  return DEFAULT_MATCH_THRESHOLD;
}

module.exports = {
  hammingBits,
  matchScore,
  isMatch,
  findBestMatch,
  matchThreshold,
};
