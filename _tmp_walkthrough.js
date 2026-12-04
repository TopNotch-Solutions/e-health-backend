'use strict';
require('dotenv').config();
const fs = require('fs');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const {
  sequelize, Patient, Visit, Consultation, QueueEntry,
} = require('./models');
const queueService = require('./services/queueService');

const doctorS = JSON.parse(fs.readFileSync('_tmp_doctor_session.json', 'utf8'));
const bloodS = JSON.parse(fs.readFileSync('_tmp_blood_session.json', 'utf8'));
const BASE = 'http://localhost:5000';
const stage = process.argv[2] || 'to_blood_room';

async function api(token, path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const json = await res.json();
  if (!res.ok || json.success === false) {
    throw new Error(`${opts.method || 'GET'} ${path}: ${json.message || res.status}`);
  }
  return json.data;
}

function loadState() {
  return JSON.parse(fs.readFileSync('_tmp_walkthrough_state.json', 'utf8'));
}

function saveState(patch) {
  const prev = fs.existsSync('_tmp_walkthrough_state.json')
    ? JSON.parse(fs.readFileSync('_tmp_walkthrough_state.json', 'utf8'))
    : {};
  const next = { ...prev, ...patch };
  fs.writeFileSync('_tmp_walkthrough_state.json', JSON.stringify(next, null, 2));
  return next;
}

(async () => {
  if (stage === 'to_blood_room') {
    let visit = await Visit.findOne({
      where: { visit_number: { [Op.like]: 'VIS-DEMO-%' }, status: 'in_progress' },
      order: [['created_at', 'DESC']],
    });
    if (!visit) throw new Error('No demo visit — seed first');
    const patient = await Patient.findByPk(visit.patient_id);
    let entry = await queueService.findActiveEntryForVisit(visit.id, 'master_doctor');
    if (!entry) {
      entry = await queueService.pushToQueue({
        visit_id: visit.id,
        department: 'master_doctor',
        pushed_by: doctorS.user.id,
        notes: 'Walkthrough',
        queue_kind: 'routed',
      });
    }
    await queueService.startEntry(entry.id, doctorS.user.id);
    let consult = await Consultation.findOne({ where: { visit_id: visit.id }, order: [['created_at', 'DESC']] });
    if (!consult) {
      consult = await Consultation.create({
        id: uuidv4(),
        visit_id: visit.id,
        doctor_id: doctorS.user.id,
        diagnosis: 'A01.01 — Typhoid meningitis',
        notes: 'Walkthrough',
      });
    }

    await api(doctorS.accessToken, '/api/v1/consultations/clinic/blood-room', {
      method: 'POST',
      body: JSON.stringify({
        visit_id: visit.id,
        queue_entry_id: entry.id,
        diagnosis: consult.diagnosis,
        notes: 'Send FBC after fever workup',
        tests: [{ id: 'fbc', name: 'Full Blood Count (FBC / CBC)', sampleType: 'Blood (EDTA)' }],
        lab_clinical_notes: 'Rule out infection — FBC',
        lab_is_emergency: false,
      }),
    });

    const brQueue = await api(bloodS.accessToken, '/api/v1/blood-room/queue');
    const order = brQueue.find((o) => o.visit_id === visit.id);
    await api(bloodS.accessToken, `/api/v1/blood-room/orders/${order.id}/start`, { method: 'POST' });
    const collected = await api(bloodS.accessToken, `/api/v1/blood-room/orders/${order.id}/collect`, { method: 'POST' });
    const barcode = collected.samples.slice(-1)[0].barcode;

    saveState({
      stage: 'blood_room_collected',
      patient: `${patient.first_name} ${patient.last_name}`,
      patient_number: patient.patient_number,
      visit_id: visit.id,
      consultation_id: consult.id,
      order_id: order.id,
      barcode,
    });
    console.log('STAGE blood_room_collected', patient.first_name, patient.last_name, barcode);
  }

  if (stage === 'publish_results') {
    const state = loadState();
    await api(bloodS.accessToken, `/api/v1/blood-room/orders/${state.order_id}/scan`, {
      method: 'POST',
      body: JSON.stringify({ barcode: state.barcode }),
    });
    await api(bloodS.accessToken, `/api/v1/blood-room/orders/${state.order_id}/results`, {
      method: 'POST',
      body: JSON.stringify({
        results: [
          { test_id: 'fbc', value: '13.8', unit: 'g/dL', flag: 'normal', reference_range: '12–16' },
        ],
        notes: 'Hb normal. Correlate clinically.',
      }),
    });
    const docQueue = await api(doctorS.accessToken, '/api/v1/queue/master_doctor');
    const back = docQueue.find((e) => e.visit_id === state.visit_id);
    const results = await api(doctorS.accessToken, `/api/v1/blood-room/visit/${state.visit_id}`);
    saveState({
      stage: 'lab_results_ready',
      queue_entry_id: back?.id || null,
      results: results.find((o) => o.status === 'completed')?.results || [],
    });
    console.log('STAGE lab_results_ready', back?.queue_kind, back?.id);
  }

  if (stage === 'to_pharmacy') {
    const state = loadState();
    let entryId = state.queue_entry_id;
    if (!entryId) {
      const docQueue = await api(doctorS.accessToken, '/api/v1/queue/master_doctor');
      entryId = docQueue.find((e) => e.visit_id === state.visit_id)?.id;
    }
    await api(doctorS.accessToken, `/api/v1/queue/${entryId}/start`, { method: 'PUT' }).catch(() => {});
    const rx = await api(doctorS.accessToken, '/api/v1/consultations/prescriptions', {
      method: 'POST',
      body: JSON.stringify({
        visit_id: state.visit_id,
        consultation_id: state.consultation_id,
        queue_entry_id: entryId,
        items: [{
          medication_name: 'Panado',
          dosage: '500mg',
          frequency: 'Three times daily',
          duration: '3 days',
          quantity: 9,
          instructions: 'After meals',
        }],
      }),
    });
    const pharmQueue = await api(doctorS.accessToken, '/api/v1/queue/pharmacy');
    const onPharm = pharmQueue.find((e) => e.visit_id === state.visit_id);
    saveState({
      stage: 'pharmacy',
      pharmacy_entry: onPharm?.id || null,
      skippedPharmacy: Boolean(rx?.skippedPharmacy),
      prescription_id: rx?.prescription?.id || rx?.id || null,
    });
    console.log('STAGE pharmacy', onPharm?.id || 'none', 'skipped', rx?.skippedPharmacy);
  }

  await sequelize.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
