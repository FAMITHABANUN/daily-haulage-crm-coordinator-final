const express = require('express');
const { db } = require('../db');
const {
  bad, ins, up, pick, toInt, toNum, localDate, nowTimestamp,
  nextDocNumber, calcQuoteTotal, logAudit
} = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const QUOTE_FIELDS = [
  'lead_id', 'customer_id', 'company', 'contact', 'mobile',
  'pickup', 'delivery', 'distance_km', 'vehicle', 'cargo', 'weight',
  'base_freight', 'loading_charges', 'unloading_charges', 'other_charges',
  'discount', 'gst_percent', 'valid_until', 'payment_terms',
  'transit_days', 'terms', 'status'
];

const canAccess = (req, row) => row && (isAdmin(req) || row.owner_id === req.u.id);

router.get(
  '/',
  wrap(async (req, res) => {
    const rows = isAdmin(req)
      ? await db.all('SELECT * FROM quotations ORDER BY id DESC')
      : await db.all('SELECT * FROM quotations WHERE owner_id=? ORDER BY id DESC', [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, QUOTE_FIELDS);
    if (!obj.company || !obj.pickup || !obj.delivery) {
      return bad(res, 'Company, pickup and delivery locations are required');
    }

    obj.quote_no = await nextDocNumber('quotations', 'quote_no', 'QT');
    obj.lead_id = toInt(obj.lead_id);
    obj.customer_id = toInt(obj.customer_id);
    obj.distance_km = toNum(obj.distance_km, 0);
    obj.base_freight = toNum(obj.base_freight, 0);
    obj.loading_charges = toNum(obj.loading_charges, 0);
    obj.unloading_charges = toNum(obj.unloading_charges, 0);
    obj.other_charges = toNum(obj.other_charges, 0);
    obj.discount = toNum(obj.discount, 0);
    obj.gst_percent = toNum(obj.gst_percent, 0);
    obj.total_amount = calcQuoteTotal(obj).total;
    obj.valid_until = obj.valid_until || localDate(7);
    obj.status = obj.status || 'Draft';
    obj.owner_id = isAdmin(req) ? (toInt(req.body.owner_id) || req.u.id) : req.u.id;
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await db.transaction(async tx => {
      const qid = await ins('quotations', obj, tx);
      if (obj.lead_id) {
        const lead = await tx.get('SELECT * FROM leads WHERE id=?', [obj.lead_id]);
        if (lead) {
          await ins(
            'lead_activities',
            {
              lead_id: obj.lead_id,
              user_id: req.u.id,
              type: 'Quote',
              outcome: obj.status,
              summary: `Created quotation ${obj.quote_no} (${obj.pickup} → ${obj.delivery}) for ₹${obj.total_amount.toLocaleString('en-IN')}`,
              created_at: nowTimestamp(),
            },
            tx
          );
          if (obj.status === 'Sent' && ['New Lead', 'Contacted', 'Interested', 'Requirement Received'].includes(lead.status)) {
            await up('leads', lead.id, { status: 'Quotation Sent', value: obj.total_amount, updated_at: nowTimestamp() }, tx);
          }
        }
      }
      return qid;
    });

    await logAudit(req.u.id, 'CREATE', 'quotation', id, `Created quote ${obj.quote_no} for ${obj.company}`);
    res.json({ id, quote_no: obj.quote_no, total_amount: obj.total_amount });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM quotations WHERE id=?', [id]);
    if (!canAccess(req, existing)) return bad(res, 'Not allowed', 403);

    const obj = pick(req.body, QUOTE_FIELDS);
    if (obj.lead_id !== undefined) obj.lead_id = toInt(obj.lead_id);
    if (obj.customer_id !== undefined) obj.customer_id = toInt(obj.customer_id);
    for (const nf of ['distance_km', 'base_freight', 'loading_charges', 'unloading_charges', 'other_charges', 'discount', 'gst_percent']) {
      if (obj[nf] !== undefined) obj[nf] = toNum(obj[nf], 0);
    }
    const merged = { ...existing, ...obj };
    obj.total_amount = calcQuoteTotal(merged).total;
    if (isAdmin(req) && req.body.owner_id !== undefined) obj.owner_id = toInt(req.body.owner_id);
    obj.updated_at = nowTimestamp();

    await db.transaction(async tx => {
      await up('quotations', id, obj, tx);
      const leadId = merged.lead_id;
      if (leadId && obj.status === 'Sent' && existing.status !== 'Sent') {
        const lead = await tx.get('SELECT * FROM leads WHERE id=?', [leadId]);
        if (lead) {
          await ins(
            'lead_activities',
            {
              lead_id: leadId,
              user_id: req.u.id,
              type: 'Quote',
              outcome: 'Sent',
              summary: `Sent quotation ${existing.quote_no} (₹${obj.total_amount.toLocaleString('en-IN')})`,
              created_at: nowTimestamp(),
            },
            tx
          );
          if (['New Lead', 'Contacted', 'Interested', 'Requirement Received'].includes(lead.status)) {
            await up('leads', lead.id, { status: 'Quotation Sent', value: obj.total_amount, updated_at: nowTimestamp() }, tx);
          }
        }
      }
    });

    await logAudit(req.u.id, 'UPDATE', 'quotation', id, `Updated quote ${existing.quote_no}`);
    res.json({ ok: true, total_amount: obj.total_amount });
  })
);

router.post(
  '/:id/convert-booking',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const q = await db.get('SELECT * FROM quotations WHERE id=?', [id]);
    if (!canAccess(req, q)) return bad(res, 'Not allowed', 403);

    const existingBooking = await db.get("SELECT id, booking_no FROM bookings WHERE quote_id=? AND status!='Cancelled'", [id]);
    if (existingBooking) {
      return res.json({ booking_id: existingBooking.id, booking_no: existingBooking.booking_no, already_converted: true });
    }

    const bookingNo = await nextDocNumber('bookings', 'booking_no', 'BK');
    const bookingId = await db.transaction(async tx => {
      const bid = await ins(
        'bookings',
        {
          booking_no: bookingNo,
          quote_id: q.id,
          lead_id: q.lead_id || null,
          customer_id: q.customer_id || null,
          fleet_partner_id: toInt(req.body.fleet_partner_id),
          company: q.company,
          contact: q.contact || '',
          mobile: q.mobile || '',
          pickup: q.pickup,
          delivery: q.delivery,
          vehicle: q.vehicle || '',
          cargo: q.cargo || '',
          weight: q.weight || '',
          pickup_date: String(req.body.pickup_date || localDate(1)),
          customer_rate: q.total_amount,
          fleet_cost: toNum(req.body.fleet_cost, 0),
          status: 'Confirmed',
          notes: q.terms || '',
          owner_id: q.owner_id || req.u.id,
          created_by: req.u.id,
          updated_at: nowTimestamp(),
        },
        tx
      );
      await up('quotations', q.id, { status: 'Accepted', updated_at: nowTimestamp() }, tx);
      if (q.lead_id) {
        await up('leads', q.lead_id, { status: 'Booking Confirmed', value: q.total_amount, updated_at: nowTimestamp() }, tx);
        await ins(
          'lead_activities',
          {
            lead_id: q.lead_id,
            user_id: req.u.id,
            type: 'Booking',
            outcome: 'Booking Confirmed',
            summary: `Quotation ${q.quote_no} converted to Booking ${bookingNo}`,
            created_at: nowTimestamp(),
          },
          tx
        );
      }
      return bid;
    });

    await logAudit(req.u.id, 'CONVERT', 'quotation', id, `Converted ${q.quote_no} to ${bookingNo}`);
    res.json({ booking_id: bookingId, booking_no: bookingNo });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT quote_no FROM quotations WHERE id=?', [id]);
    await db.run('DELETE FROM quotations WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'quotation', id, `Deleted quote ${existing.quote_no}`);
    res.json({ ok: true });
  })
);

module.exports = router;
