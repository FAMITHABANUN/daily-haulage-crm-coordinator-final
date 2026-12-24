const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, nowTimestamp, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const FLEET_FIELDS = [
  'name', 'company', 'phone', 'alt_phone', 'email', 'city', 'state',
  'lanes', 'vehicles', 'fleet_size', 'pan', 'gstin', 'bank_details',
  'kyc_status', 'availability', 'rating', 'notes'
];

router.get(
  '/',
  wrap(async (req, res) => {
    const rows = await db.all(
      `SELECT f.*,
        (SELECT COUNT(*) FROM bookings b WHERE b.fleet_partner_id = f.id AND b.status != 'Cancelled') AS trip_count,
        (SELECT COALESCE(SUM(b.fleet_cost), 0) FROM bookings b WHERE b.fleet_partner_id = f.id AND b.status != 'Cancelled') AS total_business
      FROM fleet_partners f
      ORDER BY f.id DESC`
    );
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, FLEET_FIELDS);
    if (!obj.name) return bad(res, 'Partner / Owner name is required');
    if (obj.pan) obj.pan = obj.pan.toUpperCase();
    if (obj.gstin) obj.gstin = obj.gstin.toUpperCase();
    obj.fleet_size = parseInt(obj.fleet_size, 10) || 1;
    obj.rating = Math.min(5, Math.max(1, parseInt(obj.rating, 10) || 4));
    if (!isAdmin(req)) obj.kyc_status = 'Pending';
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await ins('fleet_partners', obj);
    await logAudit(req.u.id, 'CREATE', 'fleet_partner', id, `Added fleet partner ${obj.name}`);
    res.json({ id });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM fleet_partners WHERE id=?', [id]);
    if (!existing) return bad(res, 'Fleet partner not found', 404);

    const obj = pick(req.body, FLEET_FIELDS);
    if (obj.pan !== undefined) obj.pan = obj.pan.toUpperCase();
    if (obj.gstin !== undefined) obj.gstin = obj.gstin.toUpperCase();
    if (obj.fleet_size !== undefined) obj.fleet_size = parseInt(obj.fleet_size, 10) || 1;
    if (obj.rating !== undefined) obj.rating = Math.min(5, Math.max(1, parseInt(obj.rating, 10) || 4));
    if (!isAdmin(req)) delete obj.kyc_status;
    obj.updated_at = nowTimestamp();

    await up('fleet_partners', id, obj);
    await logAudit(req.u.id, 'UPDATE', 'fleet_partner', id, `Updated fleet partner ${existing.name}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT name FROM fleet_partners WHERE id=?', [id]);
    await db.run('DELETE FROM fleet_partners WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'fleet_partner', id, `Deleted fleet partner ${existing.name}`);
    res.json({ ok: true });
  })
);

module.exports = router;
