const express = require('express');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, nowTimestamp, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();

router.get(
  '/',
  wrap(async (req, res) => {
    const rows = isAdmin(req)
      ? await db.all("SELECT * FROM tasks ORDER BY CASE status WHEN 'Done' THEN 1 ELSE 0 END, due ASC, id DESC")
      : await db.all("SELECT * FROM tasks WHERE user_id=? ORDER BY CASE status WHEN 'Done' THEN 1 ELSE 0 END, due ASC, id DESC", [req.u.id]);
    res.json(rows);
  })
);

router.post(
  '/',
  wrap(async (req, res) => {
    const obj = pick(req.body, ['title', 'due', 'status', 'priority', 'notes', 'lead_id', 'booking_id']);
    if (!obj.title) return bad(res, 'Task title is required');
    obj.user_id = isAdmin(req) ? (toInt(req.body.user_id) || req.u.id) : req.u.id;
    obj.lead_id = toInt(obj.lead_id);
    obj.booking_id = toInt(obj.booking_id);
    obj.priority = obj.priority || 'Normal';
    obj.status = obj.status || 'Pending';
    obj.created_by = req.u.id;
    obj.created_at = nowTimestamp();
    if (obj.status === 'Done') obj.completed_at = nowTimestamp();

    const id = await ins('tasks', obj);
    await logAudit(req.u.id, 'CREATE', 'task', id, `Created task: ${obj.title}`);
    res.json({ id });
  })
);

router.put(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM tasks WHERE id=?', [id]);
    if (!existing || (!isAdmin(req) && existing.user_id !== req.u.id)) {
      return bad(res, 'Not allowed', 403);
    }

    const allowed = isAdmin(req)
      ? ['title', 'due', 'status', 'priority', 'notes', 'lead_id', 'booking_id']
      : ['status', 'notes'];
    const obj = pick(req.body, allowed);

    if (isAdmin(req)) {
      if (req.body.user_id !== undefined) obj.user_id = toInt(req.body.user_id);
      if (obj.lead_id !== undefined) obj.lead_id = toInt(obj.lead_id);
      if (obj.booking_id !== undefined) obj.booking_id = toInt(obj.booking_id);
    }
    if (obj.status === 'Done' && existing.status !== 'Done') {
      obj.completed_at = nowTimestamp();
    } else if (obj.status && obj.status !== 'Done') {
      obj.completed_at = '';
    }

    await up('tasks', id, obj);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    await db.run('DELETE FROM tasks WHERE id=?', [id]);
    res.json({ ok: true });
  })
);

module.exports = router;
