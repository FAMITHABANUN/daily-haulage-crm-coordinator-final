# Daily Haulage CRM

Full-stack multi-user CRM and Freight Operations platform for **Daily Haulage**, built with Node.js, Express, SQLite (`better-sqlite3`), bcrypt password hashing, and httpOnly JWT session cookies.

## Modules Included
- **Dashboard**: Real-time KPIs (leads, open pipeline, quotes, active trips, revenue, gross margin %, customer receivables, conversion rate), daily call target progress bar, overdue follow-ups, active dispatch tracker, pipeline funnel, and team leaderboard.
- **Leads Pipeline**: Table and Kanban board views, search & multi-filter, duplicate mobile/company warning, CSV bulk import & export, slide-over detail drawer with Call/WhatsApp actions, Activity Timeline (Call, WhatsApp, Email, Meeting, Status Change), and 1-click Convert to Customer.
- **Freight Quotations**: Itemized rate builder (Base Freight, Loading, Unloading, Other charges, Discount, GST %), automatic `QT-YYYY-XXXX` numbering, print/PDF sheet, 1-click WhatsApp share, and 1-click Convert to Booking.
- **Customers & Shippers**: B2B account directory with GSTIN, PAN, billing address, payment/credit terms, and linked bookings/quotations history.
- **Fleet Partners & Transporters**: Directory of truck owners & brokers, vehicle types, operating lanes, KYC status, availability, ratings, and trip volume.
- **Bookings & Dispatch**: Trip lifecycle (`Confirmed → Vehicle Assigned → In Transit → Delivered → POD Received → Invoiced → Settled`), LR & E-Way Bill tracking, POD status, Customer Freight vs Fleet Cost gross margin calculation, printable Booking Confirmation / LR summary, and an integrated Receivable/Payable Payment Ledger.
- **Tasks & Daily Activity Logs**: Task assignment with priorities & due dates, plus daily outreach logs (calls, leads added, quotes sent, bookings closed).
- **WhatsApp & Message Composer**: Pre-built haulage outreach, quotation, dispatch, and POD/payment reminder templates that auto-fill from any Lead, Quote, or Booking.
- **Team & Audit Log (Admin)**: User & role management (`admin`, `employee`, `intern`), daily call targets, and security/activity audit log.

## Roles
- **admin**: Full visibility across all records; manages team logins, verifies Fleet KYC, assigns leads/tasks, edits/deletes any record, views audit log.
- **employee / intern**: Sees and manages their own assigned leads, customers, quotations, bookings, tasks, and daily logs; can view and add Fleet Partners and use WhatsApp templates.

## Run on Windows
1. Install Node.js 20+ LTS from https://nodejs.org
2. Double-click `start.bat` (first run installs packages).
3. Open `http://localhost:3000`
4. On a fresh database, the server seeds an initial admin account using `ADMIN_USERNAME` (default `admin`), `ADMIN_EMAIL` (default `admin@gmail.com`), and `ADMIN_PASSWORD` (default `12345SK`). **Change the password immediately** via **Change password** in the sidebar.

Or in a terminal:
```bash
npm install
npm start
```

## Deployment, Supabase PostgreSQL & Backup
- **Supabase PostgreSQL (Recommended for production)**:
  1. Open **Supabase Dashboard → SQL Editor** and run [supabase/schema.sql](supabase/schema.sql) (also auto-applied on startup).
  2. Copy your **Connection string (URI / Session pooler)** from **Project Settings → Database** into `.env` as `DATABASE_URL=...`.
  3. Run `npm start` — the server automatically connects to Supabase PostgreSQL instead of local SQLite.
- **Local SQLite mode**: Leave `DATABASE_URL` empty in `.env` and all data stays in `data/crm.db`. Copy `data/crm.db` regularly for backups. Never share `data/secret.txt` or `.env`.
- Behind HTTPS/reverse proxy, set `JWT_SECRET`, `ADMIN_PASSWORD` (before first run), `TRUST_PROXY=1`, and `PORT`.

## Project Structure
- `server.js`: Express server, security headers, static assets, API mounting
- `src/db.js`: SQLite schema, idempotent column migrations, initial seed data
- `src/auth.js`: JWT cookie auth, login rate limiter, role guards
- `src/helpers.js`: Validation, local date helpers, quote/payment calculators, audit logger
- `src/routes/`: Modular REST API endpoints (`users`, `leads`, `customers`, `fleet`, `quotes`, `bookings`, `tasks`, `logs`, `analytics`)
- `public/`: Single-page application (`index.html`, `css/app.css`, `js/api.js`, `js/ui.js`, `js/app.js`, `js/views/*`)
