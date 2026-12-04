'use strict';

const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');
const {
  BloodOrder,
  BloodSample,
  BloodResult,
  Visit,
  Patient,
  Vital,
  QueueEntry,
  Facility,
} = require('../models');
const { catalogWithCosts, findCatalogTest } = require('../constants/labTests');
const queueService = require('./queueService');
const billingChargeService = require('./billingChargeService');
const { isClinicFacility } = require('../config/clinicRoles');
const {
  BLOOD_ROOM_DEPARTMENT,
  QUEUE_KIND_ROUTED,
  QUEUE_KIND_LAB_RESULTS,
  ORDER_STATUS,
  SAMPLE_STATUS,
  ACTIVE_ORDER_STATUSES,
  ROUTED_ORDER_STATUSES,
  RETENTION_HOURS,
  queueKindForOrderStatus,
  doctorReturnDepartment,
} = require('../config/bloodRoom');

const staffAttrs = ['id', 'first_name', 'last_name'];

function normalizeTests(tests) {
  if (!Array.isArray(tests) || tests.length === 0) {
    const err = new Error('Select at least one laboratory test');
    err.statusCode = 400;
    throw err;
  }
  return tests.map((raw) => {
    const id = String(raw.id || raw.test_id || '').trim();
    if (!id) {
      const err = new Error('Each test must include an id');
      err.statusCode = 400;
      throw err;
    }
    const catalog = findCatalogTest(id);
    const cost = raw.cost != null ? Number(raw.cost) : (catalog?.cost ?? 0);
    return {
      id,
      name: raw.name || catalog?.name || id,
      sampleType: raw.sampleType || catalog?.sampleType || 'Blood',
      category: raw.category || catalog?.category || 'Other',
      cost: Number.isFinite(cost) ? cost : 0,
    };
  });
}

function makeBarcode() {
  const short = uuidv4().replace(/-/g, '').slice(0, 10).toUpperCase();
  return `BR-${short}`;
}

function retentionUntil(from = new Date()) {
  return new Date(from.getTime() + RETENTION_HOURS * 60 * 60 * 1000);
}

function orderInclude() {
  return [
    {
      association: 'visit',
      include: [
        { model: Patient, as: 'patient' },
        { model: Vital, as: 'vitals', required: false },
        { model: Facility, as: 'facility', attributes: ['id', 'type', 'name'], required: false },
      ],
    },
    { association: 'requestedBy', attributes: staffAttrs },
    {
      association: 'samples',
      include: [
        { association: 'collectedBy', attributes: staffAttrs, required: false },
        { association: 'rejectedBy', attributes: staffAttrs, required: false },
        { association: 'disposedBy', attributes: staffAttrs, required: false },
      ],
    },
    {
      association: 'results',
      include: [{ association: 'enteredBy', attributes: staffAttrs, required: false }],
    },
  ];
}

function decorateOrder(order) {
  const plain = order.toJSON ? order.toJSON() : order;
  plain.queue_kind = queueKindForOrderStatus(plain.status);
  return plain;
}

async function getTestCatalog() {
  return catalogWithCosts();
}

async function getQueue(facilityId) {
  const orders = await BloodOrder.findAll({
    where: { status: { [Op.in]: ACTIVE_ORDER_STATUSES } },
    include: orderInclude(),
    order: [['created_at', 'ASC']],
  });

  const atFacility = orders.filter((row) => row.visit?.facility_id === facilityId);
  atFacility.sort((a, b) => {
    const ae = a.is_emergency ? 0 : 1;
    const be = b.is_emergency ? 0 : 1;
    if (ae !== be) return ae - be;
    return new Date(a.created_at) - new Date(b.created_at);
  });

  return atFacility.map(decorateOrder);
}

