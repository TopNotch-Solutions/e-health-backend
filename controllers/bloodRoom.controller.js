'use strict';

const bloodRoomService = require('../services/bloodRoomService');
const { success, created, error } = require('../utils/response');
const { getIO } = require('../socket');
const queueService = require('../services/queueService');
const { BLOOD_ROOM_DEPARTMENT } = require('../config/bloodRoom');

function fail(res, err, fallback) {
  const message = err.message || fallback;
  const status = err.statusCode || (message.includes('already') ? 409 : 500);
  return error(res, message, status);
}

function emitBloodRoomRefresh(facilityId, extra = {}) {
  try {
    const io = getIO();
    io.to(`room:${BLOOD_ROOM_DEPARTMENT}`).emit('queue:refresh', {
      department: BLOOD_ROOM_DEPARTMENT,
      ...extra,
    });
    if (facilityId) {
      io.to(`facility:${facilityId}`).emit('queue:refresh', { department: BLOOD_ROOM_DEPARTMENT });
    }
  } catch (emitErr) {
    console.error('Blood Room socket emit error:', emitErr.message);
  }
}

async function emitDoctorReturn(queueResult, returnDepartment, facilityId) {
  try {
    const io = getIO();
    if (queueResult.completedEntry) {
      io.to(`room:${BLOOD_ROOM_DEPARTMENT}`).emit('queue:patient_moved', {
        entryId: queueResult.completedEntry.id,
        status: 'completed',
        department: BLOOD_ROOM_DEPARTMENT,
      });
    }
    if (queueResult.nextEntry && returnDepartment) {
      io.to(`room:${returnDepartment}`).emit('queue:new_patient', {
        queueEntry: queueResult.nextEntry,
        queue_kind: 'lab_results',
      });
      const entries = await queueService.getQueue(returnDepartment, facilityId);
      io.to(`room:${returnDepartment}`).emit('queue:refresh', {
        department: returnDepartment,
        entries,
      });
    }
    emitBloodRoomRefresh(facilityId);
  } catch (emitErr) {
    console.error('Blood Room return emit error:', emitErr.message);
  }
}

exports.getTestCatalog = async (req, res) => {
  try {
    const catalog = await bloodRoomService.getTestCatalog();
    return success(res, catalog);
  } catch (err) {
    return fail(res, err, 'Failed to load Blood Room test catalog');
  }
};

exports.getQueue = async (req, res) => {
  try {
    const queue = await bloodRoomService.getQueue(req.user.facility_id);
    return success(res, queue);
  } catch (err) {
    return fail(res, err, 'Failed to load Blood Room queue');
  }
};

exports.getById = async (req, res) => {
  try {
    const order = await bloodRoomService.getOrderById(req.params.id, req.user.facility_id);
    return success(res, order);
  } catch (err) {
    return fail(res, err, 'Failed to load Blood Room order');
  }
};

exports.getByVisit = async (req, res) => {
  try {
    const orders = await bloodRoomService.getOrdersByVisit(req.params.visitId);
    return success(res, orders);
  } catch (err) {
    return fail(res, err, 'Failed to load Blood Room results');
  }
};

exports.startOrder = async (req, res) => {
  try {
    const order = await bloodRoomService.startOrder(req.params.id, req.user.id, req.user.facility_id);
    emitBloodRoomRefresh(req.user.facility_id);
    return success(res, order, 'Blood Room session started');
  } catch (err) {
    return fail(res, err, 'Failed to start Blood Room order');
  }
};

exports.collectSample = async (req, res) => {
  try {
    const order = await bloodRoomService.collectSample(req.params.id, req.user.id, req.user.facility_id);
    emitBloodRoomRefresh(req.user.facility_id);
    return created(res, order, 'Specimen collected and labeled');
  } catch (err) {
    return fail(res, err, 'Failed to collect sample');
  }
};

exports.rejectSample = async (req, res) => {
  try {
    const order = await bloodRoomService.rejectSample(
      req.params.id,
      req.user.id,
      req.user.facility_id,
      req.body?.reason
    );
    emitBloodRoomRefresh(req.user.facility_id);
    return success(res, order, 'Sample rejected — re-collect required');
  } catch (err) {
    return fail(res, err, 'Failed to reject sample');
  }
};

exports.scanBarcode = async (req, res) => {
  try {
    const order = await bloodRoomService.scanBarcode(
      req.params.id,
      req.body?.barcode,
      req.user.facility_id
    );
    emitBloodRoomRefresh(req.user.facility_id);
    return success(res, order, 'Barcode matched — ready for analysis');
  } catch (err) {
    return fail(res, err, 'Failed to scan barcode');
  }
};

exports.publishResults = async (req, res) => {
  try {
    const { order, queueResult, returnDepartment } = await bloodRoomService.publishResults({
      orderId: req.params.id,
      userId: req.user.id,
      facilityId: req.user.facility_id,
      results: req.body?.results,
      notes: req.body?.notes,
    });
    await emitDoctorReturn(queueResult, returnDepartment, req.user.facility_id);
    return success(res, { order, queueEntry: queueResult.nextEntry }, 'Results published — patient returned to the doctor');
  } catch (err) {
    return fail(res, err, 'Failed to publish Blood Room results');
  }
};

exports.listRetention = async (req, res) => {
  try {
    const samples = await bloodRoomService.listRetention(req.user.facility_id);
    return success(res, samples);
  } catch (err) {
    return fail(res, err, 'Failed to load retention rack');
  }
};

exports.disposeSample = async (req, res) => {
  try {
    const sample = await bloodRoomService.disposeSample(
      req.params.id,
      req.user.id,
      req.user.facility_id,
      req.body?.barcode,
      req.body?.notes
    );
    return success(res, sample, 'Sample disposed and logged');
  } catch (err) {
    return fail(res, err, 'Failed to dispose sample');
  }
};
