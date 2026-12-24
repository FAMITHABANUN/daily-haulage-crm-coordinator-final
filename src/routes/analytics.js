const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, localDate } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');
const { getSettingsBundle } = require('./billing');

const router = express.Router();

router.get(
  '/templates',
  wrap(async (req, res) => {
    res.json(await db.all('SELECT * FROM templates ORDER BY category, id'));
  })
);

router.post(
  '/templates',
  requireAdmin,
  wrap(async (req, res) => {
    const obj = pick(req.body, ['name', 'category', 'body']);
    if (!obj.name || !obj.body) return bad(res, 'Template name and message body are required');
    obj.category = obj.category || 'Lead Outreach';
    obj.created_by = req.u.id;
    res.json({ id: await ins('templates', obj) });
  })
);

router.put(
  '/templates/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const obj = pick(req.body, ['name', 'category', 'body']);
    await up('templates', id, obj);
    res.json({ ok: true });
  })
);

router.delete(
  '/templates/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await db.run('DELETE FROM templates WHERE id=?', [toInt(req.params.id)]);
    res.json({ ok: true });
  })
);

// Global quick search (case-insensitive on both PostgreSQL & SQLite)
router.get(
  '/search',
  wrap(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) return res.json({ leads: [], customers: [], fleet: [], quotes: [], bookings: [] });
    const like = `%${q}%`;
    const adm = isAdmin(req);
    const uid = req.u.id;

    const [leads, customers, fleet, quotes, bookings, invoices] = await Promise.all([
      adm
        ? db.all(
            'SELECT id, company, contact, mobile, pickup, delivery, status FROM leads WHERE lower(company) LIKE ? OR lower(contact) LIKE ? OR lower(mobile) LIKE ? OR lower(pickup) LIKE ? OR lower(delivery) LIKE ? LIMIT 6',
            [like, like, like, like, like]
          )
        : db.all(
            'SELECT id, company, contact, mobile, pickup, delivery, status FROM leads WHERE owner_id=? AND (lower(company) LIKE ? OR lower(contact) LIKE ? OR lower(mobile) LIKE ? OR lower(pickup) LIKE ? OR lower(delivery) LIKE ?) LIMIT 6',
            [uid, like, like, like, like, like]
          ),
      adm
        ? db.all(
            'SELECT id, company, contact, mobile, city, gstin FROM customers WHERE lower(company) LIKE ? OR lower(contact) LIKE ? OR lower(mobile) LIKE ? OR lower(gstin) LIKE ? LIMIT 6',
            [like, like, like, like]
          )
        : db.all(
            'SELECT id, company, contact, mobile, city, gstin FROM customers WHERE owner_id=? AND (lower(company) LIKE ? OR lower(contact) LIKE ? OR lower(mobile) LIKE ? OR lower(gstin) LIKE ?) LIMIT 6',
            [uid, like, like, like, like]
          ),
      db.all(
        'SELECT id, name, company, phone, city, vehicles, lanes FROM fleet_partners WHERE lower(name) LIKE ? OR lower(company) LIKE ? OR lower(phone) LIKE ? OR lower(lanes) LIKE ? OR lower(vehicles) LIKE ? LIMIT 6',
        [like, like, like, like, like]
      ),
      adm
        ? db.all(
            'SELECT id, quote_no, company, pickup, delivery, total_amount, status FROM quotations WHERE lower(quote_no) LIKE ? OR lower(company) LIKE ? OR lower(pickup) LIKE ? OR lower(delivery) LIKE ? LIMIT 6',
            [like, like, like, like]
          )
        : db.all(
            'SELECT id, quote_no, company, pickup, delivery, total_amount, status FROM quotations WHERE owner_id=? AND (lower(quote_no) LIKE ? OR lower(company) LIKE ? OR lower(pickup) LIKE ? OR lower(delivery) LIKE ?) LIMIT 6',
            [uid, like, like, like, like]
          ),
      adm
        ? db.all(
            'SELECT id, booking_no, company, pickup, delivery, vehicle_no, lr_no, status FROM bookings WHERE lower(booking_no) LIKE ? OR lower(company) LIKE ? OR lower(vehicle_no) LIKE ? OR lower(lr_no) LIKE ? LIMIT 6',
            [like, like, like, like]
          )
        : db.all(
            'SELECT id, booking_no, company, pickup, delivery, vehicle_no, lr_no, status FROM bookings WHERE owner_id=? AND (lower(booking_no) LIKE ? OR lower(company) LIKE ? OR lower(vehicle_no) LIKE ? OR lower(lr_no) LIKE ?) LIMIT 6',
            [uid, like, like, like, like]
          ),
      adm
        ? db.all(
            'SELECT id, invoice_no, doc_type, customer_name, route, total_amount, status FROM invoices WHERE lower(invoice_no) LIKE ? OR lower(customer_name) LIKE ? OR lower(route) LIKE ? LIMIT 6',
            [like, like, like]
          )
        : db.all(
            'SELECT id, invoice_no, doc_type, customer_name, route, total_amount, status FROM invoices WHERE owner_id=? AND (lower(invoice_no) LIKE ? OR lower(customer_name) LIKE ? OR lower(route) LIKE ?) LIMIT 6',
            [uid, like, like, like]
          ),
    ]);

    res.json({ leads, customers, fleet, quotes, bookings, invoices });
  })
);

