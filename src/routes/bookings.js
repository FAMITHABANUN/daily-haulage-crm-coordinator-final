const express = require('express');
const { db } = require('../db');
const {
  bad, ins, up, pick, toInt, toNum, localDate, nowTimestamp,
  nextDocNumber, syncBookingPayments, logAudit
} = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const BOOKING_FIELDS = [
  'quote_id', 'lead_id', 'customer_id', 'fleet_partner_id',
  'company', 'contact', 'mobile', 'pickup', 'delivery',
  'vehicle', 'vehicle_no', 'driver_name', 'driver_phone',
  'cargo', 'weight', 'lr_no', 'eway_bill', 'pickup_date', 'delivery_date',
  'customer_rate', 'fleet_cost', 'extra_charges',
  'pod_status', 'pod_ref', 'status', 'notes'
];

const canAccess = (req, row) => row && (isAdmin(req) || row.owner_id === req.u.id);

router.get(
  '/',
  wrap(async (req, res) => {
    const sql = `
      SELECT b.*,
        f.name AS fleet_partner_name,
        f.phone AS fleet_partner_phone,
        (b.customer_rate + b.extra_charges - b.fleet_cost) AS margin
      FROM bookings b
      LEFT JOIN fleet_partners f ON f.id = b.fleet_partner_id
    `;
    const rows = isAdmin(req)
      ? await db.all(`${sql} ORDER BY b.id DESC`)
      : await db.all(`${sql} WHERE b.owner_id=? ORDER BY b.id DESC`, [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, BOOKING_FIELDS);
    if (!obj.company || !obj.pickup || !obj.delivery) {
      return bad(res, 'Company, pickup and delivery locations are required');
    }

    obj.booking_no = await nextDocNumber('bookings', 'booking_no', 'BK');
    obj.quote_id = toInt(obj.quote_id);
    obj.lead_id = toInt(obj.lead_id);
    obj.customer_id = toInt(obj.customer_id);
    obj.fleet_partner_id = toInt(obj.fleet_partner_id);
    obj.customer_rate = toNum(obj.customer_rate, 0);
    obj.fleet_cost = toNum(obj.fleet_cost, 0);
    obj.extra_charges = toNum(obj.extra_charges, 0);
    if (obj.vehicle_no) obj.vehicle_no = obj.vehicle_no.toUpperCase();
    obj.status = obj.status || (obj.vehicle_no ? 'Vehicle Assigned' : 'Confirmed');
    obj.pod_status = obj.pod_status || 'Pending';
    obj.pickup_date = obj.pickup_date || localDate(0);
    obj.owner_id = isAdmin(req) ? (toInt(req.body.owner_id) || req.u.id) : req.u.id;
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await db.transaction(async tx => {
      const bid = await ins('bookings', obj, tx);
      if (obj.lead_id) {
        const lead = await tx.get('SELECT id FROM leads WHERE id=?', [obj.lead_id]);
        if (lead) {
          await up(
            'leads',
            lead.id,
            {
              status: obj.status === 'Delivered' || obj.status === 'Settled' ? 'Completed' : 'Booking Confirmed',
              value: obj.customer_rate,
              updated_at: nowTimestamp(),
            },
            tx
          );
          await ins(
            'lead_activities',
            {
              lead_id: lead.id,
              user_id: req.u.id,
              type: 'Booking',
              outcome: obj.status,
              summary: `Booking ${obj.booking_no} created (${obj.pickup} → ${obj.delivery})`,
              created_at: nowTimestamp(),
            },
            tx
          );
        }
      }
      return bid;
    });

    await logAudit(req.u.id, 'CREATE', 'booking', id, `Created booking ${obj.booking_no} for ${obj.company}`);
    res.json({ id, booking_no: obj.booking_no });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM bookings WHERE id=?', [id]);
    if (!canAccess(req, existing)) return bad(res, 'Not allowed', 403);

    const obj = pick(req.body, BOOKING_FIELDS);
    for (const fk of ['quote_id', 'lead_id', 'customer_id', 'fleet_partner_id']) {
      if (obj[fk] !== undefined) obj[fk] = toInt(obj[fk]);
    }
    for (const nf of ['customer_rate', 'fleet_cost', 'extra_charges']) {
      if (obj[nf] !== undefined) obj[nf] = toNum(obj[nf], 0);
    }
    if (obj.vehicle_no !== undefined) obj.vehicle_no = obj.vehicle_no.toUpperCase();
    if (isAdmin(req) && req.body.owner_id !== undefined) obj.owner_id = toInt(req.body.owner_id);
    obj.updated_at = nowTimestamp();

    await up('bookings', id, obj);
    await logAudit(req.u.id, 'UPDATE', 'booking', id, `Updated booking ${existing.booking_no}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT booking_no FROM bookings WHERE id=?', [id]);
    await db.run('DELETE FROM bookings WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'booking', id, `Deleted booking ${existing.booking_no}`);
    res.json({ ok: true });
  })
);

router.get(
  '/:id/payments',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const b = await db.get('SELECT * FROM bookings WHERE id=?', [id]);
    if (!canAccess(req, b)) return bad(res, 'Not allowed', 403);

    const rows = await db.all(
      `SELECT p.*, u.name AS created_by_name
       FROM payments p
       LEFT JOIN users u ON u.id = p.created_by
       WHERE p.booking_id=?
       ORDER BY p.paid_on DESC, p.id DESC`,
      [id]
    );
    res.json(rows);
  })
);

router.post(
  '/:id/payments',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const b = await db.get('SELECT * FROM bookings WHERE id=?', [id]);
    if (!canAccess(req, b)) return bad(res, 'Not allowed', 403);

    const direction = req.body.direction === 'Payable' ? 'Payable' : 'Receivable';
    const amount = toNum(req.body.amount, 0);
    if (amount <= 0) return bad(res, 'Payment amount must be greater than 0');

    const result = await db.transaction(async tx => {
      const pid = await ins(
        'payments',
        {
          booking_id: id,
          direction,
          amount,
          mode: String(req.body.mode || 'NEFT/RTGS').trim(),
          reference: String(req.body.reference || '').trim(),
          paid_on: String(req.body.paid_on || localDate(0)).trim(),
          notes: String(req.body.notes || '').trim(),
          created_by: req.u.id,
          created_at: nowTimestamp(),
        },
        tx
      );
      const totals = await syncBookingPayments(id, tx);
      return { id: pid, ...totals };
    });

    await logAudit(req.u.id, 'PAYMENT', 'booking', id, `${direction} ₹${amount} on ${b.booking_no}`);
    res.json(result);
  })
);

router.delete(
  '/:id/payments/:pid',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const pid = toInt(req.params.pid);
    const totals = await db.transaction(async tx => {
      await tx.run('DELETE FROM payments WHERE id=? AND booking_id=?', [pid, id]);
      return syncBookingPayments(id, tx);
    });
    await logAudit(req.u.id, 'DELETE_PAYMENT', 'booking', id, `Removed payment #${pid}`);
    res.json({ ok: true, ...totals });
  })
);

module.exports = router;
