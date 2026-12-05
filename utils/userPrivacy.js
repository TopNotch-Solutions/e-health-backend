'use strict';

const USER_SECRET_FIELDS = ['password_hash', 'fingerprint_template'];

function stripUserSecrets(row) {
  if (!row) return row;
  const plain = row.get ? row.get({ plain: true }) : { ...row };
  for (const field of USER_SECRET_FIELDS) {
    delete plain[field];
  }
  plain.fingerprint_enrolled = Boolean(plain.fingerprint_enrolled_at);
  return plain;
}

module.exports = { USER_SECRET_FIELDS, stripUserSecrets };
