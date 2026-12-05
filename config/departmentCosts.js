'use strict';

const { departmentVisitFeeKey } = require('./billingDepartmentFees');
const { DEPARTMENT_BY_KEY } = require('./clinicFacilityDepartments');
const { HOSPITAL_DEPARTMENT_BY_KEY } = require('./hospitalFacilityDepartments');

function isHospitalType(facilityType) {
  return facilityType === 'hospital' || facilityType === 'health_center';
}

function departmentDefinition(facilityType, departmentKey) {
  const map = isHospitalType(facilityType) ? HOSPITAL_DEPARTMENT_BY_KEY : DEPARTMENT_BY_KEY;
  return map[departmentKey] || null;
}

/** Queue a completed visit is billed against. Departments without a queue use their own key. */
function billableSlugForDepartment(facilityType, departmentKey) {
  const def = departmentDefinition(facilityType, departmentKey);
  return def?.queue_department || departmentKey;
}

function feeKeyForDepartmentKey(facilityType, departmentKey) {
  return departmentVisitFeeKey(billableSlugForDepartment(facilityType, departmentKey));
}

function normalizeDepartmentCost(value) {
  if (value == null || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0) {
    const err = new Error('Departmental cost must be 0.00 or greater');
    err.statusCode = 400;
    throw err;
  }
  return Math.round(n * 100) / 100;
}

function costMapFromBody(raw) {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const map = {};
    for (const row of raw) {
      if (!row?.department_key) continue;
      map[row.department_key] = row.amount;
    }
    return map;
  }
  if (typeof raw === 'object') return { ...raw };
  return {};
}

module.exports = {
  feeKeyForDepartmentKey,
  billableSlugForDepartment,
  normalizeDepartmentCost,
  costMapFromBody,
};
