const { db } = require('./db');

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

const ins = async (table, obj, runner = db) => {
  const keys = Object.keys(obj);
  if (!keys.length) throw new Error('Empty insert payload');
  const suffix = runner.isPg ? ' RETURNING id' : '';
  const sql = `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})${suffix}`;
  const res = await runner.run(sql, Object.values(obj));
  return res.lastInsertRowid;
};

const up = async (table, id, obj, runner = db) => {
  const keys = Object.keys(obj);
  if (!keys.length) return 0;
  const sql = `UPDATE ${table} SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`;
  const res = await runner.run(sql, [...Object.values(obj), id]);
  return res.changes;
};

const pick = (body, keys) => {
  const out = {};
  for (const k of keys) {
    if (body[k] !== undefined) {
      out[k] = typeof body[k] === 'string' ? body[k].trim() : body[k];
    }
  }
  return out;
};

const toInt = v => {
  if (v === '' || v === null || v === undefined) return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
};

const toNum = (v, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const nowTimestamp = () => {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

async function nextDocNumber(table, col, prefix, runner = db) {
  const year = new Date().getFullYear();
  const likePattern = `${prefix}-${year}-%`;
  const rows = await runner.all(`SELECT ${col} AS code FROM ${table} WHERE ${col} LIKE ?`, [likePattern]);
  let maxSeq = 0;
  for (const r of rows) {
    const parts = String(r.code || '').split('-');
    const seq = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

function calcQuoteTotal(q) {
  const base = toNum(q.base_freight, 0);
  const loading = toNum(q.loading_charges, 0);
  const unloading = toNum(q.unloading_charges, 0);
  const other = toNum(q.other_charges, 0);
  const discount = toNum(q.discount, 0);
  const gst = toNum(q.gst_percent, 0);
  const subtotal = Math.max(0, base + loading + unloading + other - discount);
  const total = Math.round((subtotal + (subtotal * gst) / 100) * 100) / 100;
  return { subtotal, total };
}

async function syncBookingPayments(bookingId, runner = db) {
  const recRow = await runner.get(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE booking_id=? AND direction='Receivable'",
    [bookingId]
  );
  const payRow = await runner.get(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE booking_id=? AND direction='Payable'",
    [bookingId]
  );
  const rec = Number((recRow && recRow.total) || 0);
  const pay = Number((payRow && payRow.total) || 0);
  await runner.run('UPDATE bookings SET customer_paid=?, fleet_paid=?, updated_at=? WHERE id=?', [
    rec,
    pay,
    nowTimestamp(),
    bookingId,
  ]);
  return { customer_paid: rec, fleet_paid: pay };
}

async function logAudit(userId, action, entity, entityId = null, details = '') {
  try {
    await db.run(
      'INSERT INTO audit_log(user_id, action, entity, entity_id, details, created_at) VALUES(?,?,?,?,?,?)',
      [userId || null, action, entity, entityId, String(details || '').slice(0, 500), nowTimestamp()]
    );
  } catch {
    // Never fail primary business operations due to audit logging
  }
}

module.exports = {
  bad,
  ins,
  up,
  pick,
  toInt,
  toNum,
  localDate,
  nowTimestamp,
  nextDocNumber,
  calcQuoteTotal,
  syncBookingPayments,
  logAudit,
};
