'use strict';

const BLOOD_ROOM_DEPARTMENT = 'blood_room';
const QUEUE_KIND_ROUTED = 'routed';
const QUEUE_KIND_LAB_RESULTS = 'lab_results';

const ORDER_STATUS = {
  PENDING_COLLECTION: 'pending_collection',
  COLLECTED: 'collected',
  REJECTED: 'rejected',
  ANALYSING: 'analysing',
  COMPLETED: 'completed',
};

const SAMPLE_STATUS = {
  COLLECTED: 'collected',
  REJECTED: 'rejected',
  RETAINED: 'retained',
  DISPOSED: 'disposed',
};

const ROUTED_ORDER_STATUSES = [ORDER_STATUS.PENDING_COLLECTION, ORDER_STATUS.REJECTED];
const RESULTS_ORDER_STATUSES = [ORDER_STATUS.COLLECTED, ORDER_STATUS.ANALYSING];
const ACTIVE_ORDER_STATUSES = [...ROUTED_ORDER_STATUSES, ...RESULTS_ORDER_STATUSES];

/** Default post-test retention window (hours). Midpoint of 24–48h. */
const RETENTION_HOURS = 36;

function queueKindForOrderStatus(status) {
  return RESULTS_ORDER_STATUSES.includes(status) ? QUEUE_KIND_LAB_RESULTS : QUEUE_KIND_ROUTED;
}

function doctorReturnDepartment(facility) {
  if (facility?.type === 'clinic') return 'master_doctor';
  return 'doctor';
}

module.exports = {
  BLOOD_ROOM_DEPARTMENT,
  QUEUE_KIND_ROUTED,
  QUEUE_KIND_LAB_RESULTS,
  ORDER_STATUS,
  SAMPLE_STATUS,
  ROUTED_ORDER_STATUSES,
  RESULTS_ORDER_STATUSES,
  ACTIVE_ORDER_STATUSES,
  RETENTION_HOURS,
  queueKindForOrderStatus,
  doctorReturnDepartment,
};
