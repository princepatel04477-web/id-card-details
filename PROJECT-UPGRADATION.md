# PROJECT: BAL BHAVAN ID CARD MANAGEMENT SYSTEM 2.0

Repository:
https://github.com/princepatel04477-web/id-card-details.git

Act as a senior full-stack software architect, product designer,
database engineer, UI/UX specialist and QA engineer.

Your responsibility is to transform my existing application into
a production-ready, professional school ID card management system.

I am building this application for Bal Bhavan International School.
Teachers need to submit student information and photographs through
their mobile phones. Administrators need to verify details, manage
corrections, generate ID cards and print them in bulk.

You have permission to make architectural improvements, redesign
interfaces, refactor code and implement new features within this
repository.

Do not stop after creating an implementation plan.
Actually implement the complete application.

====================================================
1. FIRST UNDERSTAND THE EXISTING PROJECT
====================================================

Before modifying anything:

- Read AGENTS.md and applicable project instructions.
- Inspect the complete repository.
- Understand the existing architecture and dependencies.
- Inspect server.ts, App.tsx and all components.
- Inspect TeacherSubmissionPortal.tsx.
- Inspect ShareTeacherLinkModal.tsx.
- Understand existing photo cropping and extraction.
- Understand existing ID card rendering and templates.
- Understand existing Excel and PDF functionality.
- Inspect IndexedDB and JSON file storage.
- Run the existing application.
- Run existing tests and type checking.
- Identify broken features, incomplete features and dead code.
- Document your findings in AUDIT.md.
- Create an implementation checklist in TASKS.md.
- Create a separate development branch.
- Preserve existing uncommitted work.

Do not blindly rebuild everything from scratch.

Reuse functional components wherever practical.
Refactor components that are difficult to maintain.
Preserve existing ID card templates and accurate print dimensions.

====================================================
2. FIX EXISTING CRITICAL PROBLEMS
====================================================

Investigate and resolve the following issues identified during
an earlier source-code review.

- Teacher submissions stored in submissions.json.
- Silent storage failures.
- Success messages appearing before durable storage is confirmed.
- Missing authentication and authorization.
- Teacher access to admin functionality.
- Browser-specific storage of important records.
- Excessive polling of all submissions every four seconds.
- Large Base64 photographs transferred repeatedly.
- Duplicate submissions.
- Incorrect synchronization across devices.
- Teacher links generated from localhost.
- Missing submission acknowledgements.
- Form data carrying over to the next student.
- Blood group automatically defaulting to B+.
- Transport automatically defaulting to School Van.
- City automatically defaulting to New Delhi.
- Missing server-side validation.
- Inconsistent academic session handling.
- Poor handling of slow internet connections.
- Potential failures during large photo uploads.

Verify these findings against the current code before changing it.

Never silently ignore a storage or network failure.

Never display a successful submission unless the server has
confirmed that the record was saved.

====================================================
3. TECHNOLOGY AND ARCHITECTURE
====================================================

Preferred technology stack:

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- Lucide React
- Motion for subtle animations
- React Hook Form
- Zod validation
- TanStack Query where appropriate

Backend:
- Node.js
- Express
- Supabase PostgreSQL
- Supabase Authentication
- Supabase private Storage
- Supabase Realtime where beneficial

Keep existing libraries when they already solve the requirement.

Create a clean, maintainable architecture with:

- Reusable UI components
- Typed API services
- Authentication services
- Database services
- Centralized error handling
- Shared validation schemas
- Custom React hooks
- Feature-based organization
- Proper loading and error states
- Database migrations
- Environment configuration
- Structured logging without sensitive personal data

Break down excessively large components, especially App.tsx.

Use stable, compatible package versions.

If Supabase credentials are unavailable, implement the complete
integration, SQL migrations and a local development environment
using synthetic data.

Never invent credentials.
Never expose service-role credentials in frontend code.
Never present demo data as successfully persisted production data.

====================================================
4. THREE SEPARATE USER PORTALS
====================================================

Create three permission-based portals.

