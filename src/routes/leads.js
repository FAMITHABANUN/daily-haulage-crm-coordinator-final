const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, toNum, nowTimestamp, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const LEAD_FIELDS = [
  'company', 'contact', 'mobile', 'email', 'city', 'industry',
  'pickup', 'delivery', 'vehicle', 'cargo', 'weight', 'freq',
  'source', 'status', 'next_fu', 'value', 'remarks', 'lost_reason', 'customer_id'
];

const canAccessLead = (req, lead) => lead && (isAdmin(req) || lead.owner_id === req.u.id);

router.get(
  '/',
  wrap(async (req, res) => {
    const baseSql = `
      SELECT l.*,
        (SELECT COUNT(*) FROM lead_activities a WHERE a.lead_id = l.id) AS activity_count,
        (SELECT MAX(a.created_at) FROM lead_activities a WHERE a.lead_id = l.id) AS last_activity_at
      FROM leads l
    `;
    const rows = isAdmin(req)
      ? await db.all(`${baseSql} ORDER BY l.id DESC`)
      : await db.all(`${baseSql} WHERE l.owner_id=? ORDER BY l.id DESC`, [req.u.id]);
    res.json(rows);
  })
);

router.get(
  '/check-duplicate',
  wrap(async (req, res) => {
    const mobile = String(req.query.mobile || '').replace(/\D/g, '').slice(-10);
    const company = String(req.query.company || '').trim().toLowerCase();
    const excludeId = toInt(req.query.exclude_id) || 0;
    const matches = [];

    if (mobile.length >= 8) {
      const byMob = await db.all(
        "SELECT id, company, mobile, status, owner_id FROM leads WHERE id != ? AND replace(mobile, ' ', '') LIKE ?",
        [excludeId, `%${mobile}`]
      );
      matches.push(...byMob);
    }
    if (company.length >= 3 && matches.length === 0) {
      const byComp = await db.all(
        'SELECT id, company, mobile, status, owner_id FROM leads WHERE id != ? AND lower(company) = ?',
        [excludeId, company]
      );
      matches.push(...byComp);
    }
    res.json({ duplicates: matches });
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, LEAD_FIELDS);
    if (!obj.company) return bad(res, 'Company name is required');
    obj.value = toNum(obj.value, 0);
    obj.customer_id = toInt(obj.customer_id);
    obj.owner_id = isAdmin(req) ? (toInt(req.body.owner_id) || req.u.id) : req.u.id;
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await db.transaction(async tx => {
      const leadId = await ins('leads', obj, tx);
      await ins(
        'lead_activities',
        {
          lead_id: leadId,
          user_id: req.u.id,
          type: 'Status Change',
          outcome: obj.status || 'New Lead',
          summary: `Lead created with status "${obj.status || 'New Lead'}"`,
          next_fu: obj.next_fu || '',
          created_at: nowTimestamp(),
        },
        tx
      );
      return leadId;
    });

    await logAudit(req.u.id, 'CREATE', 'lead', id, `Created lead ${obj.company}`);
    res.json({ id });
  })
);

