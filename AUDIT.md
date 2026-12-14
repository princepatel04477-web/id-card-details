# Repository Audit — Bal Bhavan ID Card Management System

**Audit Date:** 2026-12-14  
**Branch:** `feat/bal-bhavan-2.0` (branched from `main` at `a06f9c5`)

## 1. Baseline Checks
- `npm install --legacy-peer-deps` succeeded (required due to `esbuild@^0.25.0` vs `vite@8.4.3` optional peer `esbuild@^0.27.0 || ^0.28.0`).
- `npm run lint` (`tsc --noEmit`): **PASS** (0 errors).
- `npm test` (`tsx --test src/**/*.test.ts`): **PASS** (17/17 tests passing).
- `npm run build` (`vite build`): **PASS** (builds `dist/`, with a 2,600 kB main bundle warning).

## 2. Architecture & Existing Capabilities
- **Backend (`server.ts`, 562 lines):** Express + Vite middleware server on port `3000`.
  - `POST /api/gemini/extract`: Optional Gemini OCR/photo-box extraction for scanned paper forms (uses `GEMINI_API_KEY`).
  - `GET /api/submissions`, `POST /api/submissions`, `DELETE /api/submissions/:id`: Unauthenticated JSON file persistence (`submissions.json`).
- **Frontend (`src/App.tsx`, 1,071 lines):** Monolithic root component managing all state, IndexedDB persistence (`idb-keyval`), polling, OCR, and v2 screens (`Navbar`, `UploadScreen`, `CheckCardsScreen`, `PrintScreen`, `SchoolDesignModal`, `SettingsModal`, `ShareTeacherLinkModal`, `TeacherSubmissionPortal`).
- **Working Core Utilities (to preserve & reuse):**
  - `src/utils/cardTemplates.ts` (607 lines) & `src/utils/cardRenderer.ts` (800 lines): Accurate 90mm × 58mm (1063×685px @ 300 DPI) Bal Bhavan & Modern School ID card templates, Roman numeral class formatting, and Canvas rendering.
  - `src/utils/cardPrintExport.ts` (274 lines): A4 sheet layout (5 rows × 2 sides) & PDF/ZIP export.
  - `src/utils/crop.ts`, `src/utils/excelImport.ts`, `src/utils/excelExport.ts`, `src/utils/csvExport.ts`, `src/utils/docxExport.ts`, `src/utils/pdf.ts`, `src/utils/validation.ts`.
  - Legacy v1 components (`src/components/ReviewScreen.tsx`, `src/components/idcards/*`, `src/components/UploadQueue.tsx`, `src/components/ScanViewer.tsx`) are largely superseded by `src/components/v2/*` and partially dead code.

## 3. Verified Critical Issues (Confirmed in Source Code)
1. **Unauthenticated `submissions.json` flat-file storage (`server.ts:443-540`):** All teacher submissions are stored in a single `submissions.json` file with no database, no transactions, no idempotency, and no authentication.
2. **Silent storage failures (`server.ts:481-487`):** `saveTeacherSubmissions()` catches and swallows all `fs.writeFileSync` errors silently (`// storage fallback`), while `POST /api/submissions` still returns `{ success: true }`.
3. **Missing authentication & authorization (`server.ts`, `App.tsx:75-81`):** Teacher mode is toggled via `?mode=teacher-form` URL query parameter; anyone can access the Admin portal by removing the query param or clicking `onExitToAdmin`. No Admin, Teacher, or Printing Operator roles exist.
4. **Browser-specific IndexedDB storage (`src/utils/storage.ts`, `App.tsx:226-247`):** Approved/edited student records live only in the admin's local IndexedDB (`icard_form_*`), causing cross-device sync failures and data loss risk.
5. **Excessive 4-second full-list polling (`App.tsx:130-223`):** Polls `GET /api/submissions` every 4s, fetching all submissions including full Base64 photos repeatedly.
6. **Large Base64 photographs in JSON & state (`TeacherSubmissionPortal.tsx:70-84`, `server.ts:462-467`):** Raw `FileReader.readAsDataURL` images are stored directly inside JSON payloads and `submissions.json` without compression, resizing, or private file storage.
7. **Duplicate submissions & no idempotency (`server.ts:502-527`):** `POST /api/submissions` always prepends a new record with a new timestamp ID; double-taps or retries create duplicates.
8. **Teacher links generated from `window.location.origin` & third-party QR API (`ShareTeacherLinkModal.tsx:71-96`):** Generates `localhost` links when run locally and sends the URL to `https://api.qrserver.com/v1/create-qr-code/` instead of generating QR codes locally.
9. **Hardcoded/inappropriate form defaults (`TeacherSubmissionPortal.tsx:46-47, 56` and `server.ts:515-518`):**
   - `bloodGroup` defaults to `'B+'` in `TeacherSubmissionPortal.tsx:46`.
   - `modeOfTransport` defaults to `'School Van'` in `TeacherSubmissionPortal.tsx:47` and `'Walker'` in `server.ts:518`.
   - `city` defaults to `'New Delhi'` in `TeacherSubmissionPortal.tsx:56` and `server.ts:515`.
10. **Form data & missing confirmation/draft recovery (`TeacherSubmissionPortal.tsx:154-168`):** No auto-draft saving, no resume draft, no unsaved-changes warning, no server receipt ID, and single-page long form.
11. **Missing server-side validation (`server.ts:495-501`):** Only checks `if (!body.studentName)`. Does not validate DOB, phone numbers, PIN code, blood group, or academic session.
12. **Inconsistent academic session handling (`App.tsx:86`, `server.ts:517`):** Hardcoded `'2026-27'` default with no `academic_sessions` table or active session enforcement.
13. **No offline/slow-network resilience:** No retry with backoff, no connection status indicator, no offline draft queue, and no image compression before upload.
