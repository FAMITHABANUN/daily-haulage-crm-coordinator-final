const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, toNum, localDate, nowTimestamp, nextDocNumber, logAudit } = require('../helpers');
const { wrap } = require('../auth');
const { getSettingsBundle } = require('./billing');

const router = express.Router();

const requirePortal = (req, res, next) => {
  if (!req.u || !['client', 'fleet'].includes(req.u.role)) {
    return bad(res, 'Portal access is for Client or Fleet Partner logins only', 403);
  }
  if (req.u.role === 'client' && !req.u.customer_id) {
    return bad(res, 'Your login is not linked to a customer account yet. Contact Daily Haulage support.', 403);
  }
  if (req.u.role === 'fleet' && !req.u.fleet_partner_id) {
    return bad(res, 'Your login is not linked to a fleet partner profile yet. Contact Daily Haulage support.', 403);
  }
  next();
};

router.use(requirePortal);

// Portal Bootstrap (strictly scoped to own customer_id or fleet_partner_id; strips internal margins/vendor costs)
router.get(
  '/bootstrap',
  wrap(async (req, res) => {
    const today = localDate(0);
    const settings = await getSettingsBundle();

    if (req.u.role === 'client') {
      const cid = req.u.customer_id;
      const [profile, bookings, quotes, invoices] = await Promise.all([
        db.get(
          'SELECT id, company, contact, mobile, email, gstin, pan, industry, address, city, state, payment_terms, credit_days, credit_limit FROM customers WHERE id=?',
          [cid]
        ),
        db.all(
          `SELECT b.id, b.booking_no, b.quote_id, b.customer_id, b.company, b.contact, b.mobile,
                  b.pickup, b.delivery, b.vehicle, b.vehicle_no, b.driver_name, b.driver_phone,
                  b.cargo, b.weight, b.lr_no, b.eway_bill, b.pickup_date, b.delivery_date,
                  b.customer_rate, b.extra_charges, b.customer_paid,
                  b.pod_status, b.pod_ref, b.status, b.notes, b.created_at, b.updated_at
           FROM bookings b
           WHERE b.customer_id=?
           ORDER BY b.id DESC`,
          [cid]
        ),
        db.all(
          'SELECT * FROM quotations WHERE customer_id=? ORDER BY id DESC',
          [cid]
        ),
        db.all(
          'SELECT * FROM invoices WHERE customer_id=? ORDER BY id DESC',
          [cid]
        ),
      ]);
      return res.json({ today, role: 'client', profile, bookings, quotes, invoices, business_profile: settings.business_profile });
    }

    // Fleet Partner view (strips customer billing rates & margins)
    const fid = req.u.fleet_partner_id;
    const [profile, bookings] = await Promise.all([
      db.get(
        'SELECT id, name, company, phone, alt_phone, email, city, state, lanes, vehicles, fleet_size, pan, gstin, bank_details, kyc_status, availability, rating, notes FROM fleet_partners WHERE id=?',
        [fid]
      ),
      db.all(
        `SELECT b.id, b.booking_no, b.fleet_partner_id, b.company,
                b.pickup, b.delivery, b.vehicle, b.vehicle_no, b.driver_name, b.driver_phone,
                b.cargo, b.weight, b.lr_no, b.eway_bill, b.pickup_date, b.delivery_date,
                b.fleet_cost, b.fleet_paid, b.pod_status, b.pod_ref, b.status, b.notes, b.created_at, b.updated_at
         FROM bookings b
         WHERE b.fleet_partner_id=?
         ORDER BY b.id DESC`,
        [fid]
      ),
    ]);
    res.json({ today, role: 'fleet', profile, bookings, quotes: [], invoices: [], business_profile: settings.business_profile });
  })
);

// Update own Client or Fleet Partner profile
router.put(
  '/profile',
  wrap(async (req, res) => {
    if (req.u.role === 'client') {
      const obj = pick(req.body, ['contact', 'mobile', 'email', 'gstin', 'pan', 'address', 'city', 'state', 'industry']);
      if (obj.gstin !== undefined) obj.gstin = obj.gstin.toUpperCase();
      if (obj.pan !== undefined) obj.pan = obj.pan.toUpperCase();
      obj.updated_at = nowTimestamp();
      await up('customers', req.u.customer_id, obj);
      await logAudit(req.u.id, 'PORTAL_PROFILE', 'customer', req.u.customer_id, 'Updated client profile');
      return res.json({ ok: true });
    }

    const obj = pick(req.body, ['phone', 'alt_phone', 'email', 'city', 'state', 'lanes', 'vehicles', 'bank_details', 'availability', 'notes']);
    if (req.body.fleet_size !== undefined) obj.fleet_size = Math.max(1, parseInt(req.body.fleet_size, 10) || 1);
    obj.updated_at = nowTimestamp();
    await up('fleet_partners', req.u.fleet_partner_id, obj);
    await logAudit(req.u.id, 'PORTAL_PROFILE', 'fleet_partner', req.u.fleet_partner_id, 'Updated fleet profile');
    res.json({ ok: true });
  })
);

