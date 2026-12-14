# Setup Guide — Bal Bhavan ID Card Management System 2.0

## 1. Prerequisites
- **Node.js 22+** (tested on Node v24.18.0 with built-in `node:sqlite`)
- **npm 10+**

## 2. Local Development Setup
1. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
   ```
2. Copy `.env.example` to `.env` and adjust as needed:
   ```bash
   cp .env.example .env
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   The server automatically initializes the local SQLite database (`data/bal_bhavan.db`) and seeds synthetic development data on first boot.

## 3. Synthetic Development Accounts
For local testing only (never use in production):
- **Administrator**: `admin@balbhavan.edu.in` / `Admin@2026`
- **Teacher (Class 2-A & 5-B)**: `teacher@balbhavan.edu.in` / `Teacher@2026`
- **Printing Operator**: `printer@balbhavan.edu.in` / `Printer@2026`

## 4. Supabase Configuration (Production PostgreSQL & Private Storage)
1. Create a new Supabase project.
2. Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.
3. Verify that the `student-photos` storage bucket is created with `public = false`.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_STORAGE_BUCKET="student-photos"` in `.env`.
5. Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code (`VITE_*` variables).

## 5. Creating the First Production Administrator
1. Set a strong `SESSION_SECRET` (32+ random characters) and your production `APP_URL` (HTTPS).
2. Insert or update the first admin profile in `profiles` and `user_roles` (`role = 'admin'`), or sign in with the seeded admin and immediately change the password and deactivate synthetic test records.

## 6. Available Scripts
- `npm run dev` — Start Express + Vite development server
- `npm run lint` — Run TypeScript type checking (`tsc --noEmit`)
- `npm test` — Run unit and backend integration tests (`tsx --test`)
- `npm run build` — Build production frontend bundle into `dist/`
- `npm start` — Run production server (`NODE_ENV=production`)
