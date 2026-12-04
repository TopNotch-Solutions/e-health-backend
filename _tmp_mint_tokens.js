'use strict';
require('dotenv').config();
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { sequelize, User, Role, RefreshToken } = require('./models');

async function mint(email) {
  const user = await User.findOne({
    where: { email },
    include: [{ model: Role, as: 'role' }, { association: 'facility', attributes: ['id', 'name', 'type'] }],
  });
  if (!user) throw new Error(`missing ${email}`);
  const accessToken = jwt.sign(
    { userId: user.id, role: user.role.name, facilityId: user.facility_id },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );
  const refreshToken = jwt.sign(
    { userId: user.id },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
  await RefreshToken.create({
    id: uuidv4(),
    user_id: user.id,
    token: refreshToken,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  return {
    email,
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      role: user.role.name,
      role_display: user.role.display_name,
      facility_id: user.facility_id,
      facility_name: user.facility?.name || null,
      facility_type: user.facility?.type || null,
    },
  };
}

(async () => {
  const rows = await Promise.all([
    mint('iyaloo@gmail.com'),
    mint('eu@gmail.com'),
    mint('doctor@demo.ehealth.gov'),
    mint('ward.staff@demo.ehealth.gov'),
    mint('icu@gmail.com'),
  ]);
  const fs = require('fs');
  const map = {};
  for (const s of rows) map[s.user.role] = s;
  fs.writeFileSync('_tmp_hospital_sessions.json', JSON.stringify(map, null, 2));
  console.log(Object.keys(map).join(', '));
  await sequelize.close();
})().catch((e) => { console.error(e); process.exit(1); });
