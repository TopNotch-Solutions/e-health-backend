'use strict';

/**
 * Namibian mobile numbers:
 * - local: 10 digits starting with 0 (e.g. 0812345678)
 * - E.164: 12 digits starting with 264 (e.g. +264812345678)
 * Domestic subscriber number is 9 digits after the trunk/country prefix,
 * with mobile prefixes such as 81 and 85.
 */
const MOBILE_PREFIXES = new Set(['60', '81', '82', '83', '85']);

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function nationalSubscriber(digits) {
  if (digits.startsWith('264') && digits.length === 12) return digits.slice(3);
  if (digits.startsWith('0') && digits.length === 10) return digits.slice(1);
  return null;
}

function isValidNamibiaMobileDigits(digits) {
  const subscriber = nationalSubscriber(digits);
  if (!subscriber || subscriber.length !== 9) return false;
  return MOBILE_PREFIXES.has(subscriber.slice(0, 2));
}

/**
 * Normalize to local 0XXXXXXXXX form used by ConnectSMS.
 * Throws an Error with statusCode 400 when invalid.
 */
function validateNamibiaMobile(phone, { label = 'phone number', required = true } = {}) {
  const digits = digitsOnly(phone);
  if (!digits) {
    if (!required) return null;
    const err = new Error(`Enter a valid Namibian ${label} (e.g. 0812345678 or +264812345678).`);
    err.statusCode = 400;
    throw err;
  }

  if (!isValidNamibiaMobileDigits(digits)) {
    const err = new Error(
      `Enter a valid Namibian ${label}: 10 digits starting with 0, or +264… (12 digits). `
      + 'Mobile prefixes include 81 and 85.'
    );
    err.statusCode = 400;
    throw err;
  }

  const subscriber = nationalSubscriber(digits);
  return `0${subscriber}`;
}

function formatNamibiaMobileDisplay(phone) {
  const normalized = validateNamibiaMobile(phone, { required: false });
  if (!normalized) return '';
  return `+264${normalized.slice(1)}`;
}

module.exports = {
  MOBILE_PREFIXES,
  digitsOnly,
  isValidNamibiaMobileDigits,
  validateNamibiaMobile,
  formatNamibiaMobileDisplay,
};
