const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, dataDir } = require('./db');
const { bad, up, nowTimestamp, logAudit } = require('./helpers');

const secretFile = path.join(dataDir, 'secret.txt');
if (!process.env.JWT_SECRET && !fs.existsSync(secretFile)) {
  fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'));
}
const SECRET = process.env.JWT_SECRET || fs.readFileSync(secretFile, 'utf8').trim();

const tries = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function cleanupTries() {
  const now = Date.now();
  for (const [k, v] of tries.entries()) {
    if (now - v.t > WINDOW_MS) tries.delete(k);
  }
}

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function registerAuthRoutes(app) {
  app.post(
    '/api/login',
    wrap(async (req, res) => {
      cleanupTries();
      const key = req.ip || 'unknown';
      const rec = tries.get(key) || { n: 0, t: Date.now() };
      if (Date.now() - rec.t > WINDOW_MS) {
        rec.n = 0;
        rec.t = Date.now();
      }
      if (rec.n >= MAX_ATTEMPTS) {
        return bad(res, 'Too many login attempts. Try again in 10 minutes.', 429);
      }

      const identifier = String(req.body.username || '').trim().toLowerCase();
      const password = String(req.body.password || '');
      const u = await db.get(
        'SELECT * FROM users WHERE (lower(username)=? OR (email != \'\' AND lower(email)=?)) AND active=1',
        [identifier, identifier]
      );

      if (!u || !bcrypt.compareSync(password, u.hash)) {
        rec.n += 1;
        tries.set(key, rec);
        return bad(res, 'Wrong username or password', 401);
      }

      tries.delete(key);
      await up('users', u.id, { last_login: nowTimestamp() });
      await logAudit(u.id, 'LOGIN', 'user', u.id, `Signed in from ${key}`);

      res.cookie('tk', jwt.sign({ id: u.id }, SECRET, { expiresIn: '12h' }), {
        httpOnly: true,
        sameSite: 'strict',
        secure: req.secure,
        maxAge: 12 * 60 * 60 * 1000,
      });
      res.json({ ok: true, role: u.role });
    })
  );

  app.post('/api/logout', (req, res) => {
    res.clearCookie('tk');
    res.json({ ok: true });
  });
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies && req.cookies.tk;
    if (!token) throw new Error('No token');
    const { id } = jwt.verify(token, SECRET);
    const u = await db.get(
      'SELECT id, name, username, role, phone, email, target, customer_id, fleet_partner_id, joined, last_login FROM users WHERE id=? AND active=1',
      [id]
    );
    if (!u) throw new Error('User not found');
    req.u = u;
    next();
  } catch {
    bad(res, 'Please sign in', 401);
  }
}

const isAdmin = req => req.u && req.u.role === 'admin';
const isStaff = req => req.u && ['admin', 'employee', 'intern'].includes(req.u.role);
const requireAdmin = (req, res, next) => (isAdmin(req) ? next() : bad(res, 'Admin only', 403));
const requireStaff = (req, res, next) => (isStaff(req) ? next() : bad(res, 'Staff access only', 403));

function registerProfileRoutes(app) {
  app.get('/api/me', (req, res) => res.json(req.u));

  app.post(
    '/api/password',
    wrap(async (req, res) => {
      const u = await db.get('SELECT * FROM users WHERE id=?', [req.u.id]);
      const current = String(req.body.current || '');
      const nextPwd = String(req.body.new || '');
      if (!u || !bcrypt.compareSync(current, u.hash)) {
        return bad(res, 'Current password is wrong');
      }
      if (nextPwd.length < 8) {
        return bad(res, 'New password must be at least 8 characters');
      }
      await up('users', u.id, { hash: bcrypt.hashSync(nextPwd, 10) });
      await logAudit(u.id, 'PASSWORD_CHANGE', 'user', u.id);
      res.json({ ok: true });
    })
  );
}

module.exports = {
  registerAuthRoutes,
  registerProfileRoutes,
  requireAuth,
  requireAdmin,
  requireStaff,
  isAdmin,
  isStaff,
  wrap,
};
