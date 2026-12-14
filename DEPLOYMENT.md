# Production Deployment Guide

## 1. Environment Variables
Set the following environment variables on your Node.js hosting platform (Render, Railway, Fly.io, VPS, or Cloud Run):
- `NODE_ENV=production`
- `PORT=3000` (or platform-assigned port)
- `APP_URL=https://idcards.balbhavan.edu.in` (must be HTTPS for teacher mobile links & QR codes)
- `SESSION_SECRET=<64-char-cryptographically-random-secret>`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=student-photos` (recommended for cloud persistence)
- Optional: `GEMINI_API_KEY` (only if school approves external AI OCR; manual workflow works 100% without it)

## 2. Build & Start Commands
- **Build Command**: `npm install --legacy-peer-deps && npm run build`
- **Start Command**: `npm start`

## 3. Security & Privacy Checklist
- Ensure `APP_URL` uses HTTPS so `bb_session` cookies are transmitted with `Secure` + `HttpOnly` + `SameSite=Lax`.
- Never make `data/private_photos` or the Supabase `student-photos` bucket public.
- Regularly back up `data/bal_bhavan.db` and `data/private_photos` (or enable Supabase Point-in-Time Recovery).
- Configure data retention days in **Admin → Settings** according to school policy.
