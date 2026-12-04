(() => {
  const s = {"accessToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmMzMyNmFlZS05OWFmLTQxYTEtOGNkNC1lNmUwODc4YmY0YWUiLCJyb2xlIjoicGhhcm1hY2lzdCIsImZhY2lsaXR5SWQiOiIzNzE0NzBlYi1iZmI1LTQxMWYtYWNhMi00YThhYWY2YzNhYjAiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NjQyMjk1M30.AtgvRbd2w75t1JzNsJxloA423F55Lex4pLRGf7taNBg","refreshToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmMzMyNmFlZS05OWFmLTQxYTEtOGNkNC1lNmUwODc4YmY0YWUiLCJpYXQiOjE3OTY0MTU3NTMsImV4cCI6MTc5NzAyMDU1M30.af9GO-Lf7_C6LrJkLGokZGJ8onW3BTkgDJGhpGn8PJg","user":{"id":"f3326aee-99af-41a1-8cd4-e6e0878bf4ae","first_name":"Haidula","last_name":"Haidula","email":"haidula@gmail.com","role":"pharmacist","role_display":"Pharmacist","facility_id":"371470eb-bfb5-411f-aca2-4a8aaf6c3ab0","facility_name":"Okuryangava Clinic","facility_type":"clinic"}};
  localStorage.setItem('accessToken', s.accessToken);
  localStorage.setItem('refreshToken', s.refreshToken);
  localStorage.setItem('user', JSON.stringify(s.user));
  return { role: s.user.role, email: s.user.email };
})()