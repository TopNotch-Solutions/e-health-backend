'use strict';

const { Op } = require('sequelize');
const { Patient } = require('../models');

const NATIONAL_ID_LENGTH = 11;

function digitsOnly(value) {
  if (value == null || value === '') return null;
  const d = String(value).replace(/\D/g, '');
  return d || null;
}

function normalizeNationalId(value) {
  return digitsOnly(value);
}

function normalizePhone(value) {
  let d = digitsOnly(value);
  if (!d) return null;
  if (d.startsWith('264') && d.length > 9) d = d.slice(3);
  if (d.startsWith('0') && d.length > 9) d = d.slice(1);
  return d;
}

function formatPatientLabel(patient) {
  const num = patient.patient_number ? ` (${patient.patient_number})` : '';
  const name = [patient.first_name, patient.last_name].filter(Boolean).join(' ').trim();
  return name ? `${name}${num}` : patient.patient_number || 'existing record';
}

async function findByNationalId(idNumber, excludePatientId, transaction) {
  const normalized = normalizeNationalId(idNumber);
  if (!normalized) return null;

  const where = {
    id_number: { [Op.ne]: null },
    ...(excludePatientId ? { id: { [Op.ne]: excludePatientId } } : {}),
  };

  const rows = await Patient.findAll({
    where,
    attributes: ['id', 'patient_number', 'first_name', 'last_name', 'id_number'],
    transaction,
  });

  return rows.find((row) => normalizeNationalId(row.id_number) === normalized) || null;
}

async function findByPhone(phone, excludePatientId, transaction) {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;

  const where = {
    phone: { [Op.ne]: null },
    ...(excludePatientId ? { id: { [Op.ne]: excludePatientId } } : {}),
  };

  const rows = await Patient.findAll({
    where,
    attributes: ['id', 'patient_number', 'first_name', 'last_name', 'phone'],
    transaction,
  });

  return rows.find((row) => normalizePhone(row.phone) === normalized) || null;
}

/**
 * Reject registration/update when national ID or phone already belongs to another patient.
 */
async function assertUniquePatientIdentifiers(
  { id_number, phone, excludePatientId, checkPhone = true },
  transaction
) {
  const idMatch = await findByNationalId(id_number, excludePatientId, transaction);
  if (idMatch) {
    const err = new Error(
      `A patient with this national ID is already registered — ${formatPatientLabel(idMatch)}.`
    );
    err.statusCode = 409;
    throw err;
  }

  if (!checkPhone) return;

  const phoneMatch = await findByPhone(phone, excludePatientId, transaction);
  if (phoneMatch) {
    const err = new Error(
      `A patient with this phone number is already registered — ${formatPatientLabel(phoneMatch)}.`
    );
    err.statusCode = 409;
    throw err;
  }
}

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Digits 1–6 are YYMMDD. The century is not stored, so February 29 is
 * accepted when either 19YY or 20YY is a leap year (2000-02-29 stays valid;
 * 29 Feb in a non-leap year is rejected).
 */
function isValidNationalIdBirthDate(yymmdd) {
  if (!/^\d{6}$/.test(yymmdd)) return false;
  const yy = Number(yymmdd.slice(0, 2));
  const month = Number(yymmdd.slice(2, 4));
  const day = Number(yymmdd.slice(4, 6));
  if (month < 1 || month > 12 || day < 1) return false;
  if (month !== 2) return day <= DAYS_IN_MONTH[month];
  if (day <= 28) return true;
  if (day > 29) return false;
  return isLeapYear(1900 + yy) || isLeapYear(2000 + yy);
}

function invalidNationalId(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

/**
 * Namibian national ID (Identification Act 21 of 1996): YYMMDDSSSSC.
 * Digit 7 (sex / citizenship) is not restricted — 0 and 1 are common,
 * but residency series use other values.
 * Digit 11 is a check digit and is not used to reject the ID, so legacy
 * numbers and data-entry edge cases are not blocked by a strict checksum.
 */
function validateNationalIdForRegistration(idNumber, { required = true } = {}) {
  const normalized = normalizeNationalId(idNumber);
  if (!normalized) {
    if (!required) return null;
    throw invalidNationalId('National ID is required to register a new patient.');
  }
  if (normalized.length !== NATIONAL_ID_LENGTH) {
    throw invalidNationalId(`National ID must be exactly ${NATIONAL_ID_LENGTH} digits.`);
  }
  if (!isValidNationalIdBirthDate(normalized.slice(0, 6))) {
    throw invalidNationalId('National ID must start with a real birth date (YYMMDD).');
  }
  return normalized;
}

function validatePhoneForRegistration(phone, { required = true, label = 'Primary phone number' } = {}) {
  const normalized = normalizePhone(phone);
  if (!normalized) {
    if (!required) return null;
    const err = new Error(`${label} is required to register a new patient.`);
    err.statusCode = 400;
    throw err;
  }
  if (normalized.length < 7) {
    const err = new Error(`Enter a valid ${label.toLowerCase()}.`);
    err.statusCode = 400;
    throw err;
  }
  return normalized;
}

module.exports = {
  NATIONAL_ID_LENGTH,
  normalizeNationalId,
  normalizePhone,
  findByNationalId,
  findByPhone,
  assertUniquePatientIdentifiers,
  validateNationalIdForRegistration,
  validatePhoneForRegistration,
};
