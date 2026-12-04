'use strict';

const { v4: uuidv4 } = require('uuid');
const { Patient, sequelize } = require('../models');
const { generatePatientNumber } = require('../utils/idGenerator');
const { success, created, error } = require('../utils/response');
const {
  findByNationalId,
  assertUniquePatientIdentifiers,
  validateNationalIdForRegistration,
  validatePhoneForRegistration,
} = require('../services/patientDuplicateService');
const {
  sendRegistrationOtp,
  verifyRegistrationOtp,
  assertRegistrationToken,
} = require('../services/selfRegistrationOtpService');

function isProfileComplete(patient) {
  const row = patient.toJSON ? patient.toJSON() : patient;
  return Boolean(
    row.first_name &&
      row.last_name &&
      row.sex &&
      row.date_of_birth &&
      row.id_number &&
      row.phone &&
      row.category !== 'unknown'
  );
}

function maskId(idNumber) {
  const id = String(idNumber || '');
  if (id.length < 8) return id || null;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

function serializePublicPatient(patient) {
  const json = patient.toJSON ? patient.toJSON() : patient;
  return {
    first_name: json.first_name,
    last_name: json.last_name,
    patient_number: json.patient_number,
    date_of_birth: json.date_of_birth,
    sex: json.sex,
    id_number_masked: maskId(json.id_number),
    payment_type: json.payment_type,
    profile_complete: isProfileComplete(patient),
  };
}

function mapSex(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'f' || raw === 'female') return 'female';
  if (raw === 'm' || raw === 'male') return 'male';
  if (raw === 'x' || raw === 'other') return 'other';
  return null;
}

function buildAddress({ address, city, region }) {
  const parts = [address, city, region].map((part) => String(part || '').trim()).filter(Boolean);
  return parts.join(', ') || null;
}

function parseDob(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const err = new Error('Date of birth must be in YYYY-MM-DD format.');
    err.statusCode = 400;
    throw err;
  }
  const date = new Date(`${raw}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    const err = new Error('Enter a valid date of birth.');
    err.statusCode = 400;
    throw err;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date > today) {
    const err = new Error('Date of birth cannot be in the future.');
    err.statusCode = 400;
    throw err;
  }
  return raw;
}

exports.search = async (req, res) => {
  try {
    const { Op } = require('sequelize');
    const idNumber = String(req.body?.id_number || req.query.id_number || '').trim();
    const dateOfBirthRaw = String(req.body?.date_of_birth || req.query.date_of_birth || '').trim();
    const name = String(req.body?.name || req.query.name || '').trim();

    if (!idNumber && !(dateOfBirthRaw && name)) {
      return error(res, 'Provide either id_number, or both date_of_birth and name', 400);
    }

    if (idNumber && (dateOfBirthRaw || name)) {
      return error(res, 'Provide either id_number, or both date_of_birth and name — not mixed', 400);
    }

    if (idNumber) {
      const idError = (() => {
        try {
          validateNationalIdForRegistration(idNumber);
          return null;
        } catch (err) {
          return err;
        }
      })();
      if (idError) return error(res, idError.message, idError.statusCode || 400);

      const normalized = idNumber.replace(/\D/g, '');
      const match = await findByNationalId(normalized);
      return success(res, { exists: Boolean(match) });
    }

    let dateOfBirth;
    try {
      dateOfBirth = parseDob(dateOfBirthRaw);
    } catch (err) {
      return error(res, err.message, err.statusCode || 400);
    }

    if (name.length < 2) {
      return error(res, 'Enter your full legal name.', 400);
    }

    const parts = name.split(/\s+/).filter(Boolean);
    const conditions = [{ date_of_birth: dateOfBirth }];

    if (parts.length >= 2) {
      conditions.push(
        { first_name: { [Op.like]: `%${parts[0]}%` } },
        { last_name: { [Op.like]: `%${parts.slice(1).join(' ')}%` } }
      );
    } else {
      conditions.push({
        [Op.or]: [
          { first_name: { [Op.like]: `%${name}%` } },
          { last_name: { [Op.like]: `%${name}%` } },
        ],
      });
    }

    const match = await Patient.findOne({
      where: { [Op.and]: conditions },
      attributes: ['id'],
    });

    return success(res, { exists: Boolean(match) });
  } catch (err) {
    console.error('Self-registration check error:', err);
    return error(res, 'Failed to check patient records', 500);
  }
};

exports.sendOtp = async (req, res) => {
  try {
    const result = await sendRegistrationOtp(req.body?.phone);
    return success(res, result, result.message);
  } catch (err) {
    const status = err.statusCode || 400;
    return error(res, err.message || 'Failed to send OTP', status);
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const result = verifyRegistrationOtp(req.body?.phone, req.body?.otp);
    return success(res, result, 'Phone verified');
  } catch (err) {
    const status = err.statusCode || 400;
    return error(res, err.message || 'Failed to verify OTP', status);
  }
};

exports.register = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const tokenPayload = assertRegistrationToken(
      req.body?.registration_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    );

    const {
      first_name,
      last_name,
      sex,
      date_of_birth,
      id_number,
      address,
      city,
      region,
      payment_type,
      emergency_contact_name,
      emergency_contact_phone,
    } = req.body;

    if (!String(first_name || '').trim() || !String(last_name || '').trim()) {
      if (!t.finished) await t.rollback();
      return error(res, 'First name and last name are required.', 400);
    }

    const mappedSex = mapSex(sex);
    if (!mappedSex) {
      if (!t.finished) await t.rollback();
      return error(res, 'Select a valid sex.', 400);
    }

    const dob = parseDob(date_of_birth);
    if (!dob) {
      if (!t.finished) await t.rollback();
      return error(res, 'Date of birth is required.', 400);
    }

    const normalizedIdNumber = validateNationalIdForRegistration(id_number);
    const normalizedPhone = tokenPayload.phone;
    const normalizedEmergencyName = String(emergency_contact_name || '').trim();
    if (!normalizedEmergencyName) {
      if (!t.finished) await t.rollback();
      return error(res, 'Next of kin full name is required to register a new patient.', 400);
    }
    const normalizedEmergencyPhone = validatePhoneForRegistration(emergency_contact_phone, {
      label: 'Emergency phone number',
    });

    await assertUniquePatientIdentifiers(
      { id_number: normalizedIdNumber, phone: normalizedPhone, checkPhone: false },
      t
    );

    const composedAddress = buildAddress({ address, city, region });

    const patient = await Patient.create({
      id: uuidv4(),
      patient_number: generatePatientNumber(),
      category: 'known',
      payment_type: payment_type === 'private' ? 'private' : 'state',
      is_emergency: false,
      first_name: String(first_name).trim(),
      last_name: String(last_name).trim(),
      sex: mappedSex,
      date_of_birth: dob,
      id_number: normalizedIdNumber,
      phone: normalizedPhone,
      address: composedAddress,
      emergency_contact_name: normalizedEmergencyName,
      emergency_contact_phone: normalizedEmergencyPhone,
    }, { transaction: t });

    await t.commit();

    return created(
      res,
      { patient: serializePublicPatient(patient) },
      'Patient registered successfully'
    );
  } catch (err) {
    if (!t.finished) await t.rollback();
    console.error('Self-registration error:', err);
    const status = err.statusCode || (err.message?.includes('already registered') ? 409 : 500);
    if (status === 409) {
      return error(
        res,
        'A patient record already exists with these details. Please visit front office for assistance.',
        409
      );
    }
    return error(res, err.message || 'Failed to register patient', status);
  }
};
