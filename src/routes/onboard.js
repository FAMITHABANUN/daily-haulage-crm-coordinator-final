const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { bad, ins, pick, toNum, nowTimestamp, localDate, logAudit } = require('../helpers');
const { wrap } = require('../auth');

const router = express.Router();

// Simple IP rate limiter for public onboarding submissions
const hits = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_SUBMISSIONS = 15;

function checkRateLimit(req, res) {
  const now = Date.now();
  for (const [k, v] of hits.entries()) {
    if (now - v.t > WINDOW_MS) hits.delete(k);
  }
  const key = req.ip || 'unknown';
  const rec = hits.get(key) || { n: 0, t: now };
  if (now - rec.t > WINDOW_MS) {
    rec.n = 0;
    rec.t = now;
  }
  if (rec.n >= MAX_SUBMISSIONS) {
    bad(res, 'Too many submissions from this network. Please try again in a few minutes.', 429);
    return false;
  }
  rec.n += 1;
  hits.set(key, rec);
  return true;
}

const cleanStr = (v, max = 300) => String(v || '').trim().slice(0, max);

// Public Client / Shipper Onboarding
router.post(
  '/client',
  wrap(async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    // Honeypot check
    if (req.body.website_hp) return res.json({ ok: true, ref: 'CL-0000' });

    const b = req.body;
    const company = cleanStr(b.company, 160);
    const contact = cleanStr(b.contact, 120);
    const mobile = cleanStr(b.mobile, 30);
    if (!company || !contact || !mobile) {
      return bad(res, 'Company name, contact person, and mobile number are required');
    }

    const adminRow = await db.get("SELECT id FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1");
    const defaultOwner = adminRow ? adminRow.id : null;

    const custData = {
      company,
      contact,
      mobile,
      email: cleanStr(b.email, 140),
      gstin: cleanStr(b.gstin, 20).toUpperCase(),
      pan: cleanStr(b.pan, 20).toUpperCase(),
      industry: cleanStr(b.industry, 100),
      address: cleanStr(b.address, 400),
      city: cleanStr(b.city, 100),
      state: cleanStr(b.state, 100),
      payment_terms: cleanStr(b.payment_terms || 'Advance', 60),
      credit_days: 0,
      credit_limit: 0,
      owner_id: defaultOwner,
      notes: `[Self-Onboarded] ${cleanStr(b.notes, 500)}`.trim(),
      active: 1,
      updated_at: nowTimestamp(),
    };

    const pickup = cleanStr(b.pickup, 120);
    const delivery = cleanStr(b.delivery, 120);
    const vehicle = cleanStr(b.vehicle, 120);
    const cargo = cleanStr(b.cargo, 120);
    const freq = cleanStr(b.freq || 'Weekly', 40);

    const portalUser = cleanStr(b.portal_username || b.email || '', 80).toLowerCase();
    const portalPwd = String(b.portal_password || '');
    if (portalPwd && portalPwd.length < 8) {
      return bad(res, 'Portal password must be at least 8 characters');
    }
    if (portalPwd && !portalUser) {
      return bad(res, 'Enter a Login ID / Email to create a Client Portal login');
    }
    if (portalPwd && (await db.get('SELECT 1 AS ok FROM users WHERE lower(username)=?', [portalUser]))) {
      return bad(res, 'That Login ID is already registered. Please choose another or sign in.');
    }

    const { customerId, leadId, userId } = await db.transaction(async tx => {
      const cid = await ins('customers', custData, tx);
      const lid = await ins(
        'leads',
        {
          company,
          contact,
          mobile,
          email: custData.email,
          city: custData.city,
          industry: custData.industry,
          pickup,
          delivery,
          vehicle,
          cargo,
          weight: cleanStr(b.weight, 60),
          freq,
          source: 'Website',
          status: pickup && delivery ? 'Requirement Received' : 'New Lead',
          next_fu: localDate(0),
          value: toNum(b.value, 0),
          remarks: `[Client Onboarding] ${cleanStr(b.notes, 400)}`.trim(),
          customer_id: cid,
          owner_id: defaultOwner,
          updated_at: nowTimestamp(),
        },
        tx
      );
      await ins(
        'lead_activities',
        {
          lead_id: lid,
          type: 'Note',
          outcome: 'Self-Onboarded',
          summary: `Client submitted onboarding form${pickup || delivery ? ` (${pickup || '?'} → ${delivery || '?'})` : ''}. Linked Customer #${cid}.`,
          next_fu: localDate(0),
          created_at: nowTimestamp(),
        },
        tx
      );
      let uid = null;
      if (portalPwd) {
        uid = await ins(
          'users',
          {
            name: contact,
            username: portalUser,
            email: custData.email || (portalUser.includes('@') ? portalUser : ''),
            hash: bcrypt.hashSync(portalPwd, 10),
            role: 'client',
            phone: mobile,
            customer_id: cid,
            active: 1,
          },
          tx
        );
      }
      return { customerId: cid, leadId: lid, userId: uid };
    });

    const ref = `CL-${String(customerId).padStart(4, '0')}`;
    await logAudit(userId, 'ONBOARD_CLIENT', 'customer', customerId, `${company} (${mobile}) self-onboarded; Lead #${leadId}${userId ? '; Portal login ' + portalUser : ''}`);
    res.json({ ok: true, ref, customer_id: customerId, lead_id: leadId, portal_login: userId ? portalUser : null });
  })
);

