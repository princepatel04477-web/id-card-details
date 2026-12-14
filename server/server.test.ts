import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server';
import { seedDevelopmentData } from './seed';

let server: http.Server;
let baseUrl = '';

async function request(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

test('Phase 1 Backend Integration Suite', async (t) => {
  process.env.NODE_ENV = 'test';
  const app = createApp();
  seedDevelopmentData();

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  t.after(() => {
    server.closeAllConnections?.();
    server.close();
  });

  await t.test('unauthenticated requests are rejected with 401', async () => {
    const r1 = await request('/api/admin/dashboard');
    assert.equal(r1.status, 401);
    const r2 = await request('/api/students');
    assert.equal(r2.status, 401);
    const r3 = await request('/api/photos/non-existent');
    assert.equal(r3.status, 401);
  });

  let adminToken = '';
  let teacherToken = '';
  let printerToken = '';

  await t.test('admin, teacher, and printer login succeed with RBAC roles', async () => {
    const a = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@balbhavan.edu.in', password: 'Admin@2026' },
    });
    assert.equal(a.status, 200);
    adminToken = String(a.json.token);
    assert.ok(adminToken.length > 10);

    const tc = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'teacher@balbhavan.edu.in', password: 'Teacher@2026' },
    });
    assert.equal(tc.status, 200);
    teacherToken = String(tc.json.token);

    const pr = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'printer@balbhavan.edu.in', password: 'Printer@2026' },
    });
    assert.equal(pr.status, 200);
    printerToken = String(pr.json.token);
  });

  await t.test('RBAC blocks teacher and printer from admin routes', async () => {
    const r1 = await request('/api/admin/dashboard', { token: teacherToken });
    assert.equal(r1.status, 403);
    const r2 = await request('/api/admin/settings', { token: printerToken });
    assert.equal(r2.status, 403);
  });

  await t.test('teacher only sees assigned class students & printer only sees approved+ records', async () => {
    const tStudents = await request('/api/students?pageSize=100', { token: teacherToken });
    assert.equal(tStudents.status, 200);
    const tItems = tStudents.json.items as Array<{ classSection: string }>;
    assert.ok(tItems.length > 0);
    for (const item of tItems) {
      assert.ok(['Class 2-A', 'Class 5-B'].includes(item.classSection));
    }

    const pStudents = await request('/api/students?pageSize=100', { token: printerToken });
    assert.equal(pStudents.status, 200);
    const pItems = pStudents.json.items as Array<{ status: string }>;
    for (const item of pItems) {
      assert.ok(['approved', 'ready_to_print', 'printed', 'delivered'].includes(item.status));
    }
  });

  await t.test('idempotent submission prevents duplicate records and validates input', async () => {
    const invalid = await request('/api/submissions', {
      method: 'POST',
      token: teacherToken,
      body: {
        admissionNumber: 'BB-TEST-99',
        studentName: 'TEST STUDENT',
        fatherMobile: '12345', // invalid 5 digits
        action: 'save_draft',
      },
    });
    assert.equal(invalid.status, 400);

    const clientSubmissionId = `test-idem-${Date.now()}`;
    const first = await request('/api/submissions', {
      method: 'POST',
      token: teacherToken,
      body: {
        clientSubmissionId,
        admissionNumber: `BB-IDEM-${Date.now()}`,
        studentName: 'IDEMPOTENT TEST STUDENT',
        dateOfBirth: '10/05/2018',
        bloodGroup: 'Unknown',
        fatherMobile: '9876543210',
        action: 'save_draft',
      },
    });
    assert.equal(first.status, 200);
    const sub1 = first.json.submission as { id: string };

    const second = await request('/api/submissions', {
      method: 'POST',
      token: teacherToken,
      body: {
        clientSubmissionId,
        admissionNumber: `BB-IDEM-${Date.now()}`,
        studentName: 'IDEMPOTENT TEST STUDENT',
        dateOfBirth: '10/05/2018',
        bloodGroup: 'Unknown',
        fatherMobile: '9876543210',
        action: 'save_draft',
      },
    });
    assert.equal(second.status, 200);
    assert.equal(second.json.duplicatePrevented, true);
    assert.equal((second.json.submission as { id: string }).id, sub1.id);
  });

  await t.test('private photo upload & authorized retrieval works', async () => {
    const tStudents = await request('/api/students?pageSize=1', { token: teacherToken });
    const firstStudent = (tStudents.json.items as Array<{ studentId: string }>)[0];
    // 1x1 valid PNG data URL
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const up = await request('/api/photos/upload', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId: firstStudent.studentId,
        role: 'student',
        dataUrl: tinyPng,
        width: 300,
        height: 400,
      },
    });
    assert.equal(up.status, 200);
    const photoUrl = String(up.json.url);
    assert.ok(photoUrl.startsWith('/api/photos/'));

    // Unauthenticated fetch must fail
    const unauthImg = await fetch(`${baseUrl}${photoUrl}`);
    assert.equal(unauthImg.status, 401);

    // Authenticated fetch succeeds
    const authImg = await fetch(`${baseUrl}${photoUrl}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(authImg.status, 200);
    assert.equal(authImg.headers.get('content-type'), 'image/png');
  });
});
