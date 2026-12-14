import test from 'node:test';
import assert from 'node:assert/strict';
import { db, initDatabaseSchema, newId, nowIso, withTransaction } from './db';
import { seedDevelopmentData } from './seed';

test('Performance Benchmark: 1,000+ synthetic student records paginated query', (t) => {
  initDatabaseSchema();
  seedDevelopmentData();

  t.after(() => {
    db.prepare(`DELETE FROM students WHERE admission_number LIKE 'BB-PERF-%'`).run();
  });

  const school = db.prepare('SELECT id FROM schools LIMIT 1').get() as { id: string };
  const session = db
    .prepare('SELECT id FROM academic_sessions WHERE school_id = ? AND is_active = 1 LIMIT 1')
    .get(school.id) as { id: string };
  const section = db
    .prepare('SELECT id FROM sections WHERE school_id = ? AND session_id = ? LIMIT 1')
    .get(school.id, session.id) as { id: string };

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM students WHERE school_id = ?').get(school.id) as { cnt: number }
  ).cnt;

  const targetInsert = Math.max(0, 1000 - existingCount);
  const now = nowIso();
  const insertStart = Date.now();

  if (targetInsert > 0) {
    withTransaction(() => {
      for (let i = 0; i < targetInsert; i++) {
        const sid = newId();
        const eid = newId();
        const subId = newId();
        const adm = `BB-PERF-${String(i + 1).padStart(4, '0')}`;
        db.prepare(
          `INSERT INTO students (id, school_id, admission_number, full_name, date_of_birth, blood_group, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, '01/01/2017', 'Unknown', 1, ?, ?)`
        ).run(sid, school.id, adm, `SYNTHETIC STUDENT ${i + 1}`, now, now);

        db.prepare(
          `INSERT INTO student_enrollments (id, school_id, student_id, session_id, section_id, roll_number, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        ).run(eid, school.id, sid, session.id, section.id, String(i + 1), now, now);

        db.prepare(
          `INSERT INTO submissions (id, school_id, student_id, enrollment_id, session_id, section_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?, ?)`
        ).run(subId, school.id, sid, eid, session.id, section.id, now, now);
      }
    });
  }

  const insertMs = Date.now() - insertStart;
  const queryStart = Date.now();
  const pageRows = db
    .prepare(
      `SELECT sub.id, st.full_name, st.admission_number, sub.status
       FROM submissions sub
       JOIN students st ON st.id = sub.student_id
       WHERE sub.school_id = ? AND sub.session_id = ?
       ORDER BY sub.updated_at DESC
       LIMIT 25 OFFSET 0`
    )
    .all(school.id, session.id);
  const queryMs = Date.now() - queryStart;

  const totalCount = (
    db.prepare('SELECT COUNT(*) AS cnt FROM students WHERE school_id = ?').get(school.id) as { cnt: number }
  ).cnt;

  assert.ok(totalCount >= 1000, `Expected >= 1000 students, got ${totalCount}`);
  assert.equal(pageRows.length, 25);
  assert.ok(queryMs < 100, `Expected paginated query < 100ms, got ${queryMs}ms`);
  console.log(`Benchmark: ${totalCount} students (inserted ${targetInsert} in ${insertMs}ms, paginated query in ${queryMs}ms)`);
});
