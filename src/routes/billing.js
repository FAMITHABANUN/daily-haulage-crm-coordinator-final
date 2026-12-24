const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, toNum, localDate, nowTimestamp, nextDocNumber, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

const DEFAULT_BUSINESS_PROFILE = {
  name: 'Daily Haulage',
  tagline: 'Transport & Logistics Solutions',
  addr: 'Coimbatore, Tamil Nadu',
  phone: '+91 90803 90546',
  email: 'contact@dailyhaulage.in',
  gstin: '',
  pan: '',
  bank: '',
};

const DEFAULT_RATE_CARD = {
  vt: {
    'DH-01 Mini LCV': { r: '22', m: '1100', rentKm: '' },
    'DH-02 Pickup LCV': { r: '26', m: '1300', rentKm: '' },
    'DH-03 Medium LCV': { r: '32', m: '1600', rentKm: '' },
    'DH-04 14 FT Goods Truck': { r: '38', m: '1900', rentKm: '' },
    'DH-05 17 FT Goods Truck': { r: '44', m: '2200', rentKm: '' },
    'DH-06 20 FT Container Truck': { r: '58', m: '2900', rentKm: '' },
    'DH-07 32 FT Container Truck': { r: '72', m: '3600', rentKm: '' },
    'DH-08 Multi-Axle Container Truck': { r: '88', m: '4400', rentKm: '' },
    'DH-09 10-Wheel Tipper': { r: '65', m: '3250', rentKm: '' },
    'DH-10 12-Wheel Tipper': { r: '78', m: '3900', rentKm: '' },
  },
  ch: [
    { n: 'Loading', u: 'per trip', a: '' },
    { n: 'Unloading', u: 'per trip', a: '' },
    { n: 'Waiting or detention', u: 'per hour', a: '' },
    { n: 'Tarpaulin cover', u: 'per trip', a: '' },
    { n: 'Extra drop point', u: 'per drop', a: '' },
    { n: 'Weighbridge', u: 'per trip', a: '' },
    { n: 'Documentation and e-way bill', u: 'per trip', a: '' },
    { n: 'Night or early-morning delivery', u: 'per trip', a: '' },
    { n: 'Transport coordination fee', u: 'per trip', a: '' },
  ],
};

async function getSettingsBundle() {
  const rows = await db.all('SELECT key, value FROM app_settings');
  const map = {};
  for (const r of rows) {
    try {
      map[r.key] = JSON.parse(r.value);
    } catch {}
  }
  return {
    business_profile: { ...DEFAULT_BUSINESS_PROFILE, ...(map.business_profile || {}) },
    rate_card: {
      vt: { ...DEFAULT_RATE_CARD.vt, ...((map.rate_card && map.rate_card.vt) || {}) },
      ch: (map.rate_card && Array.isArray(map.rate_card.ch) && map.rate_card.ch.length)
        ? map.rate_card.ch
        : DEFAULT_RATE_CARD.ch,
    },
  };
}

async function upsertSetting(key, val) {
  const json = JSON.stringify(val);
  const existing = await db.get('SELECT key FROM app_settings WHERE key=?', [key]);
  if (existing) {
    await db.run('UPDATE app_settings SET value=?, updated_at=? WHERE key=?', [json, nowTimestamp(), key]);
  } else {
    await db.run('INSERT INTO app_settings(key, value, updated_at) VALUES(?, ?, ?)', [key, json, nowTimestamp()]);
  }
}

router.get(
  '/settings',
  wrap(async (req, res) => {
    res.json(await getSettingsBundle());
  })
);

router.put(
  '/settings',
  requireAdmin,
  wrap(async (req, res) => {
    if (req.body.business_profile) {
      await upsertSetting('business_profile', req.body.business_profile);
    }
    if (req.body.rate_card) {
      await upsertSetting('rate_card', req.body.rate_card);
    }
    await logAudit(req.u.id, 'UPDATE', 'settings', null, 'Updated business profile / rate card');
    res.json(await getSettingsBundle());
  })
);

// Invoices CRUD
const INV_FIELDS = [
  'doc_type', 'booking_id', 'customer_id', 'invoice_date', 'due_date',
  'customer_name', 'customer_addr', 'customer_gst',
  'vehicle_type', 'vehicle_name', 'vehicle_no', 'route', 'distance_km',
  'gst_percent', 'is_igst', 'advance_paid', 'notes', 'status'
];

const canAccessInv = (req, row) => row && (isAdmin(req) || row.owner_id === req.u.id);

function computeInvoiceTotals(items, gstPercent, advancePaid) {
  const cleanItems = (Array.isArray(items) ? items : [])
    .map(it => ({
      d: String(it.d || '').trim(),
      q: toNum(it.q, 0),
      r: toNum(it.r, 0),
    }))
    .filter(it => it.d || it.r);
  const subtotal = Math.round(cleanItems.reduce((a, it) => a + it.q * it.r, 0) * 100) / 100;
  const gstAmt = Math.round(((subtotal * toNum(gstPercent, 0)) / 100) * 100) / 100;
  const total = Math.round((subtotal + gstAmt) * 100) / 100;
  const adv = toNum(advancePaid, 0);
  const balance = Math.round((total - adv) * 100) / 100;
  return { cleanItems, subtotal, gstAmt, total, balance };
}