async function getOrderById(id, facilityId) {
  const order = await BloodOrder.findByPk(id, { include: orderInclude() });
  if (!order) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  if (facilityId && order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  return decorateOrder(order);
}

async function getOrdersByVisit(visitId) {
  const orders = await BloodOrder.findAll({
    where: { visit_id: visitId },
    include: orderInclude(),
    order: [['created_at', 'DESC']],
  });
  return orders.map(decorateOrder);
}

async function createOrder({
  visitId,
  requestedBy,
  tests,
  clinicalNotes,
  isEmergency,
  consultationId,
  transaction,
}) {
  const visit = await Visit.findByPk(visitId, {
    include: [
      { association: 'facility', attributes: ['id', 'type'] },
      { association: 'patient', attributes: ['id', 'is_emergency'] },
    ],
    transaction,
  });
  if (!visit) {
    const err = new Error('Visit not found');
    err.statusCode = 404;
    throw err;
  }

  const normalizedTests = normalizeTests(tests);
  const emergency = Boolean(isEmergency) || Boolean(visit.patient?.is_emergency);
  const returnDepartment = doctorReturnDepartment(visit.facility);

  const order = await BloodOrder.create(
    {
      id: uuidv4(),
      visit_id: visitId,
      consultation_id: consultationId || null,
      requested_by: requestedBy,
      return_department: returnDepartment,
      clinical_notes: clinicalNotes || null,
      tests: normalizedTests,
      is_emergency: emergency,
      status: ORDER_STATUS.PENDING_COLLECTION,
    },
    { transaction }
  );

  await billingChargeService.chargeBloodRoomTests(
    visitId,
    order,
    visit.facility_id,
    transaction
  );

  return { order, visit, emergency, returnDepartment };
}

function orderQueueNotes(order) {
  const testLabels = (order.tests || []).map((t) => t.name).filter(Boolean);
  return `Blood Room: ${
    testLabels.length <= 2
      ? testLabels.join(', ')
      : `${testLabels.slice(0, 2).join(', ')} +${testLabels.length - 2} more`
  }`;
}

async function createOrderAndRoute({
  visitId,
  requestedBy,
  tests,
  clinicalNotes,
  isEmergency,
  consultationId,
  doctorEntry,
  pushedBy,
  transaction,
}) {
  const { order, emergency, returnDepartment } = await createOrder({
    visitId,
    requestedBy,
    tests,
    clinicalNotes,
    isEmergency,
    consultationId,
    transaction,
  });
  const notes = orderQueueNotes(order);
  const queuePriority = emergency ? 'emergency' : 'normal';

  let queueResult = { completedEntry: null, nextEntry: null };
  if (doctorEntry) {
    queueResult = await queueService.completeEntry(
      doctorEntry.id,
      {
        nextDepartment: BLOOD_ROOM_DEPARTMENT,
        nextPriority: queuePriority,
        notes,
        pushed_by: pushedBy,
        nextQueueKind: QUEUE_KIND_ROUTED,
      },
      transaction
    );
  } else {
    queueResult.nextEntry = await queueService.pushToQueue(
      {
        visit_id: visitId,
        department: BLOOD_ROOM_DEPARTMENT,
        priority: queuePriority,
        pushed_by: pushedBy,
        notes,
        queue_kind: QUEUE_KIND_ROUTED,
      },
      transaction
    );
  }

  if (queueResult.nextEntry?.id) {
    await order.update({ queue_entry_id: queueResult.nextEntry.id }, { transaction });
  }

  return { order, queueResult, returnDepartment };
}

async function startOrder(orderId, userId, facilityId) {
  const order = await BloodOrder.findByPk(orderId, { include: orderInclude() });
  if (!order || order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  if (order.queue_entry_id) {
    try {
      await queueService.startEntry(order.queue_entry_id, userId);
    } catch (err) {
      if (!String(err.message || '').includes('locked')) throw err;
    }
  }
  return getOrderById(orderId, facilityId);
}

async function collectSample(orderId, userId, facilityId) {
  const order = await BloodOrder.findByPk(orderId, { include: orderInclude() });
  if (!order || order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  if (![ORDER_STATUS.PENDING_COLLECTION, ORDER_STATUS.REJECTED].includes(order.status)) {
    const err = new Error('Sample already collected for this order');
    err.statusCode = 400;
    throw err;
  }

  const existing = (order.samples || []).find((s) => s.status === SAMPLE_STATUS.COLLECTED
    || s.status === SAMPLE_STATUS.RETAINED);
  if (existing) {
    const err = new Error('An active sample already exists for this order');
    err.statusCode = 400;
    throw err;
  }

  const sample = await BloodSample.create({
    id: uuidv4(),
    blood_order_id: order.id,
    barcode: makeBarcode(),
    collected_by: userId,
    collected_at: new Date(),
    status: SAMPLE_STATUS.COLLECTED,
  });

  await order.update({ status: ORDER_STATUS.COLLECTED });
  if (order.queue_entry_id) {
    await queueService.setQueueKind(order.queue_entry_id, QUEUE_KIND_LAB_RESULTS);
  }
  return getOrderById(orderId, facilityId);
}

async function rejectSample(orderId, userId, facilityId, reason) {
  const trimmed = String(reason || '').trim();
  if (!trimmed) {
    const err = new Error('Log a rejection reason before re-collecting');
    err.statusCode = 400;
    throw err;
  }

  const order = await BloodOrder.findByPk(orderId, { include: orderInclude() });
  if (!order || order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }

  const active = (order.samples || []).find((s) =>
    [SAMPLE_STATUS.COLLECTED, SAMPLE_STATUS.RETAINED].includes(s.status)
  );
  if (active) {
    await active.update({
      status: SAMPLE_STATUS.REJECTED,
      rejection_reason: trimmed,
      rejected_by: userId,
      rejected_at: new Date(),
    });
  } else {
    await BloodSample.create({
      id: uuidv4(),
      blood_order_id: order.id,
      barcode: makeBarcode(),
      collected_by: userId,
      collected_at: new Date(),
      status: SAMPLE_STATUS.REJECTED,
      rejection_reason: trimmed,
      rejected_by: userId,
      rejected_at: new Date(),
    });
  }

  await order.update({ status: ORDER_STATUS.REJECTED });
  if (order.queue_entry_id) {
    await queueService.setQueueKind(order.queue_entry_id, QUEUE_KIND_ROUTED);
  }
  return getOrderById(orderId, facilityId);
}

async function scanBarcode(orderId, barcode, facilityId) {
  const order = await BloodOrder.findByPk(orderId, { include: orderInclude() });
  if (!order || order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  const match = (order.samples || []).find(
    (s) => String(s.barcode).toUpperCase() === String(barcode || '').trim().toUpperCase()
  );
  if (!match) {
    const err = new Error('Barcode does not match a sample for this order');
    err.statusCode = 400;
    throw err;
  }
  if (match.status === SAMPLE_STATUS.REJECTED) {
    const err = new Error('This sample was rejected. Re-collect before analysis.');
    err.statusCode = 400;
    throw err;
  }
  if (order.status === ORDER_STATUS.COLLECTED) {
    await order.update({ status: ORDER_STATUS.ANALYSING });
  }
  return getOrderById(orderId, facilityId);
}

async function publishResults({ orderId, userId, facilityId, results, notes }) {
  const lines = Array.isArray(results) ? results : [];
  if (!lines.length) {
    const err = new Error('Enter result values for every ordered test');
    err.statusCode = 400;
    throw err;
  }

  const order = await BloodOrder.findByPk(orderId, { include: orderInclude() });
  if (!order || order.visit?.facility_id !== facilityId) {
    const err = new Error('Blood Room order not found');
    err.statusCode = 404;
    throw err;
  }
  if (![ORDER_STATUS.COLLECTED, ORDER_STATUS.ANALYSING].includes(order.status)) {
    const err = new Error('Collect and scan a valid sample before publishing results');
    err.statusCode = 400;
    throw err;
  }

  const sample = (order.samples || []).find((s) =>
    [SAMPLE_STATUS.COLLECTED, SAMPLE_STATUS.RETAINED].includes(s.status)
  );
  if (!sample) {
    const err = new Error('No valid labeled sample is available for analysis');
    err.statusCode = 400;
    throw err;
  }

  const ordered = Array.isArray(order.tests) ? order.tests : [];
  for (const test of ordered) {
    const line = lines.find((row) => row.test_id === test.id);
    if (!line || !String(line.value ?? '').trim()) {
      const err = new Error(`Enter a result value for ${test.name}`);
      err.statusCode = 400;
      throw err;
    }
  }

  const now = new Date();
  await BloodResult.destroy({ where: { blood_order_id: order.id } });
  for (const test of ordered) {
    const line = lines.find((row) => row.test_id === test.id);
    await BloodResult.create({
      id: uuidv4(),
      blood_order_id: order.id,
      blood_sample_id: sample.id,
      test_id: test.id,
      test_name: test.name,
      value: String(line.value).trim(),
      unit: line.unit ? String(line.unit).trim() : null,
      flag: line.flag || 'normal',
      reference_range: line.reference_range ? String(line.reference_range).trim() : null,
      notes: notes || line.notes || null,
      entered_by: userId,
      confirmed_at: now,
    });
  }

  await sample.update({
    status: SAMPLE_STATUS.RETAINED,
    retained_until: retentionUntil(now),
  });
  await order.update({
    status: ORDER_STATUS.COMPLETED,
    completed_at: now,
  });

  let queueResult = { completedEntry: null, nextEntry: null };
  const bloodEntry = order.queue_entry_id
    ? await QueueEntry.findByPk(order.queue_entry_id)
    : await queueService.findActiveEntryForVisit(order.visit_id, BLOOD_ROOM_DEPARTMENT);

  if (bloodEntry && ['waiting', 'in_progress'].includes(bloodEntry.status)) {
    queueResult = await queueService.completeEntry(bloodEntry.id, {
      nextDepartment: order.return_department,
      nextPriority: order.is_emergency ? 'emergency' : 'normal',
      notes: 'Blood Room results ready',
      pushed_by: userId,
      nextQueueKind: QUEUE_KIND_LAB_RESULTS,
    });
  } else {
    queueResult.nextEntry = await queueService.pushToQueue({
      visit_id: order.visit_id,
      department: order.return_department,
      priority: order.is_emergency ? 'emergency' : 'normal',
      pushed_by: userId,
      notes: 'Blood Room results ready',
      queue_kind: QUEUE_KIND_LAB_RESULTS,
    });
  }

  return {
    order: await getOrderById(orderId, facilityId),
    queueResult,
    returnDepartment: order.return_department,
  };
}

async function listRetention(facilityId) {
  const samples = await BloodSample.findAll({
    where: { status: SAMPLE_STATUS.RETAINED },
    include: [
      {
        association: 'order',
        required: true,
        include: [
          {
            association: 'visit',
            where: { facility_id: facilityId },
            include: [{ model: Patient, as: 'patient' }],
          },
        ],
      },
      { association: 'collectedBy', attributes: staffAttrs, required: false },
    ],
    order: [['retained_until', 'ASC']],
  });
  return samples.map((s) => s.toJSON());
}

async function disposeSample(sampleId, userId, facilityId, barcode, notes) {
  const sample = await BloodSample.findByPk(sampleId, {
    include: [
      {
        association: 'order',
        include: [{ association: 'visit', include: [{ model: Patient, as: 'patient' }] }],
      },
    ],
  });
  if (!sample || sample.order?.visit?.facility_id !== facilityId) {
    const err = new Error('Sample not found');
    err.statusCode = 404;
    throw err;
  }
  if (sample.status !== SAMPLE_STATUS.RETAINED) {
    const err = new Error('Only retained samples can be disposed');
    err.statusCode = 400;
    throw err;
  }
  if (sample.retained_until && new Date(sample.retained_until) > new Date()) {
    const err = new Error('Retention window has not ended. Keep the labeled tube in the rack.');
    err.statusCode = 400;
    throw err;
  }
  if (String(barcode || '').trim().toUpperCase() !== String(sample.barcode).toUpperCase()) {
    const err = new Error('Scan the matching barcode before disposing the sample');
    err.statusCode = 400;
    throw err;
  }

  await sample.update({
    status: SAMPLE_STATUS.DISPOSED,
    disposed_by: userId,
    disposed_at: new Date(),
    disposal_notes: notes || 'Biohazard disposal logged',
  });
  return sample.reload({
    include: [
      { association: 'order', include: [{ association: 'visit', include: [{ model: Patient, as: 'patient' }] }] },
      { association: 'disposedBy', attributes: staffAttrs, required: false },
    ],
  });
}

module.exports = {
  BLOOD_ROOM_DEPARTMENT,
  getTestCatalog,
  getQueue,
  getOrderById,
  getOrdersByVisit,
  createOrder,
  orderQueueNotes,
  createOrderAndRoute,
  startOrder,
  collectSample,
  rejectSample,
  scanBarcode,
  publishResults,
  listRetention,
  disposeSample,
  isClinicFacility,
  ROUTED_ORDER_STATUSES,
};
