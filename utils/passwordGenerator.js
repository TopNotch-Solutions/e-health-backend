'use strict';

const crypto = require('crypto');

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*';
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

function pick(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

/**
 * Strong 12-character password with uppercase, lowercase, digits, and symbols.
 * Ambiguous characters (0/O, 1/l/I) are excluded.
 */
function generateStrongPassword(length = 12) {
  const size = Math.max(12, Math.min(64, Number(length) || 12));
  const chars = [
    pick(UPPER),
    pick(LOWER),
    pick(DIGITS),
    pick(SYMBOLS),
  ];
  while (chars.length < size) {
    chars.push(pick(ALL));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

module.exports = {
  generateStrongPassword,
};
