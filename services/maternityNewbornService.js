'use strict';

const { v4: uuidv4 } = require('uuid');
const {
  Patient,
  Visit,
  MaternityEpisode,
  MaternityNewborn,
  MaternityNicuRecord,
} = require('../models');
const { generatePatientNumber } = require('../utils/idGenerator');
const { MATERNITY_DEPARTMENTS, departmentLabel } = require('../config/maternityConfig');

const NEWBORN_REGISTER_DEPARTMENTS = new Set([
  MATERNITY_DEPARTMENTS.ANW,
  MATERNITY_DEPARTMENTS.PNW,
  MATERNITY_DEPARTMENTS.ICU,
  MATERNITY_DEPARTMENTS.NICU,
]);

const PATIENT_ATTRS = ['id', 'patient_number', 'first_name', 'last_name', 'sex', 'date_of_birth', 'phone'];

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function patientName(row) {
  if (!row) return null;
  return [row.first_name, row.last_name].filter(Boolean).join(' ').trim() || null;
}

function serializeNewborn(row) {
  const json = row.toJSON ? row.toJSON() : row;
  const child = json.child || null;
  const mother = json.mother || null;
  return {
    id: json.id,
    mother_patient_id: json.mother_patient_id,
    child_patient_id: json.child_patient_id,
    mother_visit_id: json.mother_visit_id,
    episode_id: json.episode_id,
    registered_from: json.registered_from,
    registered_from_label: departmentLabel(json.registered_from),
    date_time_of_birth: json.date_time_of_birth,
    sex: json.sex,
    given_name: json.given_name,
    birth_weight_grams: json.birth_weight_grams,
    gestation_weeks: json.gestation_weeks,
    delivery_type: json.delivery_type,
    notes: json.notes,
    created_at: json.created_at,
    child: child
      ? {
        id: child.id,
        patient_number: child.patient_number,
        first_name: child.first_name,
        last_name: child.last_name,
        name: patientName(child),
        sex: child.sex,
        date_of_birth: child.date_of_birth,
      }
      : null,
    mother: mother
      ? {
        id: mother.id,
        patient_number: mother.patient_number,
        first_name: mother.first_name,
        last_name: mother.last_name,
        name: patientName(mother),
        sex: mother.sex,
        date_of_birth: mother.date_of_birth,
        phone: mother.phone || null,
      }
      : null,
  };
}

const NEWBORN_INCLUDES = [
  { association: 'child', attributes: PATIENT_ATTRS },
  { association: 'mother', attributes: PATIENT_ATTRS },
];

async function listNewbornsForMother(motherPatientId, transaction) {
  const rows = await MaternityNewborn.findAll({
    where: { mother_patient_id: motherPatientId },
    include: NEWBORN_INCLUDES,
    order: [['date_time_of_birth', 'ASC'], ['created_at', 'ASC']],
    transaction,
  });
  return rows.map(serializeNewborn);
}

async function findMotherLinkForChild(childPatientId, transaction) {
  const row = await MaternityNewborn.findOne({
    where: { child_patient_id: childPatientId },
    include: NEWBORN_INCLUDES,
    order: [['created_at', 'ASC']],
    transaction,
  });
  return row ? serializeNewborn(row) : null;
}

async function getFamilyForPatient(patientId) {
  const patient = await Patient.findByPk(patientId, {
    attributes: [...PATIENT_ATTRS, 'mother_patient_id'],
  });
  if (!patient) throw httpError('Patient not found', 404);

  const newborns = await listNewbornsForMother(patientId);
  let mother = null;
  if (patient.mother_patient_id) {
    const motherRow = await Patient.findByPk(patient.mother_patient_id, { attributes: PATIENT_ATTRS });
    if (motherRow) {
      mother = {
        id: motherRow.id,
        patient_number: motherRow.patient_number,
        first_name: motherRow.first_name,
        last_name: motherRow.last_name,
        name: patientName(motherRow),
        sex: motherRow.sex,
        date_of_birth: motherRow.date_of_birth,
        phone: motherRow.phone || null,
      };
    }
  }
  if (!mother) {
    const link = await findMotherLinkForChild(patientId);
    mother = link?.mother || null;
  }

  return {
    patient_id: patientId,
    is_newborn: Boolean(mother) && newborns.length === 0,
    mother,
    newborns,
  };
}

