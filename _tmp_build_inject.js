'use strict';
const fs = require('fs');
const role = process.argv[2] || 'doctor';
const s = JSON.parse(fs.readFileSync(`_tmp_${role}_session.json`, 'utf8'));
const expr = `(() => {
  const s = ${JSON.stringify(s)};
  localStorage.setItem('accessToken', s.accessToken);
  localStorage.setItem('refreshToken', s.refreshToken);
  localStorage.setItem('user', JSON.stringify(s.user));
  return { role: s.user.role, email: s.user.email };
})()`;
fs.writeFileSync(`_tmp_inject_${role}.js`, expr);
console.log(`wrote _tmp_inject_${role}.js`);
