const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, localDate, nowTimestamp } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

router.get(
  '/',
  wrap(async (req, res) => {
    const rows = isAdmin(req)
      ? await db.all('SELECT * FROM logs ORDER BY date DESC, id DESC')
      : await db.all('SELECT * FROM logs WHERE user_id=? ORDER BY date DESC, id DESC', [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, ['date', 'notes']);
    obj.date = obj.date || localDate(0);
    obj.calls = parseInt(req.body.calls, 10) || 0;
    obj.added = parseInt(req.body.added, 10) || 0;
    obj.quotes_sent = parseInt(req.body.quotes_sent, 10) || 0;
    obj.bookings_closed = parseInt(req.body.bookings_closed, 10) || 0;
    obj.user_id = isAdmin(req) ? (toInt(req.body.user_id) || req.u.id) : req.u.id;
    obj.updated_at = nowTimestamp();

    res.json({ id: await ins('logs', obj) });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM logs WHERE id=?', [id]);
    if (!existing || (!isAdmin(req) && existing.user_id !== req.u.id)) {
      return bad(res, 'Not allowed', 403);
    }

    const obj = pick(req.body, ['date', 'notes']);
    if (req.body.calls !== undefined) obj.calls = parseInt(req.body.calls, 10) || 0;
    if (req.body.added !== undefined) obj.added = parseInt(req.body.added, 10) || 0;
    if (req.body.quotes_sent !== undefined) obj.quotes_sent = parseInt(req.body.quotes_sent, 10) || 0;
    if (req.body.bookings_closed !== undefined) obj.bookings_closed = parseInt(req.body.bookings_closed, 10) || 0;
    if (isAdmin(req) && req.body.user_id !== undefined) obj.user_id = toInt(req.body.user_id);
    obj.updated_at = nowTimestamp();

    await up('logs', id, obj);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    await db.run('DELETE FROM logs WHERE id=?', [toInt(req.params.id)]);
    res.json({ ok: true });
  })
);

module.exports = router;