router.get(
  '/audit',
  requireAdmin,
  wrap(async (req, res) => {
    const rows = await db.all(
      `SELECT a.*, u.name AS user_name
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       ORDER BY a.id DESC
       LIMIT 100`
    );
    res.json(rows);
  })
);

router.get(
  '/bootstrap',
  wrap(async (req, res) => {
    const adm = isAdmin(req);
    const uid = req.u.id;
    const today = localDate(0);

    const [users, leads, customers, fleet, quotes, bookings, invoices, tasks, logs, templates, settings] = await Promise.all([
      adm
        ? db.all('SELECT id, name, username, role, phone, email, target, active, joined, last_login FROM users ORDER BY id')
        : db.all('SELECT id, name, role, active, target FROM users ORDER BY id'),
      adm
        ? db.all('SELECT l.*, (SELECT COUNT(*) FROM lead_activities a WHERE a.lead_id=l.id) AS activity_count FROM leads l ORDER BY l.id DESC')
        : db.all('SELECT l.*, (SELECT COUNT(*) FROM lead_activities a WHERE a.lead_id=l.id) AS activity_count FROM leads l WHERE l.owner_id=? ORDER BY l.id DESC', [uid]),
      adm
        ? db.all("SELECT c.*, (SELECT COUNT(*) FROM bookings b WHERE b.customer_id=c.id AND b.status!='Cancelled') AS booking_count, (SELECT COALESCE(SUM(b.customer_rate+b.extra_charges),0) FROM bookings b WHERE b.customer_id=c.id AND b.status!='Cancelled') AS total_revenue FROM customers c ORDER BY c.id DESC")
        : db.all("SELECT c.*, (SELECT COUNT(*) FROM bookings b WHERE b.customer_id=c.id AND b.status!='Cancelled') AS booking_count, (SELECT COALESCE(SUM(b.customer_rate+b.extra_charges),0) FROM bookings b WHERE b.customer_id=c.id AND b.status!='Cancelled') AS total_revenue FROM customers c WHERE c.owner_id=? ORDER BY c.id DESC", [uid]),
      db.all("SELECT f.*, (SELECT COUNT(*) FROM bookings b WHERE b.fleet_partner_id=f.id AND b.status!='Cancelled') AS trip_count, (SELECT COALESCE(SUM(b.fleet_cost),0) FROM bookings b WHERE b.fleet_partner_id=f.id AND b.status!='Cancelled') AS total_business FROM fleet_partners f ORDER BY f.id DESC"),
      adm
        ? db.all('SELECT * FROM quotations ORDER BY id DESC')
        : db.all('SELECT * FROM quotations WHERE owner_id=? ORDER BY id DESC', [uid]),
      adm
        ? db.all('SELECT b.*, f.name AS fleet_partner_name, f.phone AS fleet_partner_phone, (b.customer_rate+b.extra_charges-b.fleet_cost) AS margin FROM bookings b LEFT JOIN fleet_partners f ON f.id=b.fleet_partner_id ORDER BY b.id DESC')
        : db.all('SELECT b.*, f.name AS fleet_partner_name, f.phone AS fleet_partner_phone, (b.customer_rate+b.extra_charges-b.fleet_cost) AS margin FROM bookings b LEFT JOIN fleet_partners f ON f.id=b.fleet_partner_id WHERE b.owner_id=? ORDER BY b.id DESC', [uid]),
      adm
        ? db.all('SELECT * FROM invoices ORDER BY id DESC')
        : db.all('SELECT * FROM invoices WHERE owner_id=? ORDER BY id DESC', [uid]),
      adm
        ? db.all("SELECT * FROM tasks ORDER BY CASE status WHEN 'Done' THEN 1 ELSE 0 END, due ASC, id DESC")
        : db.all("SELECT * FROM tasks WHERE user_id=? ORDER BY CASE status WHEN 'Done' THEN 1 ELSE 0 END, due ASC, id DESC", [uid]),
      adm
        ? db.all('SELECT * FROM logs ORDER BY date DESC, id DESC')
        : db.all('SELECT * FROM logs WHERE user_id=? ORDER BY date DESC, id DESC', [uid]),
      db.all('SELECT * FROM templates ORDER BY category, id'),
      getSettingsBundle(),
    ]);

    res.json({ today, users, leads, customers, fleet, quotes, bookings, invoices, tasks, logs, templates, settings });
  })
);

module.exports = router;
