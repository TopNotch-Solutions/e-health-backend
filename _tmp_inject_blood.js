(() => {
  const s = {"accessToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMzRhYmMzNy0wYTc1LTRlNGMtODEzMy1kOGY2N2Q0ZTM5YWYiLCJyb2xlIjoiYmxvb2Rfcm9vbSIsImZhY2lsaXR5SWQiOiIzNzE0NzBlYi1iZmI1LTQxMWYtYWNhMi00YThhYWY2YzNhYjAiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NjQyMjk1M30.ROSg6Hw0dGf9RCUrvnAwSgjKwC1V1pxsyLNa5sIrh6k","refreshToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMzRhYmMzNy0wYTc1LTRlNGMtODEzMy1kOGY2N2Q0ZTM5YWYiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NzAyMDU1M30.PMeYB3FBUGnAe8lfWrOiDU9IAXjYFFFOoS_IfFIbp8g","user":{"id":"134abc37-0a75-4e4c-8133-d8f67d4e39af","first_name":"Demo","last_name":"Blood Room","email":"blood_room.371470eb@demo.ehealth.gov","role":"blood_room","role_display":"Blood Room","facility_id":"371470eb-bfb5-411f-aca2-4a8aaf6c3ab0","facility_name":"Okuryangava Clinic","facility_type":"clinic"}};
  localStorage.setItem('accessToken', s.accessToken);
  localStorage.setItem('refreshToken', s.refreshToken);
  localStorage.setItem('user', JSON.stringify(s.user));
  return { role: s.user.role, email: s.user.email };
})()