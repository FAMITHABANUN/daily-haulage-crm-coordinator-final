const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { bad, ins, up, pick, toInt, logAudit } = require('../helpers');
const { requireAdmin, isAdmin, wrap } = require('../auth');

const router = express.Router();
const ROLES = ['admin', 'employee', 'intern', 'client', 'fleet'];

router.get(
  '/',
  wrap(async (req, res) => {
    if (isAdmin(req)) {
      return res.json(
        await db.all(
          'SELECT id, name, username, role, phone, email, target, customer_id, fleet_partner_id, active, joined, last_login FROM users ORDER BY id'
        )
      );
    }
    res.json(await db.all("SELECT id, name, role, active FROM users WHERE role IN ('admin','employee','intern') ORDER BY id"));
  })
);

router.post(
  '/',
  requireAdmin,
  wrap(async (req, res) => {
    const b = req.body;
    const username = String(b.username || '').trim().toLowerCase();
    if (!b.name || !username || String(b.password || '').length < 8) {
      return bad(res, 'Name, username and a password of 8+ characters are required');
    }
    if (!ROLES.includes(b.role)) return bad(res, 'Invalid role');
    if (await db.get('SELECT 1 AS ok FROM users WHERE lower(username)=?', [username])) {
      return bad(res, 'Username already exists');
    }

    const obj = pick(b, ['name', 'role', 'phone', 'email']);
    obj.username = username;
    if (obj.email) obj.email = obj.email.toLowerCase();
    obj.hash = bcrypt.hashSync(String(b.password), 10);
    obj.target = parseInt(b.target, 10) || 15;
    obj.active = b.active === undefined ? 1 : +b.active ? 1 : 0;
    obj.customer_id = obj.role === 'client' ? toInt(b.customer_id) : null;
    obj.fleet_partner_id = obj.role === 'fleet' ? toInt(b.fleet_partner_id) : null;

    if (obj.role === 'client' && !obj.customer_id) {
      return bad(res, 'Please select a Customer account for a client portal login');
    }
    if (obj.role === 'fleet' && !obj.fleet_partner_id) {
      return bad(res, 'Please select a Fleet Partner account for a fleet portal login');
    }

    const id = await ins('users', obj);
    await logAudit(req.u.id, 'CREATE', 'user', id, `Created user ${username} (${obj.role})`);
    res.json({ id });
  })
);

router.put(
  '/:id',
  requireAdmin,
  wrap(async (req, res) => {
    const id = toInt(req.params.id);
    const existing = await db.get('SELECT * FROM users WHERE id=?', [id]);
    if (!existing) return bad(res, 'User not found', 404);

    const b = req.body;
    const obj = pick(b, ['name', 'role', 'phone', 'email']);
    if (obj.role && !ROLES.includes(obj.role)) return bad(res, 'Invalid role');
    if (obj.email !== undefined) obj.email = obj.email.toLowerCase();
    if (b.target !== undefined) obj.target = parseInt(b.target, 10) || 15;
    if (b.active !== undefined) obj.active = +b.active ? 1 : 0;

    const finalRole = obj.role || existing.role;
    if (finalRole === 'client' && b.customer_id !== undefined) obj.customer_id = toInt(b.customer_id);
    if (finalRole === 'fleet' && b.fleet_partner_id !== undefined) obj.fleet_partner_id = toInt(b.fleet_partner_id);
    if (finalRole !== 'client') obj.customer_id = null;
    if (finalRole !== 'fleet') obj.fleet_partner_id = null;

    if (id === req.u.id && (obj.active === 0 || (obj.role && obj.role !== 'admin'))) {
      return bad(res, 'You cannot disable or demote yourself');
    }

    if (b.password) {
      if (String(b.password).length < 8) {
        return bad(res, 'Password must be at least 8 characters');
      }
      obj.hash = bcrypt.hashSync(String(b.password), 10);
    }

    await up('users', id, obj);
    await logAudit(req.u.id, 'UPDATE', 'user', id, `Updated user ${existing.username}`);
    res.json({ ok: true });
  })
);

module.exports = router;
