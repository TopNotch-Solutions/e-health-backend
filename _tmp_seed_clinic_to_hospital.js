'use strict';
require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const {
  sequelize, User, Patient, Visit, Consultation, ClinicHospitalTransfer, Referral,
} = require('./models');
const queueService = require('./services/queueService');
const { generatePatientNumber, generateVisitNumber } = require('./utils/idGenerator');

const CLINIC_ID = '371470eb-bfb5-411f-aca2-4a8aaf6c3ab0';
const HOSPITAL_ID = '10c2f19a-4f41-4191-95c9-c1f87ae5331d';

(async () => {
  const fo = await User.findOne({ where: { email: 'iyaloo@gmail.com' } });
  const clinicDoctor = await User.findOne({ where: { email: 'shangelao@gmail.com' } });
  const stamp = `${Date.now()}`.slice(-6);
  const t = await sequelize.transaction();
  try {
    const patient = await Patient.create({
      id: uuidv4(),
      patient_number: generatePatientNumber(),
      first_name: 'Helena',
      last_name: `Eu${stamp}`,
      sex: 'female',
      date_of_birth: '1988-06-11',
      payment_type: 'state',
      category: 'known',
      phone: `0813${stamp}`.slice(0, 10),
    }, { transaction: t });

    const clinicVisit = await Visit.create({
      id: uuidv4(),
      patient_id: patient.id,
      facility_id: CLINIC_ID,
      visit_number: generateVisitNumber(),
      visit_type: 'new',
      status: 'completed',
      current_department: null,
      created_by: fo.id,
      completed_at: new Date(),
    }, { transaction: t });

    await Consultation.create({
      id: uuidv4(),
      visit_id: clinicVisit.id,
      doctor_id: clinicDoctor.id,
      diagnosis: 'R50.9 — Fever, unspecified',
      notes: 'Clinic front office registered; referred to Central State Hospital Emergency Unit.',
    }, { transaction: t });

    const hospitalVisit = await Visit.create({
      id: uuidv4(),
      patient_id: patient.id,
      facility_id: HOSPITAL_ID,
      visit_number: generateVisitNumber(),
      visit_type: 'new',
      status: 'in_progress',
      current_department: 'hospital_emergency_unit',
      created_by: fo.id,
    }, { transaction: t });

    const referral = await Referral.create({
      id: uuidv4(),
      visit_id: clinicVisit.id,
      referred_by: clinicDoctor.id,
      referral_type: 'external_facility',
      reason: 'Fever workup — transfer to hospital emergency unit',
      destination: 'Central State Hospital',
      destination_facility_id: HOSPITAL_ID,
      destination_department: 'hospital_emergency_unit',
      status: 'accepted',
    }, { transaction: t });

    const transfer = await ClinicHospitalTransfer.create({
      id: uuidv4(),
      visit_id: clinicVisit.id,
      clinic_facility_id: CLINIC_ID,
      hospital_facility_id: HOSPITAL_ID,
      hospital_visit_id: hospitalVisit.id,
      destination_department: 'hospital_emergency_unit',
      referral_id: referral.id,
      transfer_status: 'delivered_to_department',
      transfer_reason: 'Fever workup — transfer to hospital emergency unit',
      planned_by: clinicDoctor.id,
      planned_at: new Date(),
      initiated_by: clinicDoctor.id,
      initiated_at: new Date(),
      delivered_to_department_at: new Date(),
      source_role: 'master_doctor',
    }, { transaction: t });

    await referral.update({ clinic_hospital_transfer_id: transfer.id }, { transaction: t });

    const entry = await queueService.pushToQueue({
      visit_id: hospitalVisit.id,
      department: 'hospital_emergency_unit',
      pushed_by: clinicDoctor.id,
      notes: 'Clinic referral — Emergency Unit',
      queue_kind: 'routed',
    }, t);

    await t.commit();
    console.log(JSON.stringify({
      patient: `${patient.first_name} ${patient.last_name}`,
      patient_number: patient.patient_number,
      clinic_visit_id: clinicVisit.id,
      hospital_visit_id: hospitalVisit.id,
      queue_entry_id: entry.id,
      transfer_id: transfer.id,
    }, null, 2));
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  } finally {
    await sequelize.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
