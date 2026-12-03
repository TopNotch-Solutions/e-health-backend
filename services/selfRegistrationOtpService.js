'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { validatePhoneForRegistration } = require('./patientDuplicateService');
const { sendConnectSms } = require('../utils/connectSMS');

/** phone -> { code, expiresAt, attempts } */
const otpStore = new Map();

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const REG_TOKEN_TTL = '30m';
const PURPOSE = 'self_registration';

function generateOtp() {
  return String(crypto.randomInt(100000, 999999));
}

function smsConfigured() {
  return Boolean(process.env.SMS_API_URL && process.env.SMS_API_USERNAME);
}

async function sendRegistrationOtp(phone) {
  const normalized = validatePhoneForRegistration(phone, { label: 'cell phone number' });
  const code = generateOtp();
  otpStore.set(normalized, {
    code,
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });

  const message = `E-Health: Your registration code is ${code}. It expires in 10 minutes. Do not share this code.`;
  const smsEnabled = smsConfigured();

  if (smsEnabled) {
    try {
      await sendConnectSms(normalized, message);
    } catch (err) {
      otpStore.delete(normalized);
      console.error('Self-registration SMS send failed:', err.message, err.cause || '');
      const sendErr = new Error(err.message || 'Failed to send OTP SMS.');
      sendErr.statusCode = err.statusCode || 502;
      throw sendErr;
    }
  } else {
    console.warn(`[self-registration] SMS not configured. OTP for ${normalized}: ${code}`);
  }

  const payload = {
    phone: normalized,
    expires_in_seconds: Math.floor(OTP_TTL_MS / 1000),
    message: smsEnabled ? `OTP sent to ${normalized}` : `OTP generated for ${normalized}`,
  };

  if (!smsEnabled && process.env.NODE_ENV !== 'production') {
    payload.dev_otp = code;
  }

  return payload;
}

function verifyRegistrationOtp(phone, otp) {
  const normalized = validatePhoneForRegistration(phone, { label: 'cell phone number' });
  const code = String(otp || '').trim();
  if (!code) {
    const err = new Error('Enter the 6-digit OTP sent to your phone.');
    err.statusCode = 400;
    throw err;
  }

  const entry = otpStore.get(normalized);
  if (!entry) {
    const err = new Error('No OTP was sent for this number. Send an OTP first.');
    err.statusCode = 400;
    throw err;
  }
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(normalized);
    const err = new Error('OTP has expired. Please send a new one.');
    err.statusCode = 400;
    throw err;
  }
  entry.attempts += 1;
  if (entry.attempts > MAX_ATTEMPTS) {
    otpStore.delete(normalized);
    const err = new Error('Too many incorrect OTP attempts. Please send a new one.');
    err.statusCode = 400;
    throw err;
  }
  if (entry.code !== code) {
    const err = new Error('Incorrect OTP. Please try again.');
    err.statusCode = 400;
    throw err;
  }

  otpStore.delete(normalized);

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    const err = new Error('Server is missing JWT configuration.');
    err.statusCode = 500;
    throw err;
  }

  const registration_token = jwt.sign(
    { purpose: PURPOSE, phone: normalized },
    secret,
    { expiresIn: REG_TOKEN_TTL }
  );

  return {
    verified: true,
    phone: normalized,
    registration_token,
    expires_in: REG_TOKEN_TTL,
  };
}

function assertRegistrationToken(token) {
  if (!token) {
    const err = new Error('Phone verification is required before registration.');
    err.statusCode = 401;
    throw err;
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.purpose !== PURPOSE || !decoded.phone) {
      throw new Error('invalid');
    }
    return decoded;
  } catch {
    const err = new Error('Your verification has expired. Please verify your phone again.');
    err.statusCode = 401;
    throw err;
  }
}

module.exports = {
  sendRegistrationOtp,
  verifyRegistrationOtp,
  assertRegistrationToken,
};