// Public Fleet Partner / Transporter Onboarding
router.post(
  '/fleet',
  wrap(async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    if (req.body.website_hp) return res.json({ ok: true, ref: 'FP-0000' });

    const b = req.body;
    const name = cleanStr(b.name, 120);
    const phone = cleanStr(b.phone, 30);
    const city = cleanStr(b.city, 100);
    const vehicles = cleanStr(b.vehicles, 300);

    if (!name || !phone || !city) {
      return bad(res, 'Owner/Broker name, primary mobile, and base city are required');
    }
    if (!vehicles) {
      return bad(res, 'Please select or enter at least one vehicle type');
    }

    const portalUser = cleanStr(b.portal_username || b.email || phone, 80).toLowerCase();
    const portalPwd = String(b.portal_password || '');
    if (portalPwd && portalPwd.length < 8) {
      return bad(res, 'Portal password must be at least 8 characters');
    }
    if (portalPwd && !portalUser) {
      return bad(res, 'Enter a Login ID / Email to create a Fleet Portal login');
    }
    if (portalPwd && (await db.get('SELECT 1 AS ok FROM users WHERE lower(username)=?', [portalUser]))) {
      return bad(res, 'That Login ID is already registered. Please choose another or sign in.');
    }

    const data = pick(b, ['company', 'alt_phone', 'email', 'state', 'lanes', 'bank_details']);
    const { fleetId, userId } = await db.transaction(async tx => {
      const fid = await ins(
        'fleet_partners',
        {
          name,
          company: cleanStr(data.company, 160),
          phone,
          alt_phone: cleanStr(data.alt_phone, 30),
          email: cleanStr(data.email, 140),
          city,
          state: cleanStr(data.state, 100),
          lanes: cleanStr(data.lanes, 300),
          vehicles,
          fleet_size: Math.max(1, parseInt(b.fleet_size, 10) || 1),
          pan: cleanStr(b.pan, 20).toUpperCase(),
          gstin: cleanStr(b.gstin, 20).toUpperCase(),
          bank_details: cleanStr(data.bank_details, 300),
          kyc_status: 'Pending',
          availability: 'Available',
          rating: 4,
          notes: `[Self-Onboarded] ${cleanStr(b.notes, 500)}`.trim(),
          updated_at: nowTimestamp(),
        },
        tx
      );
      let uid = null;
      if (portalPwd) {
        uid = await ins(
          'users',
          {
            name,
            username: portalUser,
            email: cleanStr(data.email, 140) || (portalUser.includes('@') ? portalUser : ''),
            hash: bcrypt.hashSync(portalPwd, 10),
            role: 'fleet',
            phone,
            fleet_partner_id: fid,
            active: 1,
          },
          tx
        );
      }
      return { fleetId: fid, userId: uid };
    });

    const ref = `FP-${String(fleetId).padStart(4, '0')}`;
    await logAudit(userId, 'ONBOARD_FLEET', 'fleet_partner', fleetId, `${name} (${phone}, ${city}) self-onboarded${userId ? '; Portal login ' + portalUser : ''}`);
    res.json({ ok: true, ref, fleet_id: fleetId, portal_login: userId ? portalUser : null });
  })
);

module.exports = router;