// Client: Create a new Trip / Booking request
router.post(
  '/bookings',
  wrap(async (req, res) => {
    if (req.u.role !== 'client') return bad(res, 'Only clients can request new bookings', 403);
    const cust = await db.get('SELECT * FROM customers WHERE id=?', [req.u.customer_id]);
    if (!cust) return bad(res, 'Customer profile not found', 404);

    const obj = pick(req.body, ['pickup', 'delivery', 'vehicle', 'cargo', 'weight', 'pickup_date', 'contact', 'mobile', 'notes']);
    if (!obj.pickup || !obj.delivery) return bad(res, 'Pickup and delivery locations are required');

    const bookingNo = await nextDocNumber('bookings', 'booking_no', 'BK');
    const bookingId = await ins('bookings', {
      booking_no: bookingNo,
      customer_id: cust.id,
      company: cust.company,
      contact: obj.contact || cust.contact || req.u.name,
      mobile: obj.mobile || cust.mobile || req.u.phone || '',
      pickup: obj.pickup,
      delivery: obj.delivery,
      vehicle: obj.vehicle || '',
      cargo: obj.cargo || '',
      weight: obj.weight || '',
      pickup_date: obj.pickup_date || localDate(1),
      status: 'Confirmed',
      pod_status: 'Pending',
      notes: obj.notes ? `[Client Portal] ${obj.notes}` : '[Booked via Client Portal]',
      owner_id: cust.owner_id || null,
      created_by: req.u.id,
      updated_at: nowTimestamp(),
    });

    await logAudit(req.u.id, 'PORTAL_BOOKING', 'booking', bookingId, `Client ${cust.company} created ${bookingNo}`);
    res.json({ id: bookingId, booking_no: bookingNo });
  })
);

// Client or Fleet Partner: Update allowed fields on their own booking/trip
const ALLOWED_FLEET_STATUSES = ['Confirmed', 'Vehicle Assigned', 'In Transit', 'Delivered', 'POD Received'];
const ALLOWED_POD_STATUSES = ['Pending', 'Soft Copy', 'Hard Copy'];

router.put(
  '/bookings/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM bookings WHERE id=?', [id]);
    if (!existing) return bad(res, 'Booking not found', 404);

    if (req.u.role === 'client') {
      if (existing.customer_id !== req.u.customer_id) return bad(res, 'Not allowed', 403);
      const obj = pick(req.body, ['contact', 'mobile', 'pickup_date', 'cargo', 'weight', 'notes']);
      if (req.body.cancel === true) {
        if (existing.status !== 'Confirmed') {
          return bad(res, 'Cannot cancel once a vehicle has been assigned or dispatched. Contact support.');
        }
        obj.status = 'Cancelled';
      }
      obj.updated_at = nowTimestamp();
      await up('bookings', id, obj);
      await logAudit(req.u.id, 'PORTAL_UPDATE', 'booking', id, `Client updated ${existing.booking_no}`);
      return res.json({ ok: true });
    }

    // Fleet partner trip maintenance
    if (existing.fleet_partner_id !== req.u.fleet_partner_id) return bad(res, 'Not allowed', 403);
    const obj = pick(req.body, ['vehicle_no', 'driver_name', 'driver_phone', 'lr_no', 'eway_bill', 'delivery_date', 'pod_ref', 'notes']);
    if (obj.vehicle_no !== undefined) obj.vehicle_no = obj.vehicle_no.toUpperCase();

    if (req.body.status !== undefined) {
      if (!ALLOWED_FLEET_STATUSES.includes(req.body.status)) {
        return bad(res, 'Invalid trip status for fleet update');
      }
      obj.status = req.body.status;
    }
    if (req.body.pod_status !== undefined) {
      if (!ALLOWED_POD_STATUSES.includes(req.body.pod_status)) {
        return bad(res, 'Invalid POD status');
      }
      obj.pod_status = req.body.pod_status;
    }
    obj.updated_at = nowTimestamp();

    await up('bookings', id, obj);
    await logAudit(req.u.id, 'PORTAL_TRIP_UPDATE', 'booking', id, `Fleet updated ${existing.booking_no} (${obj.status || existing.status})`);
    res.json({ ok: true });
  })
);

