'use strict';

const { Op } = require('sequelize');
const { User, Role, Facility } = require('../models');
const { decodeTemplate, encryptTemplate, decryptTemplate } = require('./fingerprint/templateCrypto');
const { findBestMatch, isMatch, matchThreshold } = require('./fingerprint/matcher');
const { nativeMatch, nativeAvailable } = require('./fingerprint/device');
const { MIN_QUALITY } = require('./fingerprint/constants');

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function loadEnrolledUsers({ excludeUserId } = {}) {
  const where = {
    fingerprint_template: { [Op.ne]: null },
  };
  if (excludeUserId) {
    where.id = { [Op.ne]: excludeUserId };
  }
  return User.unscoped().findAll({
    where,
    attributes: ['id', 'fingerprint_template', 'is_active', 'first_name', 'last_name', 'email'],
  });
}

function templatesOf(users) {
  return users
    .map((user) => {
      try {
        return {
          id: user.id,
          user,
          template: decryptTemplate(user.fingerprint_template),
        };
      } catch (err) {
        console.error(`Failed to decrypt fingerprint for user ${user.id}:`, err.message);
        return null;
      }
    })
    .filter(Boolean);
}

function matchesRecord(probe, stored) {
  const native = nativeMatch(probe, stored);
  if (native === true) return true;
  if (native === false) return false;
  return isMatch(probe, stored, matchThreshold());
}

function findDuplicate(probe, records) {
  for (const record of records) {
    if (matchesRecord(probe, record.template)) {
      return record;
    }
  }
  return null;
}

async function enrollUser(user, templateBase64, { transaction, quality } = {}) {
  const probe = decodeTemplate(templateBase64);
  const others = templatesOf(await loadEnrolledUsers({ excludeUserId: user.id }));
  const duplicate = findDuplicate(probe, others);
  if (duplicate) {
    throw httpError(
      'This fingerprint is already registered to another staff member',
      409
    );
  }
  if (quality != null && quality < MIN_QUALITY) {
    throw httpError(
      `Fingerprint quality is too low (${quality}). Capture the finger again.`,
      400
    );
  }
  const payload = {
    fingerprint_template: encryptTemplate(probe),
    fingerprint_enrolled_at: new Date(),
  };
  if (quality != null) payload.fingerprint_quality = quality;
  await user.update(payload, { transaction });
  return {
    fingerprint_enrolled: true,
    fingerprint_enrolled_at: payload.fingerprint_enrolled_at,
    fingerprint_quality: quality || user.fingerprint_quality || null,
  };
}

async function clearUserFingerprint(user, { transaction } = {}) {
  await user.update({
    fingerprint_template: null,
    fingerprint_enrolled_at: null,
    fingerprint_quality: null,
  }, { transaction });
  return { fingerprint_enrolled: false };
}

async function findMatchingUser(templateBase64) {
  const probe = decodeTemplate(templateBase64);
  const enrolled = await User.unscoped().findAll({
    where: {
      is_active: true,
      fingerprint_template: { [Op.ne]: null },
    },
    include: [
      { model: Role, as: 'role' },
      { model: Facility, as: 'facility', attributes: ['id', 'name', 'type'] },
    ],
  });
  const records = templatesOf(enrolled);

  if (nativeAvailable()) {
    const nativeHits = records.filter((record) => nativeMatch(probe, record.template));
    if (nativeHits.length === 1) {
      return { user: nativeHits[0].user, score: 100, method: 'sdk' };
    }
    if (nativeHits.length > 1) {
      const portable = findBestMatch(probe, nativeHits, matchThreshold());
      if (portable) {
        return { user: portable.user, score: portable.score, method: 'sdk' };
      }
    }
  }

  const portable = findBestMatch(probe, records, matchThreshold());
  if (!portable) return null;
  return { user: portable.user, score: portable.score, method: 'portable' };
}

module.exports = {
  enrollUser,
  clearUserFingerprint,
  findMatchingUser,
  decodeTemplate,
};