A. ADMIN PORTAL

Administrators can:

- Manage students
- Manage teachers
- Manage classes and sections
- Manage academic sessions
- Review submissions
- Approve or reject submissions
- Request corrections
- Manage photographs
- Design ID cards
- Generate printing batches
- Export reports
- Manage school settings
- View activity history
- Manage authorized user access

B. TEACHER PORTAL

Teachers can:

- Sign in securely
- Access assigned classes only
- View their assigned student register
- Add authorized students
- Complete student information
- Upload photographs
- Save drafts
- Resume incomplete forms
- Review submitted information
- Respond to correction requests
- Track individual submission status
- Track class completion progress

Teachers must never gain administrator privileges through
URL changes or frontend navigation.

C. PRINTING PORTAL

Printing operators can:

- View approved records only
- Generate print batches
- Download authorized print-ready PDFs
- Mark cards as printed
- Record reprints

They must not have unnecessary access to student information,
teacher management or administrative settings.

Enforce permissions on the backend and database.

====================================================
5. PROFESSIONAL UI/UX REDESIGN
====================================================

Redesign the application into a premium, modern school
administration dashboard.

Design direction:

- Clean and professional
- Modern SaaS dashboard
- Light, spacious interface
- Navy blue primary colour
- Royal blue accent
- White cards
- Soft grey backgrounds
- Subtle borders and shadows
- Consistent typography
- Clear visual hierarchy
- Comfortable spacing
- Professional icons
- Smooth, restrained animations

Suggested colours:

Primary: #1E3A8A
Accent: #2563EB
Background: #F8FAFC
Success: #16A34A
Warning: #F59E0B
Danger: #DC2626
Text: #0F172A

Use Inter or another high-quality readable font.

Avoid:

- Excessive gradients
- Excessive glassmorphism
- Large unnecessary headings
- Overly rounded everything
- Decorative clutter
- Generic AI-generated dashboard appearance
- Too many nested cards
- Non-functional buttons
- Placeholder functionality

Make every screen feel like a professionally designed product.

Support:

- Desktop
- Laptop
- Tablet
- Android mobile
- iPhone
- Touchscreen interaction
- Keyboard navigation
- Accessible colour contrast

Teacher-facing screens must be mobile-first.

====================================================
6. ADMIN DASHBOARD
====================================================

Create a collapsible sidebar containing:

- Dashboard
- Students
- Classes & Sections
- Teachers
- Submissions
- Corrections
- Photo Verification
- ID Card Designer
- Print Centre
- Import & Export
- Reports
- Activity History
- Settings

Top navigation:

- School logo and name
- Academic session selector
- Global search
- Notifications
- User profile
- Sign out

Dashboard statistics:

- Total students
- Total teachers
- Submitted forms
- Pending forms
- Incomplete drafts
- Awaiting approval
- Approved students
- Correction requests
- Missing photographs
- Ready to print
- Printed cards
- Delivered cards

Create:

- Class-wise completion progress bars
- Submission trends
- Recent submissions
- Pending approval queue
- Missing data alerts
- Recent activity
- Quick actions
- Completion percentage

All dashboard statistics must come from actual database records.

Clicking any statistic should open the corresponding filtered list.

====================================================
7. CLASS AND SECTION MANAGEMENT
====================================================

Allow administrators to create and manage:

- Academic year
- Class
- Section
- Assigned teacher
- Expected student count
- Submission deadline
- Submission availability

Support classes such as:

- Nursery
- LKG
- UKG
- Class 1 through Class 12

Do not hardcode these classes.

Allow custom class names and sections.

Example:

Class 2-A

Total Students: 42
Submitted: 35
Pending: 5
Corrections: 2
Approved: 30

Allow administrators to open a class and immediately see
which students are remaining.

====================================================
8. STUDENT REGISTER AND EXCEL IMPORT
====================================================

This is one of the highest-priority features.

Administrators should be able to upload the existing school
student register through Excel or CSV.

Supported columns:

