# Implementation Checklist — Bal Bhavan ID Card Management System 2.0

## Phase 1: Repository Audit, Bug Fixes, Auth, Database & Private Storage
- [x] Inspect full repository, run lint, tests, and build
- [x] Document findings in `AUDIT.md`
- [x] Create development branch `feat/bal-bhavan-2.0`
- [x] Create Supabase PostgreSQL SQL migrations (`supabase/migrations/001_initial_schema.sql` + RLS + private storage policies)
- [x] Implement local durable SQLite/JSON-transactional + private-disk-storage backend (with Supabase PostgreSQL/Storage adapter when env credentials are provided)
- [x] Implement authentication & RBAC (`admin`, `teacher`, `printer` roles) with secure HTTP-only session cookies / bearer tokens, password hashing (scrypt), and backend route guards
- [x] Implement private photo storage endpoints (`/api/photos/:id` with auth/signed-token access, sharp/canvas-ready compression, no public exposure, no Base64 in DB records)
- [x] Implement idempotent submission API with Zod server-side validation, structured logging (no PII), and proper error propagation
- [x] Fix critical bugs: remove hardcoded `B+`, `School Van`, `New Delhi` defaults; remove 4s full-payload polling; remove silent storage catches; add local QR code generation (`qrcode`) and `APP_URL` / localhost warning
- [x] Create migration utility for legacy `submissions.json` and IndexedDB records (with dry-run preview)

## Phase 2: Admin Dashboard, Class Management, Teacher Management & Excel Import
- [x] Collapsible Admin Sidebar (Dashboard, Students, Classes & Sections, Teachers, Submissions, Corrections, Photo Verification, ID Card Designer, Print Centre, Import & Export, Reports, Activity History, Settings)
- [x] Top Navigation (School logo/name, Academic session selector, Global search, Notifications bell, User profile, Sign out)
- [x] Live Database-backed Dashboard Statistics (clickable cards opening filtered views, class-wise completion bars, pending queue, recent activity, missing data alerts)
- [x] Class & Section Management (CRUD, dynamic classes Nursery–Class 12 + custom, teacher assignment, expected count, deadlines, remaining students view)
- [x] Teacher Management & Secure Invitations (invite links with expiring revocable tokens, local QR code, WhatsApp message template without PII, disable/revoke/regenerate)
- [x] Student Register & Enhanced Excel/CSV Import (downloadable template, drag-and-drop, column mapping, preview, duplicate detection, invalid row highlighting, failed-row download, update-existing confirmation)

## Phase 3: Mobile-First Teacher Portal & Multi-Step Submission Wizard
- [x] Mobile-first Teacher Portal (class summary, progress counts, tabs: All, Pending, Drafts, Submitted, Corrections, Approved; search; large touch targets)
- [x] 6-Step Student Submission Wizard (Step 1 Student Info, Step 2 Parent/Guardian, Step 3 Address, Step 4 Photographs, Step 5 Review + ID Card Preview, Step 6 Submit + Receipt)
- [x] Auto-save drafts, resume draft, unsaved-changes warning, retry with backoff, connection status indicator, clean reset for next student retaining teacher/class context
- [x] Photo upload & quality checks (camera/gallery/drag-drop, compression, crop/zoom/rotate, resolution/blur/darkness/overexposure/aspect checks with manual review override)

## Phase 4: Admin Review, Approval Workflow, Corrections & Notifications
- [x] Full submission lifecycle (`draft` → `submitted` → `under_review` → `correction_required` → `resubmitted` → `approved` → `ready_to_print` → `printed` → `delivered`)
- [x] Split-screen Review Interface (left: details/contact/address/revision history; right: photos/live ID card preview/validation warnings; bottom: Approve, Request Correction, Save Changes, Prev/Next)
- [x] Field-level correction requests & teacher correction resolution flow; automatic re-approval requirement if approved data changes
- [x] In-app Notification Centre (admin & teacher notifications + WhatsApp reminder templates)

## Phase 5: ID Card Designer, Print Centre, Search/Bulk Ops & Reports
- [x] Preserve Bal Bhavan & Modern School templates & 90×58mm 300 DPI dimensions
- [x] Enhanced ID Card Designer (front/back, live preview, drag-and-drop positioning, alignment guides, undo/redo, zoom, duplicate/save/restore default, template version history, long-name auto-fit, boundary warnings)
- [x] Dedicated Print Centre & Printing Operator Portal (approved-only filter, individual/selected/class/multi-class, front/back/duplex, A4 arrangements, margins, cut marks, bleed, batch numbering, print history, reprints for lost/damaged, delivery tracking, warn on already-printed)
- [x] Searchable, sortable, paginated Student Table + bulk operations (approve eligible, assign teacher, export Excel/PDF, generate print batch, mark delivered, reminder messages)
- [x] Reports & Exports (10 report types, Excel/CSV/PDF + authorized ZIP of photos, date/class filters)

## Phase 6: Academic Year Management, Performance, PWA, Testing & Documentation
- [x] Academic Year Management (create/activate/archive sessions, student promotion with preview, section transfer, inactive status, preserve historical records)
- [x] Performance & Offline Polish (code splitting, lazy photo loading, 1,000+ record performance, PWA manifest/service worker, accessibility)
- [x] Comprehensive Testing (unit, integration, 1,000-record benchmark, browser E2E across 360×800, 390×844, 412×915, 768×1024, 1366×768, 1920×1080, screenshots)
- [x] Complete Documentation (`README.md`, `SETUP.md`, `DEPLOYMENT.md`, `DATABASE.md`, `ADMIN_GUIDE.md`, `TEACHER_GUIDE.md`, `MIGRATION.md`, `TEST_REPORT.md`, `.env.example`)
