const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');

const { initDb } = require('./src/db');
const { registerAuthRoutes, registerProfileRoutes, requireAuth, requireStaff } = require('./src/auth');
const { bad } = require('./src/helpers');

const app = express();
app.set('trust proxy', !!process.env.TRUST_PROXY);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '512kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.get('/vendor/html2pdf.bundle.min.js', (req, res) => {
  res.sendFile(path.join(__dirname, 'node_modules', 'html2pdf.js', 'dist', 'html2pdf.bundle.min.js'));
});

app.get(['/onboard', '/signup'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'onboard.html'));
});
app.get('/portal', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'portal.html'));
});

registerAuthRoutes(app);
app.use('/api/public/onboard', require('./src/routes/onboard'));

app.use('/api', requireAuth);
registerProfileRoutes(app);

// Client & Fleet Partner Portal API (strictly isolated to own customer_id / fleet_partner_id)
app.use('/api/portal', require('./src/routes/portal'));

// Internal CRM APIs (Staff only: admin / employee / intern)
app.use('/api/users', requireStaff, require('./src/routes/users'));
app.use('/api/leads', requireStaff, require('./src/routes/leads'));
app.use('/api/customers', requireStaff, require('./src/routes/customers'));
app.use('/api/fleet', requireStaff, require('./src/routes/fleet'));
app.use('/api/quotes', requireStaff, require('./src/routes/quotes'));
app.use('/api/bookings', requireStaff, require('./src/routes/bookings'));
app.use('/api/billing', requireStaff, require('./src/routes/billing'));
app.use('/api/tasks', requireStaff, require('./src/routes/tasks'));
app.use('/api/logs', requireStaff, require('./src/routes/logs'));
app.use('/api', requireStaff, require('./src/routes/analytics'));

app.use('/api', (req, res) => bad(res, 'Not found', 404));

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (req.path.startsWith('/api')) {
    return bad(res, err.message || 'Internal server error', 500);
  }
  res.status(500).send('Internal server error');
});

const PORT = process.env.PORT || 3000;

if (require.main === module) {
  initDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Daily Haulage CRM running at http://localhost:${PORT}`);
      });
    })
    .catch(err => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

module.exports = app;
