const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, toNum, nowTimestamp, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const CUST_FIELDS = [
  'company', 'contact', 'mobile', 'email', 'gstin', 'pan',
  'industry', 'address', 'city', 'state', 'payment_terms',
  'credit_days', 'credit_limit', 'notes', 'active'
];

const canAccess = (req, row) => row && (isAdmin(req) || row.owner_id === req.u.id);

router.get(
  '/',
  wrap(async (req, res) => {
    const sql = `
      SELECT c.*,
        (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status != 'Cancelled') AS booking_count,
        (SELECT COALESCE(SUM(b.customer_rate + b.extra_charges), 0) FROM bookings b WHERE b.customer_id = c.id AND b.status != 'Cancelled') AS total_revenue,
        (SELECT COALESCE(SUM(b.customer_paid), 0) FROM bookings b WHERE b.customer_id = c.id AND b.status != 'Cancelled') AS total_paid
      FROM customers c
    `;
    const rows = isAdmin(req)
      ? await db.all(`${sql} ORDER BY c.id DESC`)
      : await db.all(`${sql} WHERE c.owner_id=? ORDER BY c.id DESC`, [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, CUST_FIELDS);
    if (!obj.company) return bad(res, 'Company name is required');
    if (obj.gstin) obj.gstin = obj.gstin.toUpperCase();
    if (obj.pan) obj.pan = obj.pan.toUpperCase();
    obj.credit_days = parseInt(obj.credit_days, 10) || 0;
    obj.credit_limit = toNum(obj.credit_limit, 0);
    obj.active = obj.active === undefined ? 1 : +obj.active ? 1 : 0;
    obj.owner_id = isAdmin(req) ? (toInt(req.body.owner_id) || req.u.id) : req.u.id;
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await ins('customers', obj);
    await logAudit(req.u.id, 'CREATE', 'customer', id, `Created customer ${obj.company}`);
    res.json({ id });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM customers WHERE id=?', [id]);
    if (!canAccess(req, existing)) return bad(res, 'Not allowed', 403);

    const obj = pick(req.body, CUST_FIELDS);
    if (obj.gstin !== undefined) obj.gstin = obj.gstin.toUpperCase();
    if (obj.pan !== undefined) obj.pan = obj.pan.toUpperCase();
    if (obj.credit_days !== undefined) obj.credit_days = parseInt(obj.credit_days, 10) || 0;
    if (obj.credit_limit !== undefined) obj.credit_limit = toNum(obj.credit_limit, 0);
    if (obj.active !== undefined) obj.active = +obj.active ? 1 : 0;
    if (isAdmin(req) && req.body.owner_id !== undefined) obj.owner_id = toInt(req.body.owner_id);
    obj.updated_at = nowTimestamp();

    await up('customers', id, obj);
    await logAudit(req.u.id, 'UPDATE', 'customer', id, `Updated customer ${existing.company}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT company FROM customers WHERE id=?', [id]);
    await db.run('DELETE FROM customers WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'customer', id, `Deleted customer ${existing.company}`);
    res.json({ ok: true });
  })
);

module.exports = router;