// Client: Accept or Reject a Quotation
router.post(
  '/quotes/:id/respond',
  wrap(async (req, res) => {
    if (req.u.role !== 'client') return bad(res, 'Client only', 403);
    const id = toInt(req.params.id);
    const q = await db.get('SELECT * FROM quotations WHERE id=?', [id]);
    if (!q || q.customer_id !== req.u.customer_id) return bad(res, 'Not allowed', 403);

    const decision = req.body.decision === 'Accepted' ? 'Accepted' : req.body.decision === 'Rejected' ? 'Rejected' : null;
    if (!decision) return bad(res, 'Decision must be Accepted or Rejected');

    if (decision === 'Rejected') {
      await up('quotations', id, { status: 'Rejected', updated_at: nowTimestamp() });
      await logAudit(req.u.id, 'PORTAL_QUOTE_REJECT', 'quotation', id, `Client rejected ${q.quote_no}`);
      return res.json({ ok: true, status: 'Rejected' });
    }

    const existingBooking = await db.get("SELECT id, booking_no FROM bookings WHERE quote_id=? AND status!='Cancelled'", [id]);
    if (existingBooking) {
      await up('quotations', id, { status: 'Accepted', updated_at: nowTimestamp() });
      return res.json({ ok: true, status: 'Accepted', booking_id: existingBooking.id, booking_no: existingBooking.booking_no });
    }

    const bookingNo = await nextDocNumber('bookings', 'booking_no', 'BK');
    const bookingId = await db.transaction(async tx => {
      const bid = await ins(
        'bookings',
        {
          booking_no: bookingNo,
          quote_id: q.id,
          lead_id: q.lead_id || null,
          customer_id: q.customer_id,
          company: q.company,
          contact: q.contact || '',
          mobile: q.mobile || '',
          pickup: q.pickup,
          delivery: q.delivery,
          vehicle: q.vehicle || '',
          cargo: q.cargo || '',
          weight: q.weight || '',
          pickup_date: String(req.body.pickup_date || localDate(1)),
          customer_rate: toNum(q.total_amount, 0),
          status: 'Confirmed',
          pod_status: 'Pending',
          notes: `Accepted quote ${q.quote_no} via Client Portal`,
          owner_id: q.owner_id || null,
          created_by: req.u.id,
          updated_at: nowTimestamp(),
        },
        tx
      );
      await up('quotations', q.id, { status: 'Accepted', updated_at: nowTimestamp() }, tx);
      if (q.lead_id) {
        await up('leads', q.lead_id, { status: 'Booking Confirmed', value: q.total_amount, updated_at: nowTimestamp() }, tx);
      }
      return bid;
    });

    await logAudit(req.u.id, 'PORTAL_QUOTE_ACCEPT', 'quotation', id, `Client accepted ${q.quote_no} -> ${bookingNo}`);
    res.json({ ok: true, status: 'Accepted', booking_id: bookingId, booking_no: bookingNo });
  })
);

// Scoped Payment History for a specific Booking
router.get(
  '/bookings/:id/payments',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const b = await db.get('SELECT * FROM bookings WHERE id=?', [id]);
    if (!b) return bad(res, 'Booking not found', 404);

    if (req.u.role === 'client') {
      if (b.customer_id !== req.u.customer_id) return bad(res, 'Not allowed', 403);
      const rows = await db.all(
        "SELECT id, amount, mode, reference, paid_on, notes FROM payments WHERE booking_id=? AND direction='Receivable' ORDER BY paid_on DESC, id DESC",
        [id]
      );
      return res.json(rows);
    }

    if (b.fleet_partner_id !== req.u.fleet_partner_id) return bad(res, 'Not allowed', 403);
    const rows = await db.all(
      "SELECT id, amount, mode, reference, paid_on, notes FROM payments WHERE booking_id=? AND direction='Payable' ORDER BY paid_on DESC, id DESC",
      [id]
    );
    res.json(rows);
  })
);

module.exports = router;

