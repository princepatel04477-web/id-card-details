# Legacy Data Migration Guide (`MIGRATION.md`)

## Migrating `submissions.json` and IndexedDB Records
1. Sign in as **Administrator** and open **Settings → Legacy Data Migration**.
2. Click **Dry-Run Preview** to inspect the count of records detected in `submissions.json` without modifying the database.
3. Click **Migrate Record(s)** to import non-duplicate records into the active academic session (`students`, `student_enrollments`, `submissions`).
4. Original `submissions.json` and browser IndexedDB records are **never deleted automatically**; keep them as a backup until you have reconciled counts in the **Student Register**.
