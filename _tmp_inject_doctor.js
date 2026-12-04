(() => {
  const s = {"accessToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmMGI1MTFmZC1iMzI3LTRmNzItYjJmMS1mNGYwODY4MzQwNDkiLCJyb2xlIjoibWFzdGVyX2RvY3RvciIsImZhY2lsaXR5SWQiOiIzNzE0NzBlYi1iZmI1LTQxMWYtYWNhMi00YThhYWY2YzNhYjAiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NjQyMjk1M30._O9_fVQF1zZ08-HnV3IlDxH4yojx58Mm7XGg-al2-co","refreshToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmMGI1MTFmZC1iMzI3LTRmNzItYjJmMS1mNGYwODY4MzQwNDkiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NzAyMDU1M30.W9b6e_nkbqWaJzXvcBStTzNc9Qtrp3pNGnjUPWqwWkI","user":{"id":"f0b511fd-b327-4f72-b2f1-f4f086834049","first_name":"shangelao","last_name":"Wilhelm","email":"shangelao@gmail.com","role":"master_doctor","role_display":"Master Doctor","facility_id":"371470eb-bfb5-411f-aca2-4a8aaf6c3ab0","facility_name":"Okuryangava Clinic","facility_type":"clinic"}};
  localStorage.setItem('accessToken', s.accessToken);
  localStorage.setItem('refreshToken', s.refreshToken);
  localStorage.setItem('user', JSON.stringify(s.user));
  return { role: s.user.role, email: s.user.email };
})()