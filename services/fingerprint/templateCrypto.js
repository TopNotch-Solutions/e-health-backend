'use strict';

const crypto = require('crypto');
const { MIN_TEMPLATE_SIZE, MAX_TEMPLATE_SIZE } = require('./constants');

const PREFIX = 'v1';

function encryptionKey() {
  const explicit = process.env.FINGERPRINT_ENCRYPTION_KEY;
  const secret = explicit || process.env.JWT_SECRET || 'e-health-fingerprint-dev-key';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function decodeTemplate(input) {
  if (Buffer.isBuffer(input)) {
    return validateLength(input);
  }
  if (typeof input !== 'string' || !input.trim()) {
    const err = new Error('Fingerprint template is required');
    err.statusCode = 400;
    throw err;
  }
  const trimmed = input.trim();
  const buf = Buffer.from(trimmed, 'base64');
  if (!buf.length) {
    const err = new Error('Fingerprint template is not valid base64');
    err.statusCode = 400;
    throw err;
  }
  return validateLength(buf);
}

function validateLength(buf) {
  if (buf.length < MIN_TEMPLATE_SIZE || buf.length > MAX_TEMPLATE_SIZE) {
    const err = new Error(
      `Fingerprint template must be ${MIN_TEMPLATE_SIZE}–${MAX_TEMPLATE_SIZE} bytes`
    );
    err.statusCode = 400;
    throw err;
  }
  return buf;
}

function encryptTemplate(buf) {
  const key = encryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(buf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

function decryptTemplate(payload) {
  if (Buffer.isBuffer(payload)) {
    return validateLength(payload);
  }
  if (typeof payload !== 'string' || !payload) {
    const err = new Error('Stored fingerprint is missing');
    err.statusCode = 500;
    throw err;
  }
  if (!payload.startsWith(`${PREFIX}:`)) {
    return decodeTemplate(payload);
  }
  const parts = payload.split(':');
  if (parts.length !== 4) {
    const err = new Error('Stored fingerprint is corrupt');
    err.statusCode = 500;
    throw err;
  }
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const encrypted = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  const buf = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return validateLength(buf);
}

function toBase64(buf) {
  return Buffer.from(buf).toString('base64');
}

module.exports = {
  decodeTemplate,
  encryptTemplate,
  decryptTemplate,
  toBase64,
};