router.get(
  '/invoices',
  wrap(async (req, res) => {
    const rows = isAdmin(req)
      ? await db.all('SELECT * FROM invoices ORDER BY id DESC')
      : await db.all('SELECT * FROM invoices WHERE owner_id=? ORDER BY id DESC', [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/invoices',
  wrap(async (req, res) => {
    const obj = pick(req.body, INV_FIELDS);
    if (!obj.customer_name) return bad(res, 'Customer name is required');

    const { cleanItems, subtotal, gstAmt, total, balance } = computeInvoiceTotals(
      req.body.items,
      obj.gst_percent,
      obj.advance_paid
    );

    obj.invoice_no = String(req.body.invoice_no || '').trim() || (await nextDocNumber('invoices', 'invoice_no', 'DH'));
    const dup = await db.get('SELECT id FROM invoices WHERE invoice_no=?', [obj.invoice_no]);
    if (dup) obj.invoice_no = await nextDocNumber('invoices', 'invoice_no', 'DH');

    obj.doc_type = obj.doc_type || 'Tax Invoice';
    obj.booking_id = toInt(obj.booking_id);
    obj.customer_id = toInt(obj.customer_id);
    obj.invoice_date = obj.invoice_date || localDate(0);
    obj.due_date = obj.due_date || localDate(15);
    if (obj.customer_gst) obj.customer_gst = obj.customer_gst.toUpperCase();
    if (obj.vehicle_no) obj.vehicle_no = obj.vehicle_no.toUpperCase();
    obj.distance_km = toNum(obj.distance_km, 0);
    obj.gst_percent = toNum(obj.gst_percent, 0);
    obj.is_igst = +obj.is_igst ? 1 : 0;
    obj.advance_paid = toNum(obj.advance_paid, 0);
    obj.items_json = JSON.stringify(cleanItems);
    obj.subtotal = subtotal;
    obj.gst_amount = gstAmt;
    obj.total_amount = total;
    obj.balance_due = balance;
    obj.status = obj.status || (balance <= 0 && total > 0 ? 'Paid' : obj.advance_paid > 0 ? 'Partially Paid' : 'Issued');
    obj.owner_id = isAdmin(req) ? (toInt(req.body.owner_id) || req.u.id) : req.u.id;
    obj.created_by = req.u.id;
    obj.updated_at = nowTimestamp();

    const id = await ins('invoices', obj);
    await logAudit(req.u.id, 'CREATE', 'invoice', id, `Issued ${obj.invoice_no} for ${obj.customer_name} (₹${total})`);
    res.json({ id, invoice_no: obj.invoice_no, total_amount: total, balance_due: balance });
  })
);

router.put(
  '/invoices/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM invoices WHERE id=?', [id]);
    if (!canAccessInv(req, existing)) return bad(res, 'Not allowed', 403);

    const obj = pick(req.body, INV_FIELDS);
    if (obj.booking_id !== undefined) obj.booking_id = toInt(obj.booking_id);
    if (obj.customer_id !== undefined) obj.customer_id = toInt(obj.customer_id);
    if (obj.customer_gst !== undefined) obj.customer_gst = obj.customer_gst.toUpperCase();
    if (obj.vehicle_no !== undefined) obj.vehicle_no = obj.vehicle_no.toUpperCase();
    if (obj.distance_km !== undefined) obj.distance_km = toNum(obj.distance_km, 0);
    if (obj.gst_percent !== undefined) obj.gst_percent = toNum(obj.gst_percent, 0);
    if (obj.is_igst !== undefined) obj.is_igst = +obj.is_igst ? 1 : 0;
    if (obj.advance_paid !== undefined) obj.advance_paid = toNum(obj.advance_paid, 0);

    let items = [];
    if (req.body.items !== undefined) {
      items = req.body.items;
    } else {
      try { items = JSON.parse(existing.items_json || '[]'); } catch {}
    }
    const mergedGst = obj.gst_percent !== undefined ? obj.gst_percent : existing.gst_percent;
    const mergedAdv = obj.advance_paid !== undefined ? obj.advance_paid : existing.advance_paid;
    const { cleanItems, subtotal, gstAmt, total, balance } = computeInvoiceTotals(items, mergedGst, mergedAdv);

    obj.items_json = JSON.stringify(cleanItems);
    obj.subtotal = subtotal;
    obj.gst_amount = gstAmt;
    obj.total_amount = total;
    obj.balance_due = balance;
    obj.updated_at = nowTimestamp();

    await up('invoices', id, obj);
    await logAudit(req.u.id, 'UPDATE', 'invoice', id, `Updated ${existing.invoice_no}`);
    res.json({ ok: true, total_amount: total, balance_due: balance });
  })
);

router.delete(
  '/invoices/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT invoice_no FROM invoices WHERE id=?', [id]);
    await db.run('DELETE FROM invoices WHERE id=?', [id]);
    if (existing) await logAudit(req.u.id, 'DELETE', 'invoice', id, `Deleted ${existing.invoice_no}`);
    res.json({ ok: true });
  })
);

module.exports = router;
module.exports.getSettingsBundle = getSettingsBundle;

