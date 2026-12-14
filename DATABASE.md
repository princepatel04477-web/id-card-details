# Database Schema & Architecture (`DATABASE.md`)

The database schema is defined in `supabase/migrations/001_initial_schema.sql` (PostgreSQL with Row-Level Security) and mirrored in `server/db.ts` (SQLite WAL mode with foreign keys enabled).

## Core Tables
- `schools` & `school_settings`: Multi-tenant school metadata, configurable required fields, retention days, `public_app_url`, and `allow_ai_extraction`.
- `profiles` & `user_roles`: Staff accounts with `scrypt` password hashes and RBAC roles (`admin`, `teacher`, `printer`).
- `academic_sessions`: Tracks academic years (`2025-26`, `2026-27`, etc.) with `is_active` and `is_archived` flags.
- `classes` & `sections`: Dynamic class hierarchy (Nursery–Class 12 or custom), expected counts, deadlines, and `submissions_open`.
- `teacher_assignments` & `teacher_invitations`: Maps teachers to assigned sections and stores SHA-256 hashed, expiring, revocable invitation tokens.
- `students` & `student_enrollments`: Separates canonical student identity (`admission_number` unique per school) from per-session enrollment (`roll_number`, `section_id`, `address`, `status`) so promotions never overwrite historical records.
- `guardians`: Stores father, mother, guardian, and emergency contacts independently.
- `student_photos`: Stores private storage paths, dimensions, and quality check metadata (no Base64 blobs in DB).
- `submissions`, `submission_revisions`, `correction_requests`: Tracks the 9-stage lifecycle (`draft` → `submitted` → `under_review` → `correction_required` → `resubmitted` → `approved` → `ready_to_print` → `printed` → `delivered`) with idempotent `client_submission_id` and unique `receipt_number`.
- `card_templates` & `card_template_versions`: Versioned 90×58mm card layouts.
- `print_batches` & `print_batch_items`: Tracks batch numbers, print modes, reprint reasons, printed timestamps, and delivery status.
- `notifications` & `activity_logs`: In-app alerts and privacy-safe audit logs.