function parseBirthDate(value) {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) throw httpError('Date and time of birth is invalid');
  return dt;
}

function parseOptionalInt(value, label) {
  if (value == null || value === '') return null;
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n < 0) throw httpError(`${label} must be a positive number`);
  return n;
}

async function registerLinkedNewborn({
  visitId,
  department,
  userId,
  payload = {},
  nicuClinical = null,
  transaction,
}) {
  if (!NEWBORN_REGISTER_DEPARTMENTS.has(department)) {
    throw httpError('Newborns can only be registered from ANW, PNW, maternity ICU, or NICU');
  }

  const {
    date_time_of_birth,
    sex,
    name,
    given_name,
    gestation_weeks,
    birth_weight_grams,
    delivery_type,
    notes,
  } = payload;

  if (!date_time_of_birth) throw httpError('Date and time of birth is required');
  if (!sex || !['male', 'female', 'other'].includes(sex)) {
    throw httpError('Sex is required');
  }

  const visit = await Visit.findByPk(visitId, {
    include: [{ association: 'patient', required: true }],
    transaction,
  });
  if (!visit) throw httpError('Visit not found', 404);

  const mother = visit.patient;
  const birthAt = parseBirthDate(date_time_of_birth);
  const givenName = String(given_name || name || '').trim() || null;
  const gestation = parseOptionalInt(gestation_weeks, 'Gestation');
  const weight = parseOptionalInt(birth_weight_grams, 'Birth weight');

  const existing = await MaternityNewborn.count({
    where: { mother_patient_id: mother.id },
    transaction,
  });
  const firstName = givenName || (existing === 0 ? 'Baby' : `Baby ${existing + 1}`);
  const lastName = mother.last_name || 'Newborn';
  const motherDisplayName = patientName(mother) || 'Mother';

  const childPatient = await Patient.create({
    id: uuidv4(),
    patient_number: generatePatientNumber(),
    category: 'known',
    payment_type: mother.payment_type || 'state',
    first_name: firstName,
    last_name: lastName,
    sex,
    date_of_birth: birthAt.toISOString().slice(0, 10),
    mother_patient_id: mother.id,
    emergency_contact_name: motherDisplayName.slice(0, 100),
    emergency_contact_phone: mother.phone || null,
  }, { transaction });

  const episode = await MaternityEpisode.findOne({
    where: { visit_id: visitId },
    transaction,
  });

  const link = await MaternityNewborn.create({
    id: uuidv4(),
    mother_patient_id: mother.id,
    child_patient_id: childPatient.id,
    mother_visit_id: visitId,
    episode_id: episode?.id || null,
    registered_from: department,
    date_time_of_birth: birthAt,
    sex,
    given_name: givenName,
    birth_weight_grams: weight,
    gestation_weeks: gestation,
    delivery_type: String(delivery_type || '').trim() || null,
    notes: String(notes || '').trim() || null,
    recorded_by: userId,
  }, { transaction });

  let nicuRecord = null;
  if (department === MATERNITY_DEPARTMENTS.NICU || nicuClinical) {
    nicuRecord = await MaternityNicuRecord.create({
      id: uuidv4(),
      mother_patient_id: mother.id,
      mother_visit_id: visitId,
      child_patient_id: childPatient.id,
      date_time_of_birth: birthAt,
      sex,
      name: givenName,
      gestation_weeks: gestation,
      clinical_status: nicuClinical?.clinical_status || null,
      apgar_matrix: nicuClinical?.apgar_matrix || null,
      recorded_by: userId,
    }, { transaction });
  }

  const created = await MaternityNewborn.findByPk(link.id, {
    include: NEWBORN_INCLUDES,
    transaction,
  });

  return {
    newborn: serializeNewborn(created),
    child_patient: childPatient,
    nicu_record: nicuRecord,
  };
}

module.exports = {
  NEWBORN_REGISTER_DEPARTMENTS,
  httpError,
  serializeNewborn,
  listNewbornsForMother,
  getFamilyForPatient,
  registerLinkedNewborn,
};