- Admission number
- Roll number
- Student name
- Class
- Section
- Date of birth
- Parent or guardian name
- Contact number
- Academic session

Implement:

- Downloadable Excel template
- Drag-and-drop upload
- Column mapping
- Import preview
- Validation
- Duplicate detection
- Invalid row highlighting
- Import summary
- Failed-row download
- Update existing records with confirmation
- Safe cancellation before committing imports

After importing, automatically organize students by class
and make them available to assigned teachers.

Teachers should select a student from the existing register,
verify their information and complete missing details.

Avoid unnecessary manual data entry.

====================================================
9. TEACHER MANAGEMENT AND SHARING
====================================================

Create a teacher management screen.

Store:

- Teacher name
- Email
- Optional mobile number
- Assigned classes
- Assigned sections
- Account status
- Submission progress
- Last activity

Allow administrators to:

- Invite teachers
- Assign classes
- Disable access
- Revoke invitations
- Regenerate invitations
- Copy invitation links
- Generate QR codes locally
- Prepare WhatsApp invitation messages

Use secure, expiring, revocable invitation links.

Never include sensitive student information in invitation URLs,
QR codes or WhatsApp messages.

Do not use third-party QR image APIs for confidential links.

Generate links using the configured public application URL.

Provide a warning if the application is running on localhost.

====================================================
10. MOBILE-FIRST TEACHER PORTAL
====================================================

The teacher portal should be extremely simple.

Example:

Welcome, Teacher
Class 2-A
Academic Session 2026-27

42 Total Students
32 Submitted
7 Remaining
3 Corrections

[Continue Draft]
[Add Student]

Search Student...

Tabs:

- All
- Pending
- Drafts
- Submitted
- Corrections
- Approved

Each student entry should display:

- Student photograph or initials
- Student name
- Admission number
- Roll number
- Current status
- Appropriate action button

Use large touch targets and clear instructions.

Keep the interface understandable for teachers who are
not technically experienced.

====================================================
11. MULTI-STEP STUDENT SUBMISSION FORM
====================================================

Replace the long form with a well-designed step-by-step wizard.

STEP 1 — Student Information

- Admission number
- Roll number
- Student full name
- Date of birth
- Class
- Section
- Academic session
- Blood group
- Transport mode

STEP 2 — Parent or Guardian Information

- Father's name
- Father's mobile number
- Mother's name
- Mother's mobile number
- Guardian name
- Guardian relationship
- Guardian mobile number
- Emergency contact

STEP 3 — Address

- Address line 1
- Address line 2
- City
- State
- PIN code

STEP 4 — Photographs

- Student photograph
- Father photograph
- Mother photograph
- Authorized pickup person photograph

STEP 5 — Review

- Complete student details
- Uploaded photographs
- ID card preview
- Validation summary
- Edit individual sections

STEP 6 — Submit

- Confirmation checkbox
- Submit button
- Upload progress
- Server confirmation
- Unique submission receipt
- Submit next student
- Return to dashboard

Requirements:

- Automatic draft saving
- Resume draft
- Previous and Next navigation
- Clear progress indicator
- Field-level validation
- Helpful error messages
- Prevent accidental double submissions
- Preserve progress during network failures
- Retry failed submissions
- Warn before leaving unsaved changes
- Never clear data before confirmed submission
- Reset all student-specific information for the next student
- Retain only verified teacher and class context

Do not assume every child has both parents available.

Allow the school to configure required fields.

Do not default blood group to any medical value.
Provide an Unknown option.

Do not invent or automatically infer sensitive information.

====================================================
12. PHOTO MANAGEMENT SYSTEM
====================================================

Improve the existing photo upload and cropping functionality.

Support:

- Mobile camera capture
- Gallery selection
- Drag-and-drop upload
- JPEG
- PNG
- WebP
- HEIC where supported
- Automatic image orientation correction
- Image compression
- Image resizing appropriate for print quality
- Manual cropping
- Zoom
- Rotation
- Repositioning
- Replace photograph
- Remove photograph
- Side-by-side preview
- Upload progress
- Retry failed uploads

