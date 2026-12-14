# Bal Bhavan ID Card Management System 2.0

A production-ready school ID card management platform built for **Bal Bhavan International School**, featuring three role-based portals (**Administrator**, **Teacher**, and **Printing Operator**), private photograph storage, a 6-step mobile-first submission wizard, an interactive 90×58mm @ 300 DPI ID card designer, and an A4/duplex Print Centre.

## Key Features
- **Three Permission-Based Portals**:
  - **Admin Portal**: Live database dashboard, class & section management, teacher invitations with local QR codes, bulk Excel/CSV register import, split-screen submission review & field-level correction requests, photo verification, ID card designer, print centre, reports, academic year promotions, and audit logs.
  - **Teacher Portal (Mobile-First)**: Assigned-class register, progress summary, search & status tabs, 6-step student submission wizard with auto-draft saving, client-side photo compression & print-quality checks, live ID card preview, and submission receipts.
  - **Printing Portal**: Restricted to approved/ready-to-print/printed/delivered records, batch generation, A4 sheet & duplex PDF export, and delivery tracking.
- **Database & Private Storage**:
  - Normalized 20-table PostgreSQL schema (`supabase/migrations/001_initial_schema.sql`) with Row-Level Security (RLS) and private Supabase Storage policies.
  - Zero-dependency local ACID SQLite (`node:sqlite` WAL mode) + private disk storage (`data/private_photos`) for immediate local development and self-hosted Node.js deployment.

## Quick Start
```bash
npm install --legacy-peer-deps
npm run dev
```
Open `http://localhost:3000`. See [SETUP.md](./SETUP.md) for environment variables, Supabase configuration, and synthetic development accounts.