router.post(
  '/import',
  wrap(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (!rows.length) return bad(res, 'No rows provided for import');
    if (rows.length > 500) return bad(res, 'Maximum 500 rows per import batch');

    let imported = 0;
    let skipped = 0;
    await db.transaction(async tx => {
      for (const r of rows) {
        const obj = pick(r, LEAD_FIELDS);
        if (!obj.company) {
          skipped++;
          continue;
        }
        obj.value = toNum(obj.value, 0);
        obj.status = obj.status || 'New Lead';
        obj.source = obj.source || 'Telecalling';
        obj.owner_id = isAdmin(req) ? (toInt(r.owner_id) || req.u.id) : req.u.id;
        obj.created_by = req.u.id;
        obj.updated_at = nowTimestamp();
        const id = await ins('leads', obj, tx);
        await ins(
          'lead_activities',
          {
            lead_id: id,
            user_id: req.u.id,
            type: 'Note',
            summary: 'Imported via CSV',
            created_at: nowTimestamp(),
          },
          tx
        );
        imported++;
      }
    });

    await logAudit(req.u.id, 'IMPORT', 'lead', null, `Imported ${imported} leads (${skipped} skipped)`);
    res.json({ imported, skipped });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM leads WHERE id=?', [id]);
    if (!canAccessLead(req, existing)) return bad(res, 'Not allowed', 403);

    const obj = pick(req.body, LEAD_FIELDS);
    if (obj.value !== undefined) obj.value = toNum(obj.value, 0);
    if (obj.customer_id !== undefined) obj.customer_id = toInt(obj.customer_id);
    if (isAdmin(req) && req.body.owner_id !== undefined) {
      obj.owner_id = toInt(req.body.owner_id);
    }
    obj.updated_at = nowTimestamp();

    await db.transaction(async tx => {
      await up('leads', id, obj, tx);
      if (obj.status && obj.status !== existing.status) {
        await ins(
          'lead_activities',
          {
            lead_id: id,
            user_id: req.u.id,
            type: 'Status Change',
            outcome: obj.status,
            summary: `Status changed from "${existing.status}" to "${obj.status}"${obj.lost_reason ? ` (${obj.lost_reason})` : ''}`,
            next_fu: obj.next_fu !== undefined ? obj.next_fu : existing.next_fu || '',
            created_at: nowTimestamp(),
          },
          tx
        );
      }
    });

    await logAudit(req.u.id, 'UPDATE', 'lead', id, `Updated lead ${existing.company}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT company FROM leads WHERE id=?', [id]);
    await db.run('DELETE FROM leads WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'lead', id, `Deleted lead ${existing.company}`);
    res.json({ ok: true });
  })
);

router.get(
  '/:id/activities',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const lead = await db.get('SELECT * FROM leads WHERE id=?', [id]);
    if (!canAccessLead(req, lead)) return bad(res, 'Not allowed', 403);

    const rows = await db.all(
      `SELECT a.*, u.name AS user_name
       FROM lead_activities a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.lead_id=?
       ORDER BY a.created_at DESC, a.id DESC`,
      [id]
    );
    res.json(rows);
  })
);

router.post(
  '/:id/activities',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const lead = await db.get('SELECT * FROM leads WHERE id=?', [id]);
    if (!canAccessLead(req, lead)) return bad(res, 'Not allowed', 403);

    const summary = String(req.body.summary || '').trim();
    if (!summary) return bad(res, 'Activity summary is required');

    const type = String(req.body.type || 'Call').trim();
    const outcome = String(req.body.outcome || '').trim();
    const next_fu = req.body.next_fu !== undefined ? String(req.body.next_fu || '').trim() : '';
    const newStatus = req.body.status ? String(req.body.status).trim() : '';

    const actId = await db.transaction(async tx => {
      const aid = await ins(
        'lead_activities',
        {
          lead_id: id,
          user_id: req.u.id,
          type,
          outcome,
          summary,
          next_fu,
          created_at: nowTimestamp(),
        },
        tx
      );
      const leadPatch = { updated_at: nowTimestamp() };
      if (next_fu) leadPatch.next_fu = next_fu;
      if (newStatus && newStatus !== lead.status) leadPatch.status = newStatus;
      await up('leads', id, leadPatch, tx);
      return aid;
    });

    res.json({ id: actId });
  })
);

router.post(
  '/:id/convert',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const lead = await db.get('SELECT * FROM leads WHERE id=?', [id]);
    if (!canAccessLead(req, lead)) return bad(res, 'Not allowed', 403);

    if (lead.customer_id) {
      const existingCust = await db.get('SELECT id FROM customers WHERE id=?', [lead.customer_id]);
      if (existingCust) return res.json({ customer_id: existingCust.id, already_linked: true });
    }

    const customerId = await db.transaction(async tx => {
      const cid = await ins(
        'customers',
        {
          company: lead.company,
          contact: lead.contact || '',
          mobile: lead.mobile || '',
          email: lead.email || '',
          industry: lead.industry || '',
          city: lead.city || '',
          gstin: String(req.body.gstin || '').trim().toUpperCase(),
          payment_terms: String(req.body.payment_terms || 'Advance').trim(),
          address: String(req.body.address || '').trim(),
          owner_id: lead.owner_id || req.u.id,
          notes: lead.remarks || '',
          created_by: req.u.id,
          updated_at: nowTimestamp(),
        },
        tx
      );
      await up('leads', id, { customer_id: cid, updated_at: nowTimestamp() }, tx);
      await ins(
        'lead_activities',
        {
          lead_id: id,
          user_id: req.u.id,
          type: 'Note',
          summary: `Converted to Customer Account #${cid}`,
          created_at: nowTimestamp(),
        },
        tx
      );
      return cid;
    });

    await logAudit(req.u.id, 'CONVERT', 'lead', id, `Converted ${lead.company} to customer #${customerId}`);
    res.json({ customer_id: customerId });
  })
);

module.exports = router;
