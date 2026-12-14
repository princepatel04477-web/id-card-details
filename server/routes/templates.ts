import { Router } from 'express';
import { z } from 'zod';
import { db, newId, nowIso, withTransaction } from '../db';
import { AuthenticatedRequest, requireAuth, requireRole } from '../auth';
import { BAL_BHAVAN_DEFAULT_TEMPLATE } from '../../src/utils/cardTemplates';

export const templatesRouter = Router();

templatesRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      `SELECT ct.id, ct.name, ct.is_default AS isDefault, ct.active_version_id AS activeVersionId,
              ctv.version_number AS versionNumber, ctv.template_json AS templateJson, ct.updated_at AS updatedAt
       FROM card_templates ct
       LEFT JOIN card_template_versions ctv ON ctv.id = ct.active_version_id
       WHERE ct.school_id = ?
       ORDER BY ct.is_default DESC, ct.updated_at DESC`
    )
    .all(user.schoolId) as Array<Record<string, unknown>>;

  res.json(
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

templatesRouter.post('/', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const schema = z.object({
    id: z.string().optional(),
    name: z.string().trim().min(2).max(120),
    template: z.record(z.string(), z.unknown()),
    note: z.string().trim().max(200).default('Template updated'),
    setDefault: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid template.' });
    return;
  }

  const now = nowIso();
  let templateId = parsed.data.id || '';
  const versionId = newId();

  withTransaction(() => {
    if (parsed.data.setDefault) {
      db.prepare(`UPDATE card_templates SET is_default = 0 WHERE school_id = ?`).run(user.schoolId);
    }

    const existing = templateId
      ? (db.prepare(`SELECT id FROM card_templates WHERE id = ? AND school_id = ? LIMIT 1`).get(templateId, user.schoolId) as { id: string } | undefined)
      : undefined;

    if (existing) {
      const maxRow = db
        .prepare(`SELECT COALESCE(MAX(version_number), 0) AS maxVer FROM card_template_versions WHERE template_id = ?`)
        .get(existing.id) as { maxVer: number };
      const nextVer = (maxRow.maxVer || 0) + 1;

      db.prepare(
        `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(versionId, existing.id, nextVer, JSON.stringify(parsed.data.template), user.id, parsed.data.note, now);

      db.prepare(
        `UPDATE card_templates SET name = ?, is_default = ?, active_version_id = ?, updated_at = ? WHERE id = ?`
      ).run(parsed.data.name, parsed.data.setDefault ? 1 : 0, versionId, now, existing.id);
    } else {
      templateId = newId();
      db.prepare(
        `INSERT INTO card_templates (id, school_id, name, is_default, active_version_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(templateId, user.schoolId, parsed.data.name, parsed.data.setDefault ? 1 : 0, versionId, now, now);

      db.prepare(
        `INSERT INTO card_template_versions (id, template_id, version_number, template_json, created_by, note, created_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`
      ).run(versionId, templateId, JSON.stringify(parsed.data.template), user.id, parsed.data.note, now);
    }
  });

  res.json({ success: true, templateId, versionId });
});

templatesRouter.get('/:id/versions', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT ctv.id, ctv.version_number AS versionNumber, ctv.note, ctv.created_at AS createdAt,
              ctv.template_json AS templateJson, COALESCE(p.full_name, 'Admin') AS createdByName
       FROM card_template_versions ctv
       LEFT JOIN profiles p ON p.id = ctv.created_by
       WHERE ctv.template_id = ?
       ORDER BY ctv.version_number DESC
       LIMIT 20`
    )
    .all(String(req.params.id)) as Array<Record<string, unknown>>;

  res.json(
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

templatesRouter.post('/:id/restore', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const templateId = String(req.params.id);
  const versionId = String(req.body?.versionId || '');
  if (!versionId) {
    res.status(400).json({ error: 'versionId is required.' });
    return;
  }
  db.prepare(`UPDATE card_templates SET active_version_id = ?, updated_at = ? WHERE id = ? AND school_id = ?`).run(
    versionId,
    nowIso(),
    templateId,
    user.schoolId
  );
  res.json({ success: true });
});
