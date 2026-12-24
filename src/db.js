const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

// Load .env file if present (without overriding existing process.env)
function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}
loadEnv();

const dataDir = path.join(__dirname, '..', 'data');

const rawDbUrl = (process.env.DATABASE_URL || '').trim();
const isPg = /^postgres(ql)?:\/\//i.test(rawDbUrl);
if (process.env.VERCEL === '1' && !isPg) {
  throw new Error('DATABASE_URL must be a valid PostgreSQL URI in Vercel.');
}
if (rawDbUrl && !isPg) {
  console.warn(
    'Warning: DATABASE_URL must be a PostgreSQL URI (postgresql://...), not an https:// URL. ' +
      'Copy it from Supabase Dashboard -> Connect / Project Settings -> Database. Falling back to local SQLite.'
  );
}
const DATABASE_URL = isPg ? rawDbUrl : '';

// Convert SQLite `?` placeholders to PostgreSQL `$1, $2, ...` outside single-quoted literals
function toPgParams(sql) {
  let out = '';
  let idx = 1;
  let inSingle = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingle && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

let db;

if (isPg) {
  const { Pool, types } = require('pg');
  // Parse BIGINT (OID 20) as JS Number so IDs/counts compare strictly with ===
  types.setTypeParser(20, val => (val === null ? null : Number(val)));

  const pool = new Pool({
    connectionString: DATABASE_URL,
    max: 1,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl: DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },
  });

  const makeRunner = client => ({
    isPg: true,
    async all(sql, params = []) {
      const res = await client.query(toPgParams(sql), params);
      return res.rows;
    },
    async get(sql, params = []) {
      const res = await client.query(toPgParams(sql), params);
      return res.rows[0];
    },
    async run(sql, params = []) {
      const res = await client.query(toPgParams(sql), params);
      const id = res.rows && res.rows[0] && res.rows[0].id !== undefined ? Number(res.rows[0].id) : null;
      return { lastInsertRowid: id, changes: res.rowCount || 0 };
    },
  });

  const base = makeRunner(pool);
  db = {
    ...base,
    pool,
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const tx = makeRunner(client);
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
} else {
  fs.mkdirSync(dataDir, { recursive: true });
  const Database = require('better-sqlite3');
  const sqlite = new Database(path.join(dataDir, 'crm.db'));
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  const sqliteRunner = {
    isPg: false,
    async all(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },
    async get(sql, params = []) {
      return sqlite.prepare(sql).get(...params);
    },
    async run(sql, params = []) {
      const res = sqlite.prepare(sql).run(...params);
      return { lastInsertRowid: Number(res.lastInsertRowid || 0), changes: res.changes || 0 };
    },
  };

  db = {
    ...sqliteRunner,
    sqlite,
    async exec(sql) {
      sqlite.exec(sql);
    },
    async transaction(fn) {
      // better-sqlite3 transactions are synchronous; run sequentially with BEGIN/COMMIT
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(sqliteRunner);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

let initPromise = null;

async function initDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (isPg) {
      const schemaPath = path.join(__dirname, '..', 'supabase', 'schema.sql');
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await db.exec(schemaSql);
      await db.exec(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS customer_id BIGINT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS fleet_partner_id BIGINT;
      `);
      console.log('Connected to Supabase PostgreSQL');
    } else {
      await initSqliteSchema(db.sqlite);
      console.log('Connected to local SQLite (data/crm.db). Set DATABASE_URL in .env to use Supabase PostgreSQL.');
    }

    const hasUsers = await db.get('SELECT 1 AS ok FROM users LIMIT 1');
    if (!hasUsers) {
      const initialUser = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
      const initialEmail = (process.env.ADMIN_EMAIL || 'admin@gmail.com').trim().toLowerCase();
      const initialPwd = process.env.ADMIN_PASSWORD;
      if (!initialPwd || initialPwd.length < 12) throw new Error('Set a strong ADMIN_PASSWORD before initializing an empty production database.');
      await db.run("INSERT INTO users(name, username, email, hash, role) VALUES('Founder', ?, ?, ?, 'admin')", [
        initialUser,
        initialEmail,
        bcrypt.hashSync(initialPwd, 10),
      ]);
      console.log('First run: created admin user.');
    }
  })();
  return initPromise;
}

async function initSqliteSchema(sqlite) {
  sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'intern',
    phone TEXT DEFAULT '',
    target INTEGER DEFAULT 15,
    active INTEGER DEFAULT 1,
    joined TEXT DEFAULT (date('now'))
  );
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY,
    company TEXT NOT NULL,
    contact TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    industry TEXT DEFAULT '',
    pickup TEXT DEFAULT '',
    delivery TEXT DEFAULT '',
    vehicle TEXT DEFAULT '',
    cargo TEXT DEFAULT '',
    freq TEXT DEFAULT '',
    source TEXT DEFAULT '',
    status TEXT DEFAULT 'New Lead',
    next_fu TEXT DEFAULT '',
    value REAL DEFAULT 0,
    remarks TEXT DEFAULT '',
    owner_id INTEGER,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER,
    due TEXT DEFAULT '',
    status TEXT DEFAULT 'Pending'
  );
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY,
    date TEXT,
    user_id INTEGER,
    calls INTEGER DEFAULT 0,
    added INTEGER DEFAULT 0,
    notes TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS lead_activities (
    id INTEGER PRIMARY KEY,
    lead_id INTEGER NOT NULL,
    user_id INTEGER,
    type TEXT NOT NULL DEFAULT 'Note',
    outcome TEXT DEFAULT '',
    summary TEXT NOT NULL,
    next_fu TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY,
    company TEXT NOT NULL,
    contact TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    email TEXT DEFAULT '',
    gstin TEXT DEFAULT '',
    pan TEXT DEFAULT '',
    industry TEXT DEFAULT '',
    address TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    payment_terms TEXT DEFAULT 'Advance',
    credit_days INTEGER DEFAULT 0,
    credit_limit REAL DEFAULT 0,
    owner_id INTEGER,
    notes TEXT DEFAULT '',
    active INTEGER DEFAULT 1,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS fleet_partners (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    company TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    alt_phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    city TEXT DEFAULT '',
    state TEXT DEFAULT '',
    lanes TEXT DEFAULT '',
    vehicles TEXT DEFAULT '',
    fleet_size INTEGER DEFAULT 1,
    pan TEXT DEFAULT '',
    gstin TEXT DEFAULT '',
    bank_details TEXT DEFAULT '',
    kyc_status TEXT DEFAULT 'Pending',
    availability TEXT DEFAULT 'Available',
    rating INTEGER DEFAULT 4,
    notes TEXT DEFAULT '',
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS quotations (
    id INTEGER PRIMARY KEY,
    quote_no TEXT UNIQUE NOT NULL,
    lead_id INTEGER,
    customer_id INTEGER,
    company TEXT NOT NULL,
    contact TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    pickup TEXT NOT NULL,
    delivery TEXT NOT NULL,
    distance_km REAL DEFAULT 0,
    vehicle TEXT DEFAULT '',
    cargo TEXT DEFAULT '',
    weight TEXT DEFAULT '',
    base_freight REAL DEFAULT 0,
    loading_charges REAL DEFAULT 0,
    unloading_charges REAL DEFAULT 0,
    other_charges REAL DEFAULT 0,
    discount REAL DEFAULT 0,
    gst_percent REAL DEFAULT 0,
    total_amount REAL DEFAULT 0,
    valid_until TEXT DEFAULT '',
    payment_terms TEXT DEFAULT '50% Advance, 50% on POD',
    transit_days TEXT DEFAULT '',
    terms TEXT DEFAULT '',
    status TEXT DEFAULT 'Draft',
    owner_id INTEGER,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY,
    booking_no TEXT UNIQUE NOT NULL,
    quote_id INTEGER,
    lead_id INTEGER,
    customer_id INTEGER,
    fleet_partner_id INTEGER,
    company TEXT NOT NULL,
    contact TEXT DEFAULT '',
    mobile TEXT DEFAULT '',
    pickup TEXT NOT NULL,
    delivery TEXT NOT NULL,
    vehicle TEXT DEFAULT '',
    vehicle_no TEXT DEFAULT '',
    driver_name TEXT DEFAULT '',
    driver_phone TEXT DEFAULT '',
    cargo TEXT DEFAULT '',
    weight TEXT DEFAULT '',
    lr_no TEXT DEFAULT '',
    eway_bill TEXT DEFAULT '',
    pickup_date TEXT DEFAULT '',
    delivery_date TEXT DEFAULT '',
    customer_rate REAL DEFAULT 0,
    fleet_cost REAL DEFAULT 0,
    extra_charges REAL DEFAULT 0,
    customer_paid REAL DEFAULT 0,
    fleet_paid REAL DEFAULT 0,
    pod_status TEXT DEFAULT 'Pending',
    pod_ref TEXT DEFAULT '',
    status TEXT DEFAULT 'Confirmed',
    notes TEXT DEFAULT '',
    owner_id INTEGER,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY,
    booking_id INTEGER NOT NULL,
    direction TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    mode TEXT DEFAULT 'NEFT/RTGS',
    reference TEXT DEFAULT '',
    paid_on TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'Lead Outreach',
    body TEXT NOT NULL,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY,
    user_id INTEGER,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id INTEGER,
    details TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY,
    invoice_no TEXT UNIQUE NOT NULL,
    doc_type TEXT DEFAULT 'Tax Invoice',
    booking_id INTEGER,
    customer_id INTEGER,
    invoice_date TEXT DEFAULT '',
    due_date TEXT DEFAULT '',
    customer_name TEXT NOT NULL,
    customer_addr TEXT DEFAULT '',
    customer_gst TEXT DEFAULT '',
    vehicle_type TEXT DEFAULT '',
    vehicle_name TEXT DEFAULT '',
    vehicle_no TEXT DEFAULT '',
    route TEXT DEFAULT '',
    distance_km REAL DEFAULT 0,
    items_json TEXT DEFAULT '[]',
    subtotal REAL DEFAULT 0,
    gst_percent REAL DEFAULT 0,
    is_igst INTEGER DEFAULT 0,
    gst_amount REAL DEFAULT 0,
    total_amount REAL DEFAULT 0,
    advance_paid REAL DEFAULT 0,
    balance_due REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    status TEXT DEFAULT 'Issued',
    owner_id INTEGER,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT ''
  );
  `);

  const ensureColumns = (table, cols) => {
    const existing = new Set(sqlite.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
    for (const [name, def] of cols) {
      if (!existing.has(name)) sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
    }
  };
  ensureColumns('users', [
    ['email', "TEXT DEFAULT ''"],
    ['last_login', "TEXT DEFAULT ''"],
    ['customer_id', 'INTEGER'],
    ['fleet_partner_id', 'INTEGER'],
  ]);
  ensureColumns('leads', [['email', "TEXT DEFAULT ''"], ['city', "TEXT DEFAULT ''"], ['weight', "TEXT DEFAULT ''"], ['lost_reason', "TEXT DEFAULT ''"], ['customer_id', 'INTEGER'], ['updated_at', "TEXT DEFAULT ''"]]);
  ensureColumns('tasks', [['priority', "TEXT DEFAULT 'Normal'"], ['lead_id', 'INTEGER'], ['booking_id', 'INTEGER'], ['notes', "TEXT DEFAULT ''"], ['created_by', 'INTEGER'], ['created_at', "TEXT DEFAULT ''"], ['completed_at', "TEXT DEFAULT ''"]]);
  ensureColumns('logs', [['quotes_sent', 'INTEGER DEFAULT 0'], ['bookings_closed', 'INTEGER DEFAULT 0'], ['updated_at', "TEXT DEFAULT ''"]]);

  sqlite.exec(`
  CREATE INDEX IF NOT EXISTS idx_leads_owner ON leads(owner_id);
  CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
  CREATE INDEX IF NOT EXISTS idx_leads_next_fu ON leads(next_fu);
  CREATE INDEX IF NOT EXISTS idx_lead_act_lead ON lead_activities(lead_id);
  CREATE INDEX IF NOT EXISTS idx_quotes_owner ON quotations(owner_id);
  CREATE INDEX IF NOT EXISTS idx_bookings_owner ON bookings(owner_id);
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
  CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
  CREATE INDEX IF NOT EXISTS idx_invoices_owner ON invoices(owner_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
  CREATE INDEX IF NOT EXISTS idx_logs_user_date ON logs(user_id, date);
  `);

  if (!sqlite.prepare('SELECT 1 FROM templates').get()) {
    const insertTpl = sqlite.prepare('INSERT INTO templates(name, category, body) VALUES(?, ?, ?)');
    const defaults = [
      ['Initial Introduction', 'Lead Outreach', 'Hello {{contact}}, greetings from Daily Haulage! We specialize in reliable full-truckload (FTL) & part-load logistics across India. I saw your requirement for {{pickup}} to {{delivery}} ({{vehicle}}). Could we share a competitive freight quote for your next dispatch?'],
      ['Freight Quotation Share', 'Quotation', 'Dear {{contact}} ({{company}}),\n\nPlease find our freight quotation *{{quote_no}}*:\nâ€¢ Route: {{pickup}} â†’ {{delivery}}\nâ€¢ Vehicle: {{vehicle}}\nâ€¢ Cargo: {{cargo}}\nâ€¢ Total Freight: {{total_amount}}\nâ€¢ Payment Terms: {{payment_terms}}\nâ€¢ Valid Until: {{valid_until}}\n\nKindly confirm so we can lock the vehicle placement on priority.\nâ€“ {{sender}}, Daily Haulage'],
      ['Follow-up Reminder', 'Follow-up', 'Hi {{contact}}, following up regarding your {{pickup}} â†’ {{delivery}} movement for {{company}}. Do you have any dispatches scheduled this week? Happy to share updated vehicle availability and best rates.'],
      ['Vehicle & Driver Dispatch Details', 'Dispatch', 'Dear {{contact}}, your booking *{{booking_no}}* is confirmed!\nâ€¢ Route: {{pickup}} â†’ {{delivery}}\nâ€¢ Vehicle No: {{vehicle_no}} ({{vehicle}})\nâ€¢ Driver: {{driver_name}} ({{driver_phone}})\nâ€¢ LR No: {{lr_no}}\nâ€¢ Pickup Date: {{pickup_date}}\n\nThank you for shipping with Daily Haulage!'],
      ['POD & Balance Payment Reminder', 'POD & Payment', 'Dear {{contact}}, POD for booking *{{booking_no}}* ({{pickup}} â†’ {{delivery}}) has been submitted ({{pod_ref}}). Balance freight payable is *{{balance_due}}*. Kindly process the settlement at the earliest. Thank you!'],
    ];
    for (const row of defaults) insertTpl.run(...row);
  }
}

module.exports = { db, dataDir, isPg, initDb };