Add photo quality checks:

- Insufficient resolution
- Excessive blur
- Very dark photographs
- Overexposed photographs
- Incorrect aspect ratio

Allow manual review when quality checks are uncertain.

Store photographs in private object storage.

Store file references in the database instead of large Base64
strings.

Use authorized, short-lived access URLs where necessary.

Never publicly expose student or family photographs.

Do not introduce facial recognition or biometric identification.

====================================================
13. SUBMISSION AND APPROVAL WORKFLOW
====================================================

Implement the following lifecycle:

Draft
→ Submitted
→ Under Review
→ Correction Required
→ Resubmitted
→ Approved
→ Ready to Print
→ Printed
→ Delivered

Allow direct approval when corrections are unnecessary.

Create a professional review interface.

Left side:
- Student information
- Contact details
- Address
- Submission history

Right side:
- Photographs
- Live ID card preview
- Validation warnings

Bottom actions:

- Approve
- Request Correction
- Save Changes
- Previous Student
- Next Student

Allow administrators to request corrections for specific fields.

Example:

- Student photograph is blurry.
- Date of birth needs verification.
- Parent mobile number is incomplete.
- Student name spelling requires correction.

Teachers should see exactly what needs correction and update
the relevant fields.

Maintain revision history.

If approved information changes, require reapproval before printing.

====================================================
14. ID CARD DESIGNER
====================================================

Preserve the existing Bal Bhavan ID card design.

Improve the designer with:

- Front and back design
- Live preview
- Drag-and-drop positioning
- Text alignment
- Font selection
- Font size
- Font weight
- Text colour
- Photo position
- Photo dimensions
- Background upload
- School logo
- Signature
- Borders
- Element alignment guides
- Undo and redo
- Duplicate template
- Save template
- Restore default
- Template version history
- Zoom in and out

Support automatic fitting for long student names.

Provide warnings when content exceeds print boundaries.

Allow administrators to configure which student fields
appear on the card.

Maintain accurate physical printing dimensions.

Ensure the preview and exported PDF match.

Do not remove existing functional design customization.

====================================================
15. PRINT CENTRE
====================================================

Build a dedicated printing workflow.

Features:

- Print individual cards
- Print selected students
- Print entire class
- Print multiple classes
- Filter approved records
- Front-only printing
- Back-only printing
- Duplex printing
- A4 sheet arrangements
- Configurable margins
- Cutting marks
- Bleed settings
- Alignment controls
- High-resolution export
- Print-ready PDF
- Card preview before export
- Batch numbering
- Print history
- Reprint functionality
- Lost card replacement
- Damaged card replacement

Prevent accidental printing of unapproved records.

Warn before printing previously printed records.

Track:

- Printed date
- Printed by
- Batch ID
- Number of copies
- Reprint reason
- Delivery status

Process large batches efficiently without freezing the browser.

====================================================
16. SEARCH, FILTERS AND BULK OPERATIONS
====================================================

Implement searchable, sortable and paginated student tables.

Search by:

- Student name
- Admission number
- Roll number
- Class
- Section

Filters:

- Academic session
- Assigned teacher
- Submission status
- Approval status
- Missing photographs
- Correction required
- Printing status
- Delivery status
- Submission date

Bulk operations:

- Approve eligible records
- Assign teacher
- Export Excel
- Generate PDF
- Generate print batch
- Mark as delivered
- Prepare reminder messages

Require confirmation for destructive or high-impact bulk actions.

====================================================
17. NOTIFICATIONS AND REMINDERS
====================================================

Create an in-app notification centre.

Notify administrators about:

- New submissions
- Updated submissions
- Resubmitted corrections
- Failed imports
- Pending approvals
- Approaching deadlines

Notify teachers about:

- Correction requests
- Approval
- Pending submissions
- Submission deadlines

Provide WhatsApp-ready reminder templates.

Do not automatically send real external messages without
explicit authorization.

====================================================
18. REPORTS AND EXPORTS
====================================================

Add reports for:

