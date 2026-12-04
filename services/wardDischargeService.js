'use strict';

const { Op } = require('sequelize');
const { Admission, Bed, Ward, sequelize } = require('../models');
const { finalizeOutpatientDischarge } = require('./visitDischargeService');
const notificationService = require('./notificationService');

function httpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function dischargeAdmittedPatient({
  admissionId,
  facilityId,
  userId,
  discharge_notes,
}) {
  const notes = String(discharge_notes || '').trim();
  if (!notes) throw httpError('Discharge notes are required', 400);

  const t = await sequelize.transaction();
  try {
    const admission = await Admission.findByPk(admissionId, {
      include: [{
        model: Bed,
        as: 'bed',
        include: [{
          model: Ward,
          as: 'ward',
          where: { facility_id: facilityId },
        }],
      }],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!admission || !admission.bed?.ward) {
      throw httpError('Admission not found', 404);
    }
    if (admission.status !== 'admitted') {
      throw httpError('Confirm patient arrival before discharging', 400);
    }

    await admission.update({
      status: 'discharged',
      discharged_at: new Date(),
      discharged_by: userId,
      discharge_notes: notes,
    }, { transaction: t });

    if (admission.bed) {
      await admission.bed.update({ status: 'available' }, { transaction: t });
      notificationService.emitWardUpdate({
        type: 'discharge',
        admission_id: admission.id,
        bed_id: admission.bed_id,
        ward_id: admission.bed.ward_id,
        bed_status: 'available',
      });
    }

    const otherActiveAdmission = await Admission.findOne({
      where: {
        visit_id: admission.visit_id,
        id: { [Op.ne]: admission.id },
        status: { [Op.in]: ['admitted', 'pending_arrival'] },
      },
      transaction: t,
    });

    let dischargeResult = { visit_id: admission.visit_id, status: 'admitted_elsewhere' };
    if (!otherActiveAdmission) {
      dischargeResult = await finalizeOutpatientDischarge({
        visitId: admission.visit_id,
        dischargeNotes: notes,
        userId,
        facilityId,
        transaction: t,
      });
    }

    await t.commit();
    notificationService.emitWardStaffQueueRefresh({ reason: 'ward_discharge' });

    return {
      admission_id: admission.id,
      ...dischargeResult,
      routedToBilling: Boolean(dischargeResult.routedToBilling),
    };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

module.exports = {
  dischargeAdmittedPatient,
};
