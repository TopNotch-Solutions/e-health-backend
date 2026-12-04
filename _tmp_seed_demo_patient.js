'use strict';
require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const {
  sequelize, User, Patient, Visit, Consultation, Bill, BillItem,
} = require('./models');
const queueService = require('./services/queueService');
const bloodRoomService = require('./services/bloodRoomService');
const billingChargeService = require('./services/billingChargeService');

const CLINIC_ID = '371470eb-bfb5-411f-aca2-4a8aaf6c3ab0';

(async () => {
  const fo = await User.findOne({ where: { email: 'iyaloo@gmail.com' } });
  const doctor = await User.findOne({ where: { email: 'shangelao@gmail.com' } });
  const stamp = `${Date.now()}`.slice(-6);
  const t = await sequelize.transaction();
  try {
    const patient = await Patient.create({
      id: uuidv4(),
      patient_number: `PAT-DEMO-${stamp}`,
      first_name: 'Petrus',
      last_name: `Hw${stamp}`,
      sex: 'male',
      date_of_birth: '1995-03-18',
      payment_type: 'private',
      category: 'known',
      phone: `0814${stamp}`.slice(0, 10),
    }, { transaction: t });

    const visit = await Visit.create({
      id: uuidv4(),
      patient_id: patient.id,
      facility_id: CLINIC_ID,
      visit_number: `VIS-DEMO-${stamp}`,
      visit_type: 'new',
      status: 'in_progress',
      current_department: 'master_doctor',
      created_by: fo.id,
    }, { transaction: t });

    await billingChargeService.chargeAdmissionFee(visit.id, CLINIC_ID, t);

    const entry = await queueService.pushToQueue({
      visit_id: visit.id,
      department: 'master_doctor',
      pushed_by: fo.id,
      notes: 'Demo patient for Blood Room walkthrough',
      queue_kind: 'routed',
    }, t);

    await Consultation.create({
      id: uuidv4(),
      visit_id: visit.id,
      doctor_id: doctor.id,
      diagnosis: 'A01.01 — Typhoid meningitis',
      notes: 'Demo consultation ready for Blood Room',
    }, { transaction: t });

    await t.commit();
    console.log(JSON.stringify({
      patient: `${patient.first_name} ${patient.last_name}`,
      patient_number: patient.patient_number,
      visit_id: visit.id,
      visit_number: visit.visit_number,
      queue_entry_id: entry.id,
      doctor_login: 'shangelao@gmail.com',
      blood_room_login: 'blood_room.371470eb@demo.ehealth.gov',
      password: 'Demo123!',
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