- Student register
- Class-wise completion
- Teacher-wise completion
- Pending student list
- Missing photographs
- Pending corrections
- Approved records
- Print history
- Delivered cards
- Reprints

Export formats:

- Excel
- CSV
- PDF
- Authorized ZIP archive of photographs

Allow date and class filters.

Generate clean professional reports with school branding.

====================================================
19. ACADEMIC YEAR MANAGEMENT
====================================================

Allow administrators to:

- Create academic sessions
- Set the active session
- Archive previous sessions
- Promote students to the next class
- Transfer students between sections
- Mark students as inactive
- Review previous information
- Request updated photographs
- Preserve previous ID card history

Never overwrite historical academic records during promotion.

Provide a promotion preview before applying changes.

====================================================
20. DATABASE DESIGN
====================================================

Design a normalized PostgreSQL database.

Consider the following tables:

- schools
- profiles
- user_roles
- academic_sessions
- classes
- sections
- teacher_assignments
- students
- student_enrollments
- guardians
- student_photos
- submissions
- submission_revisions
- correction_requests
- teacher_invitations
- card_templates
- card_template_versions
- print_batches
- print_batch_items
- notifications
- activity_logs
- school_settings

Adjust the schema when appropriate.

Implement:

- UUID primary keys
- Foreign keys
- Appropriate indexes
- Unique admission-number constraints
- Academic session constraints
- Created and updated timestamps
- Database transactions
- Idempotent submission handling
- Row-level security
- Private storage policies
- Appropriate record retention
- Safe migrations
- Synthetic development seed data

Create migration utilities for existing submissions.json
and IndexedDB records.

Provide a dry-run migration preview and reconcile record
counts before considering migration complete.

Never delete existing records automatically.

====================================================
21. PRIVACY AND RELIABILITY
====================================================

This application handles children's personal information.

Treat privacy as a central product requirement.

Implement:

- Secure authentication
- Role-based authorization
- Server-side validation
- Private photograph storage
- Restricted teacher access
- Secure session management
- Appropriate request limits
- Audit logs
- Backup and recovery procedures
- Configurable data retention
- Safe error reporting
- Minimal collection of personal information
- Appropriate privacy notices
- No personal information in analytics or debug logs

Do not transmit real student data to external AI providers
without authorized school approval and appropriate safeguards.

Keep AI extraction optional.

Allow a fully manual workflow without an AI API key.

Use synthetic student records during development and testing.

====================================================
22. PERFORMANCE AND OFFLINE EXPERIENCE
====================================================

Optimize the application for schools with unreliable internet.

Implement:

- Pagination
- Lazy-loaded photographs
- Thumbnail previews
- Image compression
- Incremental synchronization
- Efficient database queries
- Cached non-sensitive reference information
- Debounced search
- Retry with backoff
- Loading skeletons
- Connection status indicator
- Safe draft recovery
- Code splitting
- Background processing for heavy exports

Avoid downloading all student photographs repeatedly.

Avoid storing sensitive student data indefinitely on shared
devices.

Provide installable PWA functionality where practical.

Never report that an offline submission has reached the server
until synchronization has been confirmed.

====================================================
23. TESTING AND QUALITY ASSURANCE
====================================================

Do not consider a feature finished simply because it compiles.

Run:

- TypeScript checks
- Existing unit tests
- New unit tests
- Integration tests
- End-to-end browser tests
- Production build
- Mobile responsive checks

Use the Antigravity browser agent to run and visually inspect
the application.

Follow AGENTS.md for Android device exploration and mobile
test authoring where applicable.

Test at these viewport sizes:

- 360 × 800
- 390 × 844
- 412 × 915
- 768 × 1024
- 1366 × 768
- 1920 × 1080

Verify complete user journeys using synthetic records:

1. Administrator creates a class.
2. Administrator imports an Excel register.
3. Administrator assigns a teacher.
4. Teacher signs in.
5. Teacher selects an assigned student.
6. Teacher fills the form.
7. Teacher uploads photographs.
8. Teacher saves and resumes a draft.
9. Teacher submits successfully.
10. Administrator receives the submission.
11. Administrator requests a correction.
12. Teacher corrects and resubmits.
13. Administrator approves the record.
14. ID card preview is generated.
15. Print-ready PDF is generated.
16. Administrator records printing and delivery.

