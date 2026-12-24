const app = require('../server');
const { initDb } = require('../src/db');

let initialization;

module.exports = async (req, res) => {
  try {
    if (!initialization) {
      initialization = initDb().catch(err => {
        initialization = null;
        throw err;
      });
    }

    await initialization;
    return app(req, res);
  } catch (err) {
    console.error('Vercel startup/database error:', err);
    return res.status(500).json({ error: 'Application initialization failed' });
  }
};
