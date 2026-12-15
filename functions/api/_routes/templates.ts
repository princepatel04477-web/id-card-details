import { Hono } from 'hono';
import { z } from 'zod';
import { BAL_BHAVAN_DEFAULT_TEMPLATE } from '../../../src/utils/cardTemplates';
import { requireAuth, requireRole } from '../_lib/auth';
import { execute, newId, nowIso, queryAll, queryOne, stmt } from '../_lib/db';
import type { AppEnv, D1PreparedStatement } from '../_lib/types';

export const templatesRouter = new Hono<AppEnv>();

templatesRouter.get('/', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const rows = await queryAll<Record<string, unknown>>(
    c.env.DB,
    `SELECT ct.id, ct.name, ct.is_default AS isDefault, ct.active_version_id AS activeVersionId,
            ctv.version_number AS versionNumber, ctv.template_json AS templateJson, ct.updated_at AS updatedAt
     FROM card_templates ct
     LEFT JOIN card_template_versions ctv ON ctv.id = ct.active_version_id
     WHERE ct.school_id = ?
     ORDER BY ct.is_default DESC, ct.updated_at DESC`,
    user.schoolId
  );

  return c.json(
    rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      isDefault: Boolean(r.isDefault),
      activeVersionId: String(r.activeVersionId || ''),
      versionNumber: Number(r.versionNumber || 1),
      template: r.templateJson ? JSON.parse(String(r.templateJson)) : BAL_BHAVAN_DEFAULT_TEMPLATE,
      updatedAt: String(r.updatedAt),
    }))
  );
});

templatesRouter.post('/', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json().catch(() => ({}));
  const schema = z.object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(120),
    template: z.record(z.string(), z.unknown()),
    note: z.string().trim().max(200).default('Template updated'),
    setDefault: z.boolean().default(true),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid template.' }, 400);
  }

  const db = c.env.DB;
  const now = nowIso();
  let templateId = parsed.data.id || '';
  const versionId = newId();
  const stmts: D1PreparedStatement[] = [];

  if (parsed.data.setDefault) {
    stmts.push(stmt(db, `UPDATE card_templates SET is_default = 0 WHERE school_id = ?`, user.schoolId));
  }

  const existing = templateId
    ? await queryOne<{ id: string }>(
        db,
        `SELECT id FROM card_templates WHERE id = ? AND school_id = ? LIMIT 1`,
        templateId,
        user.schoolId
      )
    : null;

  if (existing) {
    const maxRow = await queryOne<{ maxVer: number }>(
      db,
      `SELECT COALESCE(MAX(version_number), 0) AS maxVer FROM card_template_versions WHERE template_id = ?`,
      existing.id
    );
    const nextVer = (maxRow?.maxVer || 0) + 1;

    stmts.push(
      stmt(
        db,
        `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        versionId,
        existing.id,
        nextVer,
        JSON.stringify(parsed.data.template),
        user.id,
        parsed.data.note,
        now
      ),
      stmt(
        db,
        `UPDATE card_templates SET name = ?, is_default = ?, active_version_id = ?, updated_at = ? WHERE id = ?`,
        parsed.data.name,
        parsed.data.setDefault ? 1 : 0,
        versionId,
        now,
        existing.id
      )
    );
  } else {
    templateId = newId();
    stmts.push(
      stmt(
        db,
        `INSERT INTO card_templates (id, school_id, name, is_default, active_version_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        templateId,
        user.schoolId,
        parsed.data.name,
        parsed.data.setDefault ? 1 : 0,
        versionId,
        now,
        now
      ),
      stmt(
        db,
        `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`,
        versionId,
        templateId,
        JSON.stringify(parsed.data.template),
        user.id,
        parsed.data.note,
        now
      )
    );
  }

  await db.batch(stmts);
  return c.json({ success: true, templateId, versionId });
});

templatesRouter.get('/:id/versions', requireAuth, requireRole('admin'), async (c) => {
  const rows = await queryAll<Record<string, unknown>>(
    c.env.DB,
    `SELECT ctv.id, ctv.version_number AS versionNumber, ctv.note, ctv.created_at AS createdAt,
            ctv.template_json AS templateJson, COALESCE(p.full_name, 'Admin') AS createdByName
     FROM card_template_versions ctv
     LEFT JOIN profiles p ON p.id = ctv.created_by
     WHERE ctv.template_id = ?
     ORDER BY ctv.version_number DESC
     LIMIT 20`,
    String(c.req.param('id'))
  );

  return c.json(
    rows.map((r) => ({
      id: String(r.id),
      versionNumber: Number(r.versionNumber),
      note: String(r.note || ''),
      createdAt: String(r.createdAt),
      createdByName: String(r.createdByName),
      template: JSON.parse(String(r.templateJson)),
    }))
  );
});

templatesRouter.post('/:id/restore', requireAuth, requireRole('admin'), async (c) => {
  const user = c.get('authUser')!;
  const templateId = String(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const versionId = String((body as { versionId?: string }).versionId || '');
  if (!versionId) {
    return c.json({ error: 'versionId is required.' }, 400);
  }
  await execute(
    c.env.DB,
    `UPDATE card_templates SET active_version_id = ?, updated_at = ? WHERE id = ? AND school_id = ?`,
    versionId,
    nowIso(),
    templateId,
    user.schoolId
  );
  return c.json({ success: true });
});