Also verify:

- Invalid form data
- Duplicate submission handling
- Interrupted internet connection
- Failed photo uploads
- Browser refresh during form completion
- Multiple browser sessions
- Long student names
- Missing optional fields
- Large student imports
- Large printing batches
- Role-appropriate access
- Data persistence after application restart

Test with at least 1,000 synthetic student records for
performance evaluation where feasible.

Capture screenshots of major completed screens.

Fix discovered issues and repeat testing.

Clearly distinguish passed, failed and unexecuted tests.

====================================================
24. DOCUMENTATION AND DEPLOYMENT
====================================================

Create the following documentation:

- README.md
- AUDIT.md
- TASKS.md
- SETUP.md
- DEPLOYMENT.md
- DATABASE.md
- ADMIN_GUIDE.md
- TEACHER_GUIDE.md
- MIGRATION.md
- TEST_REPORT.md
- .env.example

Provide clear instructions for:

- Local development
- Supabase project configuration
- Database migrations
- Private storage configuration
- Authentication setup
- First administrator creation
- Production deployment
- Public application URL
- Backup and recovery
- Existing data migration

Make the application deployment-ready for a suitable
Node.js hosting platform.

Do not deploy publicly, purchase services, push to GitHub
or modify production data without explicit approval.

====================================================
25. EXECUTION PRIORITIES
====================================================

Execute the implementation in this order:

PHASE 1
- Repository audit
- Existing bug fixes
- Authentication
- Database
- Private storage
- Reliable submission handling

PHASE 2
- Admin dashboard
- Class management
- Teacher management
- Student register
- Excel import

PHASE 3
- Mobile teacher portal
- Multi-step form
- Photo uploads
- Draft recovery
- Submission tracking

PHASE 4
- Admin review
- Approval workflow
- Correction requests
- Notifications

PHASE 5
- ID card designer improvements
- Print centre
- Reports
- Bulk operations

PHASE 6
- Academic year management
- Performance optimization
- Responsive polish
- Accessibility
- Testing
- Documentation

Keep TASKS.md updated throughout implementation.

If context becomes limited, maintain a progress document
containing completed work, remaining work and important
architectural decisions so implementation can continue
without losing context.

====================================================
26. AUTONOMOUS WORKING INSTRUCTIONS
====================================================

- Make sensible engineering decisions independently.
- Do not ask me about every minor design decision.
- Do not stop after planning.
- Do not stop after building the dashboard.
- Do not create only a frontend mockup.
- Do not leave non-functional buttons.
- Do not hardcode dashboard statistics.
- Do not use fake API success responses.
- Do not remove useful existing features.
- Do not introduce unnecessary dependencies.
- Do not rewrite working code without a reason.
- Do not leave incomplete TODO implementations.
- Do not claim that untested features work.
- Do not expose credentials.
- Do not use real children's information for testing.
- Do not make irreversible changes without approval.

When a credential or external service is unavailable,
complete all independent implementation work first, then
clearly explain the remaining configuration requirement.

You may introduce additional useful features if they solve
real problems for school administrators, teachers or printing
operators.

Prioritize reliability, simplicity and usability over feature
quantity.

====================================================
27. FINAL DELIVERY
====================================================

At completion, provide:

1. Summary of the original problems.
2. List of all implemented features.
3. Important architectural changes.
4. Screenshots of completed interfaces.
5. Database setup instructions.
6. Environment variables required.
7. Commands to run the application.
8. Test results.
9. Production deployment instructions.
10. Any remaining limitations or blockers.

The expected result is a polished, maintainable, working
school ID card management application that teachers can
comfortably use on their phones and administrators can
use to manage thousands of student ID cards.

Start by inspecting the existing repository now.
Then proceed through implementation, verification and delivery.