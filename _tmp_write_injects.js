'use strict';
const fs = require('fs');
const rows = JSON.parse(fs.readFileSync('_tmp_hospital_tokens.json', 'utf8'));
const map = {};
for (const s of rows) {
  map[s.user.role] = s;
}
fs.writeFileSync('_tmp_hospital_sessions.json', JSON.stringify(map, null, 2));
console.log(Object.keys(map).join(', '));
