import {
  $, E, S, api, DH_FLEET_GROUPS, DH_VEHICLE_MODELS, DH_DEFAULT_RATES, DH_DEFAULT_TERMS,
  today, addd, money, inr, inrWords, formatDateIN, buildPaperShell, getBiz, nl,
  isA, statusClass, refreshAll
} from '../api.js';
import { downloadElementPdf, opt, toast } from '../ui.js';

let activeTab = 'inv'; // 'inv' | 'rate' | 'calc' | 'card' | 'rental' | 'history'
let navigateFn = null;

// Working draft state for Billing Desk
const D = {
  inv: {
    id: null,
    booking_id: '',
    customer_id: '',
    doc_type: 'Tax Invoice',
    invoice_no: '',
    invoice_date: '',
    due_date: '',
    customer_name: '',
    customer_addr: '',
    customer_gst: '',
    vehicle_type: '',
    vehicle_name: '',
    vehicle_no: '',
    route: '',
    distance_km: '',
    items: [{ d: '', q: 1, r: '' }],
    gst_percent: '0',
    is_igst: '0',
    advance_paid: '',
    notes: '',
  },
  rate: {
    r_no: '',
    r_date: '',
    r_valid: '',
    rc_name: '',
    rc_attn: '',
    rows: [{ s: 'Container transport', u: 'Per trip', f: '', t: '', v: '', k: '', r: '' }],
    terms: DH_DEFAULT_TERMS,
  },
  calc: {
    from: '',
    to: '',
    dist: '',
    trip: '1',
    vt: '',
    rate: '',
    min: '',
    toll: '',
    load: '',
    wh: '',
    wr: '',
    oth: '',
    gst: '0',
    cost: '',
    extras: {},
  },
  rental: {
    avgKm: '2500',
  },
};

function ensureDefaults() {
  const t = today();
  if (!D.inv.invoice_date) D.inv.invoice_date = t;
  if (!D.inv.due_date) D.inv.due_date = addd(15);
  if (!D.inv.invoice_no) {
    const yr = new Date().getFullYear();
    const nextSeq = S.invoices.length + 1;
    D.inv.invoice_no = `DH-${yr}-${String(nextSeq).padStart(4, '0')}`;
  }
  if (!D.rate.r_date) D.rate.r_date = t;
  if (!D.rate.r_valid) D.rate.r_valid = addd(15);
  if (!D.rate.r_no) {
    D.rate.r_no = 'RS-' + t;
  }
}

function getRateCard() {
  const rc = (S.settings && S.settings.rate_card) || {};
  return {
    vt: { ...DH_DEFAULT_RATES, ...(rc.vt || {}) },
    ch: Array.isArray(rc.ch) && rc.ch.length ? rc.ch : [],
  };
}

export function openBillingFromBooking(bookingId) {
  const b = S.bookings.find(x => x.id === bookingId);
  if (!b) return;
  const cust = b.customer_id ? S.customers.find(c => c.id === b.customer_id) : null;
  ensureDefaults();
  D.inv = {
    ...D.inv,
    id: null,
    booking_id: b.id,
    customer_id: b.customer_id || '',
    doc_type: 'Tax Invoice',
    invoice_no: `DH-${new Date().getFullYear()}-${String(S.invoices.length + 1).padStart(4, '0')}`,
    invoice_date: today(),
    due_date: addd(15),
    customer_name: b.company,
    customer_addr: (cust && cust.address) || '',
    customer_gst: (cust && cust.gstin) || '',
    vehicle_type: DH_DEFAULT_RATES[b.vehicle] ? b.vehicle : '',
    vehicle_name: b.vehicle || '',
    vehicle_no: b.vehicle_no || '',
    route: `${b.pickup} to ${b.delivery}`,
    distance_km: '',
    items: [
      { d: `Freight – ${b.pickup} to ${b.delivery}${b.lr_no ? ' (LR: ' + b.lr_no + ')' : ''}`, q: 1, r: Number(b.customer_rate || 0) },
      ...(Number(b.extra_charges) ? [{ d: 'Extra / Detention Charges', q: 1, r: Number(b.extra_charges) }] : []),
    ],
    gst_percent: '0',
    is_igst: '0',
    advance_paid: Number(b.customer_paid || 0) || '',
    notes: b.eway_bill ? `E-Way Bill No: ${b.eway_bill}` : '',
  };
  activeTab = 'inv';
  if (navigateFn) navigateFn('billing');
  else renderBilling(navigateFn);
}

export function renderBilling(navigate) {
  if (navigate) navigateFn = navigate;
  ensureDefaults();
  const rc = getRateCard();
  const biz = getBiz();

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Billing &amp; PDF Desk</h1>
        <p class="sub">Generate GST Tax Invoices, Rate Sheets, Freight Margin Calculations &amp; DH Fleet Rate Card PDFs.</p>
      </div>
      <div class="bar" style="margin:0">
        <button class="btn pri" id="bDlPdf">Download PDF</button>
        <button class="btn" id="bPrint">Print</button>
        <button class="btn" id="bNewDoc">New Document</button>
      </div>
    </div>

    <div class="bar">
      <div class="btn-group" id="bTabs">
        <button class="btn sm ${activeTab === 'inv' ? 'on' : ''}" data-btab="inv">Invoice</button>
        <button class="btn sm ${activeTab === 'rate' ? 'on' : ''}" data-btab="rate">Rate Sheet</button>
        <button class="btn sm ${activeTab === 'calc' ? 'on' : ''}" data-btab="calc">Rate Calculator</button>
        <button class="btn sm ${activeTab === 'card' ? 'on' : ''}" data-btab="card">Rate Card</button>
        <button class="btn sm ${activeTab === 'rental' ? 'on' : ''}" data-btab="rental">Partner Rental Card</button>
        <button class="btn sm ${activeTab === 'history' ? 'on' : ''}" data-btab="history">Saved Invoices (${S.invoices.length})</button>
      </div>
    </div>

    ${activeTab === 'history' ? renderInvoiceHistory() : `
      <div class="billing-split">
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="card" id="bControls">
            ${activeTab === 'inv' ? renderInvControls(rc) : ''}
            ${activeTab === 'rate' ? renderRateControls() : ''}
            ${activeTab === 'calc' ? renderCalcControls(rc) : ''}
            ${activeTab === 'card' ? renderCardControls(rc) : ''}
            ${activeTab === 'rental' ? renderRentalControls(rc) : ''}
          </div>

          <details class="card" id="bizDetailsBox">
            <summary style="cursor:pointer;font-weight:700">Business Profile &amp; Bank Details (${E(biz.name)})</summary>
            <form id="bizForm" class="f" style="margin-top:12px">
              <label class="w">Business Name<input name="name" value="${E(biz.name)}" ${isA() ? '' : 'readonly'}></label>
              <label class="w">Address<textarea name="addr" rows="2" ${isA() ? '' : 'readonly'}>${E(biz.addr)}</textarea></label>
              <label>Phone<input name="phone" value="${E(biz.phone)}" ${isA() ? '' : 'readonly'}></label>
              <label>Email<input name="email" value="${E(biz.email)}" ${isA() ? '' : 'readonly'}></label>
              <label>GSTIN<input name="gstin" value="${E(biz.gstin)}" placeholder="33AAAAA0000A1Z5" ${isA() ? '' : 'readonly'}></label>
              <label>PAN<input name="pan" value="${E(biz.pan)}" placeholder="AAAAA0000A" ${isA() ? '' : 'readonly'}></label>
              <label class="w">Bank &amp; UPI Details<textarea name="bank" rows="3" placeholder="Bank Name, A/C No, IFSC, UPI ID" ${isA() ? '' : 'readonly'}>${E(biz.bank)}</textarea></label>
              ${isA() ? '<div class="w"><button class="btn pri sm" type="submit">Save Business Profile</button></div>' : '<small class="w" style="color:var(--mute)">Only admins can update shared business details.</small>'}
            </form>
          </details>
        </div>

        <div class="billing-pv">
          <div id="print-area" class="dh-paper"></div>
        </div>
      </div>
    `}
  `;

  $('#m').querySelectorAll('[data-btab]').forEach(btn => {
    btn.onclick = () => {
      activeTab = btn.dataset.btab;
      renderBilling();
    };
  });

  $('#bPrint').onclick = () => window.print();
  $('#bDlPdf').onclick = async () => {
    if (activeTab === 'history') {
      activeTab = 'inv';
      renderBilling();
    }
    const btn = $('#bDlPdf');
    btn.disabled = true;
    btn.textContent = 'Preparing PDF...';
    try {
      const nameMap = {
        inv: `Invoice-${D.inv.invoice_no || 'DH'}`,
        rate: `Rate-Sheet-${D.rate.r_no || 'RS'}`,
        calc: 'Rate-Calculation',
        card: 'Rate-Card',
        rental: 'Partner-Rental-Rate-Card',
      };
      await downloadElementPdf($('#print-area'), `Daily-Haulage-${nameMap[activeTab] || 'Document'}.pdf`);
    } catch (ex) {
      toast(ex.message || 'PDF generation failed', 'bad');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Download PDF';
    }
  };

  $('#bNewDoc').onclick = () => {
    if (activeTab === 'inv') {
      D.inv = {
        ...D.inv,
        id: null,
        booking_id: '',
        customer_id: '',
        invoice_no: `DH-${new Date().getFullYear()}-${String(S.invoices.length + 1).padStart(4, '0')}`,
        invoice_date: today(),
        due_date: addd(15),
        customer_name: '',
        customer_addr: '',
        customer_gst: '',
        vehicle_no: '',
        route: '',
        distance_km: '',
        items: [{ d: '', q: 1, r: '' }],
        advance_paid: '',
        notes: '',
      };
    } else if (activeTab === 'rate') {
      D.rate.rc_name = '';
      D.rate.rc_attn = '';
      D.rate.rows = [{ s: 'Container transport', u: 'Per trip', f: '', t: '', v: '', k: '', r: '' }];
    }
    renderBilling();
  };

  if (activeTab === 'history') {
    wireHistoryHandlers();
    return;
  }

  wireBizForm();
  if (activeTab === 'inv') wireInvControls(rc);
  if (activeTab === 'rate') wireRateControls();
  if (activeTab === 'calc') wireCalcControls(rc);
  if (activeTab === 'card') wireCardControls(rc);
  if (activeTab === 'rental') wireRentalControls();

  renderPreview(rc);
}

function dhFleetOptions(selected) {
  let html = '<option value="">Select DH vehicle type</option>';
  for (const [grp, items] of Object.entries(DH_FLEET_GROUPS)) {
    html += `<optgroup label="${E(grp)}">${items.map(x => `<option value="${E(x)}" ${x === selected ? 'selected' : ''}>${E(x)}</option>`).join('')}</optgroup>`;
  }
  return html;
}

function vehicleModelOptions(selected) {
  let html = '<option value="">Select vehicle model (optional)</option>';
  for (const [grp, items] of Object.entries(DH_VEHICLE_MODELS)) {
    html += `<optgroup label="${E(grp)}">${items.map(x => `<option value="${E(x)}" ${x === selected ? 'selected' : ''}>${E(x)}</option>`).join('')}</optgroup>`;
  }
  return html;
}

function renderInvControls(rc) {
  const x = D.inv;
  return `
    <h2>${x.id ? 'Edit Invoice ' + E(x.invoice_no) : 'Invoice Details'}</h2>
    <div class="f">
      <label class="w">Pre-fill from Booking (Optional)
        <select id="bFillBooking">
          <option value="">-- Select Booking to auto-fill --</option>
          ${S.bookings.slice(0, 50).map(b => `<option value="${b.id}" ${b.id == x.booking_id ? 'selected' : ''}>${E(b.booking_no)} · ${E(b.company)} (${E(b.pickup)}→${E(b.delivery)})</option>`).join('')}
        </select>
      </label>
      <label>Document Type
        <select data-inv="doc_type">${opt(['Tax Invoice', 'Invoice', 'Proforma Invoice'], x.doc_type)}</select>
      </label>
      <label>Invoice Number<input data-inv="invoice_no" value="${E(x.invoice_no)}"></label>
      <label>Invoice Date<input data-inv="invoice_date" type="date" value="${E(x.invoice_date)}"></label>
      <label>Due Date<input data-inv="due_date" type="date" value="${E(x.due_date)}"></label>

      <div class="f-section">Customer &amp; Trip</div>
      <label class="w">Customer Name *<input data-inv="customer_name" list="invCustList" value="${E(x.customer_name)}" placeholder="Company or client name">
        <datalist id="invCustList">${S.customers.map(c => `<option value="${E(c.company)}">`).join('')}</datalist>
      </label>
      <label class="w">Customer Address<textarea data-inv="customer_addr" rows="2">${E(x.customer_addr)}</textarea></label>
      <label>Customer GSTIN<input data-inv="customer_gst" value="${E(x.customer_gst)}" placeholder="33AAAAA0000A1Z5"></label>
      <label>Vehicle Reg. No<input data-inv="vehicle_no" value="${E(x.vehicle_no)}" placeholder="TN38AB1234"></label>
      <label>DH Fleet Type<select data-inv="vehicle_type" id="invVt">${dhFleetOptions(x.vehicle_type)}</select></label>
      <label>Vehicle Model<select data-inv="vehicle_name">${vehicleModelOptions(x.vehicle_name)}</select></label>
      <label>Route<input data-inv="route" value="${E(x.route)}" placeholder="Coimbatore to Chennai"></label>
      <label>Distance (km)<input data-inv="distance_km" type="number" min="0" step="any" value="${E(x.distance_km)}"></label>

      <div class="w bar" style="margin:2px 0">
        <button type="button" class="btn sm pri" id="invFetchFreight">Auto-Fetch Freight (50 km min)</button>
      </div>

      <div class="f-section">Line Items</div>
      <div class="w" id="invItemsHost">
        ${x.items.map((it, idx) => `
          <div class="line-item-row">
            <input data-item-idx="${idx}" data-item-k="d" placeholder="Description" value="${E(it.d)}">
            <input data-item-idx="${idx}" data-item-k="q" type="number" min="0" step="any" placeholder="Qty" value="${E(it.q)}">
            <input data-item-idx="${idx}" data-item-k="r" type="number" min="0" step="any" placeholder="Rate ₹" value="${E(it.r)}">
            <button type="button" class="btn sm del" data-item-del="${idx}">×</button>
          </div>
        `).join('')}
      </div>
      <div class="w bar" style="margin:2px 0">
        <button type="button" class="btn sm" id="invAddItem">+ Add Line Item</button>
        <select id="invStdSvc" style="flex:1">
          ${rc.ch.map((c, i) => `<option value="${i}">${E(c.n)}${c.a ? ' – ₹' + E(c.a) + ' ' + E(c.u) : ''}</option>`).join('')}
        </select>
        <button type="button" class="btn sm" id="invAddSvc">+ Add Service</button>
      </div>

      <div class="f-section">Tax &amp; Totals</div>
      <label>GST Rate
        <select data-inv="gst_percent">${opt([{ value: '0', label: 'No GST (0%)' }, { value: '5', label: '5%' }, { value: '12', label: '12%' }, { value: '18', label: '18%' }], String(x.gst_percent))}</select>
      </label>
      <label>Tax Type
        <select data-inv="is_igst">${opt([{ value: '0', label: 'CGST + SGST (within Tamil Nadu)' }, { value: '1', label: 'IGST (other state)' }], String(x.is_igst))}</select>
      </label>
      <label>Advance Received (₹)<input data-inv="advance_paid" type="number" min="0" step="any" value="${E(x.advance_paid)}"></label>
      <label class="w">Notes / E-Way Bill Ref<textarea data-inv="notes" rows="2">${E(x.notes)}</textarea></label>

      <div class="w bar" style="margin:6px 0 0">
        <button type="button" class="btn pri" id="saveInvBtn">${x.id ? 'Update Saved Invoice' : 'Save Invoice to CRM'}</button>
      </div>
    </div>
  `;
}

function wireInvControls(rc) {
  $('#bFillBooking').onchange = e => {
    const bid = Number(e.target.value);
    if (bid) openBillingFromBooking(bid);
  };

  $('#bControls').querySelectorAll('[data-inv]').forEach(el => {
    const handler = () => {
      const k = el.dataset.inv;
      D.inv[k] = el.value;
      if (k === 'customer_name') {
        const cust = S.customers.find(c => c.company.toLowerCase() === el.value.trim().toLowerCase());
        if (cust) {
          D.inv.customer_id = cust.id;
          if (!D.inv.customer_addr && cust.address) {
            D.inv.customer_addr = cust.address;
            const addrEl = $('#bControls [data-inv="customer_addr"]');
            if (addrEl) addrEl.value = cust.address;
          }
          if (!D.inv.customer_gst && cust.gstin) {
            D.inv.customer_gst = cust.gstin;
            const gstEl = $('#bControls [data-inv="customer_gst"]');
            if (gstEl) gstEl.value = cust.gstin;
          }
        }
      }
      if ((k === 'vehicle_type' || k === 'distance_km' || k === 'route') && D.inv.vehicle_type) {
        applyAutoFreight(rc, false);
      }
      renderPreview(rc);
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });

  const applyAutoFreight = (rcObj, alertIfMissing) => {
    const vt = D.inv.vehicle_type;
    if (!vt) {
      if (alertIfMissing) toast('Select a DH Fleet Type first', 'bad');
      return;
    }
    const rObj = rcObj.vt[vt] || DH_DEFAULT_RATES[vt] || {};
    const r = Number(rObj.r || 0);
    const m = Number(rObj.m || r * 50);
    if (!r && !m) return;
    const dist = Number(D.inv.distance_km || 0);
    const effKm = Math.max(dist, 50);
    const fr = Math.max(r ? effKm * r : m, m);
    let desc = 'Freight' + (D.inv.route ? ' – ' + D.inv.route : '');
    if (dist > 0 && dist < 50 && r > 0) desc += ` (${dist} km actual, 50 km min trip applied @ ₹${money(r)}/km)`;
    else if (dist >= 50 && r > 0) desc += ` (${dist} km @ ₹${money(r)}/km)`;
    else if (r > 0) desc += ` (50 km min trip @ ₹${money(r)}/km)`;

    let target = D.inv.items.find(it => it.d.toLowerCase().startsWith('freight') || (!it.d && !it.r));
    if (!target) {
      target = { d: desc, q: 1, r: fr.toFixed(2) };
      D.inv.items.unshift(target);
    } else {
      target.d = desc;
      target.q = 1;
      target.r = fr.toFixed(2);
    }
    renderBilling();
  };

  $('#invFetchFreight').onclick = () => applyAutoFreight(rc, true);

  $('#bControls').querySelectorAll('[data-item-idx]').forEach(el => {
    el.oninput = () => {
      const idx = Number(el.dataset.itemIdx);
      D.inv.items[idx][el.dataset.itemK] = el.value;
      renderPreview(rc);
    };
  });
  $('#bControls').querySelectorAll('[data-item-del]').forEach(btn => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.itemDel);
      if (D.inv.items.length > 1) D.inv.items.splice(idx, 1);
      else D.inv.items[0] = { d: '', q: 1, r: '' };
      renderBilling();
    };
  });
  $('#invAddItem').onclick = () => {
    D.inv.items.push({ d: '', q: 1, r: '' });
    renderBilling();
  };
  $('#invAddSvc').onclick = () => {
    const svc = rc.ch[Number($('#invStdSvc').value)];
    if (!svc) return;
    D.inv.items.push({ d: `${svc.n} (${svc.u})`, q: 1, r: svc.a || '' });
    renderBilling();
  };

  $('#saveInvBtn').onclick = async () => {
    if (!D.inv.customer_name.trim()) return toast('Customer name is required', 'bad');
    try {
      const payload = { ...D.inv, items: D.inv.items };
      if (D.inv.id) {
        await api('PUT', '/billing/invoices/' + D.inv.id, payload);
        toast('Invoice updated');
      } else {
        const res = await api('POST', '/billing/invoices', payload);
        D.inv.id = res.id;
        D.inv.invoice_no = res.invoice_no;
        toast(`Saved ${res.invoice_no}`);
      }
      await refreshAll();
      renderBilling();
    } catch (ex) {
      toast(ex.message, 'bad');
    }
  };
}

function renderRateControls() {
  const x = D.rate;
  return `
    <h2>Rate Sheet Details</h2>
    <div class="f">
      <label>Rate Sheet No<input data-rate="r_no" value="${E(x.r_no)}"></label>
      <label>Date<input data-rate="r_date" type="date" value="${E(x.r_date)}"></label>
      <label>Valid Until<input data-rate="r_valid" type="date" value="${E(x.r_valid)}"></label>
      <label>Prepared For (Customer)<input data-rate="rc_name" value="${E(x.rc_name)}" placeholder="Company name"></label>
      <label class="w">Kind Attention<input data-rate="rc_attn" value="${E(x.rc_attn)}" placeholder="Contact person"></label>

      <div class="f-section">Routes &amp; Rates</div>
      <div class="w">
        ${x.rows.map((r, i) => `
          <div class="rate-row-card">
            <select data-rr="${i}" data-rk="s">${opt(['Container transport', 'Tipper transport', 'Dedicated vehicle', 'Transport coordination'], r.s)}</select>
            <select data-rr="${i}" data-rk="u">${opt(['Per trip', 'Per tonne', 'Per hour', 'Per month'], r.u)}</select>
            <input data-rr="${i}" data-rk="f" placeholder="From city" value="${E(r.f)}">
            <input data-rr="${i}" data-rk="t" placeholder="To city" value="${E(r.t)}">
            <input data-rr="${i}" data-rk="v" placeholder="Vehicle / Load" value="${E(r.v)}">
            <div style="display:flex;gap:5px">
              <input data-rr="${i}" data-rk="k" type="number" min="0" step="any" placeholder="km" value="${E(r.k)}" style="width:72px">
              <input data-rr="${i}" data-rk="r" type="number" min="0" step="any" placeholder="Rate ₹" value="${E(r.r)}" style="flex:1">
              <button type="button" class="btn sm del" data-rr-del="${i}">×</button>
            </div>
          </div>
        `).join('')}
        <button type="button" class="btn sm" id="addRateRowBtn">+ Add Route</button>
      </div>

      <label class="w">Commercial Terms (one per line)<textarea data-rate="terms" rows="5">${E(x.terms)}</textarea></label>
    </div>
  `;
}

function wireRateControls() {
  $('#bControls').querySelectorAll('[data-rate]').forEach(el => {
    el.oninput = () => {
      D.rate[el.dataset.rate] = el.value;
      renderPreview(getRateCard());
    };
  });
  $('#bControls').querySelectorAll('[data-rr]').forEach(el => {
    const fn = () => {
      D.rate.rows[Number(el.dataset.rr)][el.dataset.rk] = el.value;
      renderPreview(getRateCard());
    };
    el.oninput = fn;
    el.onchange = fn;
  });
  $('#bControls').querySelectorAll('[data-rr-del]').forEach(btn => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.rrDel);
      if (D.rate.rows.length > 1) D.rate.rows.splice(idx, 1);
      else D.rate.rows[0] = { s: 'Container transport', u: 'Per trip', f: '', t: '', v: '', k: '', r: '' };
      renderBilling();
    };
  });
  $('#addRateRowBtn').onclick = () => {
    D.rate.rows.push({ s: 'Container transport', u: 'Per trip', f: '', t: '', v: '', k: '', r: '' });
    renderBilling();
  };
}

function calcValues(rc) {
  const c = D.calc;
  const d = Number(c.dist || 0);
  const m = Number(c.trip || 1);
  const r = Number(c.rate || 0);
  const km = d * m;
  const minKm = 50 * m;
  const autoMin = r * minKm;
  const mn = Number(c.min || autoMin);
  const fr = km > 0 ? Math.max(km * r, mn, autoMin) : mn || 0;
  const toll = Number(c.toll || 0);
  const ld = Number(c.load || 0);
  const wt = Number(c.wh || 0) * Number(c.wr || 0);
  const oth = Number(c.oth || 0);

  let os = 0;
  const extraLines = [];
  rc.ch.forEach((svc, i) => {
    const st = c.extras[i];
    if (st && st.on) {
      const qty = Number(st.qty || 1);
      const amt = Number(svc.a || 0);
      os += qty * amt;
      extraLines.push({ n: svc.n, u: svc.u, a: amt, q: qty, t: qty * amt });
    }
  });

  const sub = fr + toll + ld + wt + oth + os;
  const gp = Number(c.gst || 0);
  const g = (sub * gp) / 100;
  const cost = Number(c.cost || 0);
  return { d, m, r, mn, km, minKm, fr, toll, ld, wt, oth, os, extraLines, sub, gp, g, tot: sub + g, cost };
}

function renderCalcControls(rc) {
  const c = D.calc;
  const k = calcValues(rc);
  const margin = k.sub - k.cost;
  const marginPct = k.sub ? ((100 * margin) / k.sub).toFixed(1) : '0.0';

  return `
    <h2>Freight &amp; Margin Calculator</h2>
    <div class="f">
      <label>From<input data-calc="from" value="${E(c.from)}" placeholder="Coimbatore"></label>
      <label>To<input data-calc="to" value="${E(c.to)}" placeholder="Chennai"></label>
      <label>One-Way Distance (km)<input data-calc="dist" type="number" min="0" step="any" value="${E(c.dist)}"></label>
      <label>Trip Type<select data-calc="trip">${opt([{ value: '1', label: 'One way (50 km min)' }, { value: '2', label: 'Round trip (100 km min)' }], c.trip)}</select></label>
      <label class="w">DH Fleet Vehicle<select data-calc="vt" id="calcVt">${dhFleetOptions(c.vt)}</select></label>
      <label>Rate per km (₹)<input data-calc="rate" type="number" min="0" step="any" value="${E(c.rate)}"></label>
      <label>Min Freight (₹, 50 km)<input data-calc="min" type="number" min="0" step="any" value="${E(c.min)}"></label>
      <label>Tolls (₹)<input data-calc="toll" type="number" min="0" step="any" value="${E(c.toll)}"></label>
      <label>Loading / Unloading (₹)<input data-calc="load" type="number" min="0" step="any" value="${E(c.load)}"></label>
      <label>Waiting Hours<input data-calc="wh" type="number" min="0" step="any" value="${E(c.wh)}"></label>
      <label>Waiting Rate / hr (₹)<input data-calc="wr" type="number" min="0" step="any" value="${E(c.wr)}"></label>
      <label>Other Charges (₹)<input data-calc="oth" type="number" min="0" step="any" value="${E(c.oth)}"></label>
      <label>GST %<select data-calc="gst">${opt([{ value: '0', label: 'No GST' }, { value: '5', label: '5%' }, { value: '12', label: '12%' }, { value: '18', label: '18%' }], c.gst)}</select></label>

      <div class="f-section">Extra Services</div>
      <div class="w">
        ${rc.ch.map((svc, i) => {
          const st = c.extras[i] || { on: false, qty: 1 };
          return `<div class="row" style="margin:4px 0">
            <label style="flex-direction:row;align-items:center;gap:6px;flex:1;color:var(--ink)">
              <input type="checkbox" data-ex-ck="${i}" ${st.on ? 'checked' : ''}>
              ${E(svc.n)} <small style="color:var(--mute)">(${svc.a ? '₹' + svc.a + ' ' + svc.u : 'set in Rate Card'})</small>
            </label>
            <input type="number" min="0" step="any" data-ex-q="${i}" value="${E(st.qty)}" style="width:70px">
          </div>`;
        }).join('')}
      </div>

      <div class="f-section">Private Margin Analysis (Not Printed)</div>
      <label class="w">Partner Vehicle Owner Cost (₹)<input data-calc="cost" type="number" min="0" step="any" value="${E(c.cost)}"></label>
      <div class="w card" id="calcMarginBox" style="padding:10px 12px;background:var(--panel-alt)">
        ${k.cost
          ? `Customer Subtotal: <b>₹ ${money(k.sub)}</b> · Owner Rate: <b>₹ ${money(k.cost)}</b><br>
             Gross Margin: <b class="${margin < 0 ? 'late' : 'ok-txt'}">₹ ${money(margin)} (${marginPct}%)</b>
             ${margin < 0 ? '<div class="late">Negative margin. Do not accept this trip.</div>' : ''}`
          : '<small style="color:var(--mute)">Enter vehicle owner cost to preview gross margin.</small>'}
      </div>

      <div class="w bar" style="margin:4px 0 0">
        <button type="button" class="btn pri sm" id="calcToInv">Use in Invoice</button>
        <button type="button" class="btn sm" id="calcToRate">Add to Rate Sheet</button>
      </div>
    </div>
  `;
}

function wireCalcControls(rc) {
  $('#bControls').querySelectorAll('[data-calc]').forEach(el => {
    const fn = () => {
      const k = el.dataset.calc;
      D.calc[k] = el.value;
      if (k === 'vt') {
        const r = rc.vt[el.value] || DH_DEFAULT_RATES[el.value];
        if (r) {
          D.calc.rate = r.r || '';
          D.calc.min = r.m || (r.r ? String(Math.round(Number(r.r) * 50)) : '');
          const rEl = $('#bControls [data-calc="rate"]');
          const mEl = $('#bControls [data-calc="min"]');
          if (rEl) rEl.value = D.calc.rate;
          if (mEl) mEl.value = D.calc.min;
        }
      }
      if (k === 'rate') {
        const rVal = Number(el.value || 0);
        if (rVal > 0) {
          D.calc.min = String(Math.round(rVal * 50));
          const mEl = $('#bControls [data-calc="min"]');
          if (mEl) mEl.value = D.calc.min;
        }
      }
      const vals = calcValues(rc);
      const margin = vals.sub - vals.cost;
      const pct = vals.sub ? ((100 * margin) / vals.sub).toFixed(1) : '0.0';
      $('#calcMarginBox').innerHTML = vals.cost
        ? `Customer Subtotal: <b>₹ ${money(vals.sub)}</b> · Owner Rate: <b>₹ ${money(vals.cost)}</b><br>
           Gross Margin: <b class="${margin < 0 ? 'late' : 'ok-txt'}">₹ ${money(margin)} (${pct}%)</b>
           ${margin < 0 ? '<div class="late">Negative margin. Do not accept this trip.</div>' : ''}`
        : '<small style="color:var(--mute)">Enter vehicle owner cost to preview gross margin.</small>';
      renderPreview(rc);
    };
    el.addEventListener('input', fn);
    el.addEventListener('change', fn);
  });

  $('#bControls').querySelectorAll('[data-ex-ck]').forEach(ck => {
    ck.onchange = () => {
      const idx = Number(ck.dataset.exCk);
      D.calc.extras[idx] = { ...(D.calc.extras[idx] || { qty: 1 }), on: ck.checked };
      renderPreview(rc);
    };
  });
  $('#bControls').querySelectorAll('[data-ex-q]').forEach(inp => {
    inp.oninput = () => {
      const idx = Number(inp.dataset.exQ);
      D.calc.extras[idx] = { ...(D.calc.extras[idx] || { on: false }), qty: inp.value };
      renderPreview(rc);
    };
  });

  $('#calcToInv').onclick = () => {
    const c = calcValues(rc);
    const rt = D.calc.from || D.calc.to ? `${D.calc.from} to ${D.calc.to}` : '';
    let desc = 'Freight' + (rt ? ' – ' + rt : '');
    if (c.km > 0 && c.km < c.minKm && c.r > 0) desc += ` (${c.km} km actual, ${c.minKm} km min trip applied @ ₹${money(c.r)}/km)`;
    else if (c.km) desc += ` (${c.km} km @ ₹${money(c.r)}/km)`;

    const items = [{ d: desc, q: 1, r: c.fr }];
    if (c.toll) items.push({ d: 'Tolls', q: 1, r: c.toll });
    if (c.ld) items.push({ d: 'Loading and unloading', q: 1, r: c.ld });
    if (c.wt) items.push({ d: `Waiting charges (${D.calc.wh} h)`, q: 1, r: c.wt });
    if (c.oth) items.push({ d: 'Other charges', q: 1, r: c.oth });
    c.extraLines.forEach(s => items.push({ d: `${s.n} (${s.u})`, q: s.q, r: s.a }));

    D.inv.route = rt;
    D.inv.distance_km = c.km || '';
    D.inv.gst_percent = String(c.gp);
    D.inv.vehicle_type = D.calc.vt;
    D.inv.items = items;
    activeTab = 'inv';
    renderBilling();
  };

  $('#calcToRate').onclick = () => {
    const c = calcValues(rc);
    const vt = D.calc.vt;
    const svc = /container/i.test(vt) ? 'Container transport' : /tipper/i.test(vt) ? 'Tipper transport' : 'Dedicated vehicle';
    if (D.rate.rows.length === 1 && !D.rate.rows[0].f && !D.rate.rows[0].t && !D.rate.rows[0].r) {
      D.rate.rows = [];
    }
    D.rate.rows.push({
      s: svc,
      u: 'Per trip',
      f: D.calc.from,
      t: D.calc.to,
      v: vt,
      k: c.km || '',
      r: c.fr ? c.fr.toFixed(2) : '',
    });
    activeTab = 'rate';
    renderBilling();
  };
}

function renderCardControls(rc) {
  return `
    <h2>DH Fleet Rate Card (50 km Minimum)</h2>
    <p class="sub" style="margin-bottom:10px">Standard Daily Haulage fleet rates. Editing ₹/km automatically updates the 50 km minimum trip rate.</p>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${Object.entries(DH_FLEET_GROUPS).map(([grp, items]) => `
        <div style="font-size:12px;font-weight:700;color:var(--mute);margin-top:6px">${E(grp)}</div>
        ${items.map(vt => {
          const r = rc.vt[vt] || {};
          return `<div style="display:grid;grid-template-columns:1fr 82px 92px;gap:6px;align-items:center">
            <span style="font-size:13px">${E(vt)}</span>
            <input data-rc-vt="${E(vt)}" data-rc-f="r" type="number" min="0" step="any" placeholder="₹/km" value="${E(r.r || '')}" ${isA() ? '' : 'readonly'}>
            <input data-rc-vt="${E(vt)}" data-rc-f="m" type="number" min="0" step="any" placeholder="Min ₹" value="${E(r.m || '')}" ${isA() ? '' : 'readonly'}>
          </div>`;
        }).join('')}
      `).join('')}

      <div style="font-size:12px;font-weight:700;color:var(--mute);margin-top:10px">Auxiliary Services</div>
      ${rc.ch.map((c, i) => `
        <div style="display:grid;grid-template-columns:1fr 100px 78px;gap:6px;align-items:center">
          <input data-rc-ch="${i}" data-rc-ck="n" value="${E(c.n)}" ${isA() ? '' : 'readonly'}>
          <select data-rc-ch="${i}" data-rc-ck="u" ${isA() ? '' : 'disabled'}>${opt(['per trip', 'per hour', 'per tonne', 'per drop', 'per day', 'per month', 'fixed'], c.u)}</select>
          <input data-rc-ch="${i}" data-rc-ck="a" type="number" min="0" step="any" placeholder="₹" value="${E(c.a || '')}" ${isA() ? '' : 'readonly'}>
        </div>
      `).join('')}
      ${isA() ? '<div class="bar" style="margin:8px 0 0"><button type="button" class="btn pri sm" id="saveRcBtn">Save Rate Card to Database</button></div>' : ''}
    </div>
  `;
}

function wireCardControls(rc) {
  $('#bControls').querySelectorAll('[data-rc-vt]').forEach(el => {
    el.oninput = () => {
      const vt = el.dataset.rcVt;
      const f = el.dataset.rcF;
      rc.vt[vt] = rc.vt[vt] || {};
      rc.vt[vt][f] = el.value;
      if (f === 'r') {
        const autoM = Number(el.value) ? String(Math.round(Number(el.value) * 50)) : '';
        rc.vt[vt].m = autoM;
        const mEl = $(`[data-rc-vt="${vt}"][data-rc-f="m"]`);
        if (mEl) mEl.value = autoM;
      }
      S.settings.rate_card = rc;
      renderPreview(rc);
    };
  });

  $('#bControls').querySelectorAll('[data-rc-ch]').forEach(el => {
    const fn = () => {
      const idx = Number(el.dataset.rcCh);
      rc.ch[idx][el.dataset.rcCk] = el.value;
      S.settings.rate_card = rc;
      renderPreview(rc);
    };
    el.oninput = fn;
    el.onchange = fn;
  });

  if ($('#saveRcBtn')) {
    $('#saveRcBtn').onclick = async () => {
      try {
        S.settings = await api('PUT', '/billing/settings', { rate_card: rc });
        toast('Rate Card saved');
      } catch (ex) {
        toast(ex.message, 'bad');
      }
    };
  }
}

function renderRentalControls(rc) {
  return `
    <h2>Vehicle Partner Rental Rate Card</h2>
    <p class="sub" style="margin-bottom:10px">Monthly partner vehicle rental rates (WITHOUT DRIVER) per km running.</p>
    <div class="f">
      <label class="w">Average Monthly Running (KM)<input id="renAvgKm" type="number" min="100" step="100" value="${E(D.rental.avgKm)}"></label>
      <div class="w" style="display:flex;flex-direction:column;gap:6px">
        ${Object.values(DH_FLEET_GROUPS).flat().map(vt => {
          const r = rc.vt[vt] || {};
          return `<div style="display:grid;grid-template-columns:1fr 110px;gap:8px;align-items:center">
            <span style="font-size:13px">${E(vt)}</span>
            <input data-ren-vt="${E(vt)}" type="number" min="0" step="any" placeholder="₹/km/mo" value="${E(r.rentKm || '')}" ${isA() ? '' : 'readonly'}>
          </div>`;
        }).join('')}
      </div>
      ${isA() ? '<div class="w bar" style="margin:6px 0 0"><button type="button" class="btn pri sm" id="saveRenBtn">Save Rental Rates</button></div>' : ''}
    </div>
  `;
}

function wireRentalControls() {
  const rc = getRateCard();
  $('#renAvgKm').oninput = e => {
    D.rental.avgKm = e.target.value;
    renderPreview(rc);
  };
  $('#bControls').querySelectorAll('[data-ren-vt]').forEach(el => {
    el.oninput = () => {
      const vt = el.dataset.renVt;
      rc.vt[vt] = rc.vt[vt] || {};
      rc.vt[vt].rentKm = el.value;
      S.settings.rate_card = rc;
      renderPreview(rc);
    };
  });
  if ($('#saveRenBtn')) {
    $('#saveRenBtn').onclick = async () => {
      try {
        S.settings = await api('PUT', '/billing/settings', { rate_card: rc });
        toast('Partner rental rates saved');
      } catch (ex) {
        toast(ex.message, 'bad');
      }
    };
  }
}

function wireBizForm() {
  if (!$('#bizForm')) return;
  $('#bizForm').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      S.settings = await api('PUT', '/billing/settings', { business_profile: data });
      toast('Business profile saved');
      renderBilling();
    } catch (ex) {
      toast(ex.message, 'bad');
    }
  };
}

function renderPreview(rc) {
  const area = $('#print-area');
  if (!area) return;
  if (activeTab === 'inv') area.innerHTML = previewInvoice();
  else if (activeTab === 'rate') area.innerHTML = previewRateSheet();
  else if (activeTab === 'calc') area.innerHTML = previewCalc(rc);
  else if (activeTab === 'card') area.innerHTML = previewCard(rc);
  else if (activeTab === 'rental') area.innerHTML = previewRental(rc);
}

function previewInvoice() {
  const x = D.inv;
  const biz = getBiz();
  const rows = x.items
    .map(it => ({ d: String(it.d || '').trim(), q: Number(it.q || 0), r: Number(it.r || 0) }))
    .filter(it => it.d || it.r);

  let sub = 0;
  let rowsHtml = '';
  rows.forEach((it, i) => {
    const amt = it.q * it.r;
    sub += amt;
    rowsHtml += `<tr><td>${i + 1}</td><td>${E(it.d)}</td><td class="r">${it.q}</td><td class="r">${money(it.r)}</td><td class="r">${money(amt)}</td></tr>`;
  });
  if (!rows.length) rowsHtml = '<tr><td colspan="5" style="color:#888;text-align:center;padding:16px">Add items on the left.</td></tr>';

  const gp = Number(x.gst_percent || 0);
  const g = (sub * gp) / 100;
  const tot = sub + g;
  const adv = Number(x.advance_paid || 0);
  const bal = tot - adv;

  let taxHtml = '';
  if (gp) {
    taxHtml =
      x.is_igst === '1'
        ? `<div><span>IGST @ ${gp}%</span><span>${money(g)}</span></div>`
        : `<div><span>CGST @ ${gp / 2}%</span><span>${money(g / 2)}</span></div><div><span>SGST @ ${gp / 2}%</span><span>${money(g / 2)}</span></div>`;
  }

  let vStr = '-';
  if (x.vehicle_name && x.vehicle_type && x.vehicle_name !== x.vehicle_type) vStr = `${E(x.vehicle_name)} (${E(x.vehicle_type)})`;
  else if (x.vehicle_name) vStr = E(x.vehicle_name);
  else if (x.vehicle_type) vStr = E(x.vehicle_type);

  const tripHtml = `
    Vehicle: ${vStr}<br>
    Vehicle no.: ${E(x.vehicle_no || '-')}<br>
    Route: ${E(x.route || '-')}
    ${x.distance_km ? `<br>Distance: ${E(x.distance_km)} km` : ''}
  `;

  return buildPaperShell(
    x.doc_type || 'Tax Invoice',
    `No: <b>${E(x.invoice_no)}</b><br>Date: ${formatDateIN(x.invoice_date)}${x.due_date ? `<br>Due date: ${formatDateIN(x.due_date)}` : ''}`,
    `
      <div class="dh-pg">
        <div>
          <b class="l">Bill To</b>
          <b>${E(x.customer_name || 'Customer name')}</b><br>
          ${nl(x.customer_addr)}
          ${x.customer_gst ? `<br>GSTIN: ${E(x.customer_gst)}` : ''}
        </div>
        <div><b class="l">Trip</b>${tripHtml}</div>
      </div>
      <table class="dh-t">
        <thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate (₹)</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="dh-tot">
        <div><span>Subtotal</span><span>${money(sub)}</span></div>
        ${taxHtml}
        ${adv ? `<div><span>Total</span><span>${money(tot)}</span></div><div><span>Advance received</span><span>− ${money(adv)}</span></div>` : ''}
        <div class="gt"><span>${adv ? 'Balance due' : 'Total'}</span><span>₹ ${money(bal)}</span></div>
      </div>
      <p class="dh-words">${E(inrWords(bal))}</p>
      ${biz.bank ? `<div class="dh-pn"><b>Payment details</b><br>${nl(biz.bank)}</div>` : ''}
      ${x.notes ? `<div class="dh-pn"><b>Notes</b><br>${nl(x.notes)}</div>` : ''}
      <div class="dh-sig"><span>For ${E(biz.name || 'Daily Haulage')}<br>Authorised signatory</span></div>
    `
  );
}

function previewRateSheet() {
  const x = D.rate;
  const biz = getBiz();
  let n = 0;
  let rowsHtml = '';
  x.rows.forEach(r => {
    if (!r.r && !r.f && !r.t) return;
    n++;
    rowsHtml += `<tr><td>${n}</td><td>${E(r.s)}</td><td>${E(r.f)} to ${E(r.t)}${r.k ? `<br><small>${E(r.k)} km</small>` : ''}</td><td>${E(r.v)}</td><td>${E(r.u)}</td><td class="r">${r.r ? money(r.r) : '-'}</td></tr>`;
  });
  if (!n) rowsHtml = '<tr><td colspan="6" style="color:#888;text-align:center;padding:16px">Add routes on the left.</td></tr>';

  const tm = String(x.terms || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => `<li>${E(s)}</li>`)
    .join('');

  return buildPaperShell(
    'Rate Sheet',
    `No: <b>${E(x.r_no)}</b><br>Date: ${formatDateIN(x.r_date)}${x.r_valid ? `<br>Valid until: ${formatDateIN(x.r_valid)}` : ''}`,
    `
      <div class="dh-pg">
        <div><b class="l">Prepared for</b><b>${E(x.rc_name || 'Customer name')}</b>${x.rc_attn ? `<br>Kind attention: ${E(x.rc_attn)}` : ''}</div>
        <div><b class="l">Quoted by</b>${E(biz.name || 'Daily Haulage')}<br>${E(biz.phone || '')}</div>
      </div>
      <table class="dh-t">
        <thead><tr><th>#</th><th>Service</th><th>Route</th><th>Vehicle or load</th><th>Basis</th><th class="r">Rate (₹)</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${tm ? `<div class="dh-pn"><b>Terms</b><ol>${tm}</ol></div>` : ''}
      <div class="dh-sig"><span>For ${E(biz.name || 'Daily Haulage')}<br>Authorised signatory</span></div>
    `
  );
}

function previewCalc(rc) {
  const c = calcValues(rc);
  const rt = D.calc.from || D.calc.to ? `${E(D.calc.from || '-')} to ${E(D.calc.to || '-')}` : '-';
  let frLabel = 'Freight';
  if (c.km > 0 && c.km < c.minKm && c.r > 0) frLabel += ` (${c.minKm} km min trip applied – actual ${c.km} km @ ₹${money(c.r)}/km)`;
  else if (c.mn && c.fr === c.mn && c.km * c.r < c.mn) frLabel += ` (minimum freight ₹${money(c.mn)} applied)`;
  else if (c.km > 0 && c.r > 0) frLabel += ` – ${c.km} km × ₹${money(c.r)}/km`;
  else if (c.fr > 0) frLabel += ` (minimum ₹${money(c.fr)})`;

  const rows = [
    [frLabel, c.fr],
    ['Tolls', c.toll],
    ['Loading and unloading', c.ld],
    ['Waiting charges', c.wt],
    ['Other charges', c.oth],
    ...c.extraLines.map(s => [`${s.n} (${s.q} × ₹${money(s.a)} ${s.u})`, s.t]),
  ].filter((x, i) => i === 0 || x[1]);

  const rowsHtml = rows.map((r, i) => `<tr><td>${i + 1}</td><td>${E(r[0])}</td><td class="r">${money(r[1])}</td></tr>`).join('');
  const distNote = c.d
    ? `${c.d} km${c.m === 2 ? ` × 2 (round trip) = ${c.km} km` : ''}${c.km > 0 && c.km < c.minKm ? ' <small style="color:#c0392b;font-weight:700">(50 km min trip policy applied)</small>' : ''}`
    : '-';

  return buildPaperShell(
    'Rate Calculation',
    `Date: ${formatDateIN(today())}`,
    `
      <div class="dh-pg">
        <div><b class="l">Route</b>${rt}<br>Distance: ${distNote}</div>
        <div><b class="l">Vehicle</b>${E(D.calc.vt || '-')}</div>
      </div>
      <table class="dh-t">
        <thead><tr><th>#</th><th>Charge</th><th class="r">Amount (₹)</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="dh-tot">
        <div><span>Subtotal</span><span>${money(c.sub)}</span></div>
        ${c.gp ? `<div><span>GST @ ${c.gp}%</span><span>${money(c.g)}</span></div>` : ''}
        <div class="gt"><span>Total</span><span>₹ ${money(c.tot)}</span></div>
      </div>
      <p class="dh-words">${E(inrWords(c.tot))}</p>
      ${c.km && c.sub ? `<div class="dh-pn">Effective rate: ₹ ${money(c.sub / (c.km || 50))} per km, before GST. Common minimum billable trip for all vehicles is 50 km.</div>` : ''}
    `
  );
}

function previewCard(rc) {
  let a = '';
  let b = '';
  Object.values(DH_FLEET_GROUPS).flat().forEach(t => {
    const r = rc.vt[t] || {};
    if (Number(r.r) || Number(r.m)) {
      a += `<tr><td>${E(t)}</td><td class="r">${Number(r.r) ? money(r.r) + ' / km' : '-'}</td><td class="r">${Number(r.m) ? money(r.m) : '-'}</td></tr>`;
    }
  });
  rc.ch.forEach(c => {
    if (c.n && Number(c.a)) b += `<tr><td>${E(c.n)}</td><td>${E(c.u)}</td><td class="r">${money(c.a)}</td></tr>`;
  });

  return buildPaperShell(
    'Rate Card',
    `Effective: ${formatDateIN(today())}`,
    `
      ${a ? `<table class="dh-t"><thead><tr><th>Vehicle type</th><th class="r">Freight rate (₹/km)</th><th class="r">Minimum per trip (50 km) (₹)</th></tr></thead><tbody>${a}</tbody></table>` : '<p class="dh-words">Enter freight rates on the left.</p>'}
      ${b ? `<table class="dh-t"><thead><tr><th>Other services</th><th>Basis</th><th class="r">Charge (₹)</th></tr></thead><tbody>${b}</tbody></table>` : ''}
      <div class="dh-pn"><b>Notes</b><ol><li>Rates exclude GST unless stated.</li><li>Common minimum billable trip distance for all vehicles is 50 km.</li><li>Each trip is confirmed in writing before dispatch.</li><li>Vehicles are arranged through Daily Haulage’s verified partner vehicle network.</li></ol></div>
    `
  );
}

function previewRental(rc) {
  const avgKm = Number(D.rental.avgKm || 2500);
  let a = '';
  let grandTotal = 0;
  Object.values(DH_FLEET_GROUPS).flat().forEach(t => {
    const r = rc.vt[t] || {};
    const rentKm = Number(r.rentKm || 0);
    const monthlyRent = rentKm * avgKm;
    grandTotal += monthlyRent;
    a += `<tr><td>${E(t)}</td><td class="r">${rentKm ? money(rentKm) : '-'}</td><td class="r">${avgKm.toLocaleString('en-IN')}</td><td class="r" style="font-weight:700">${rentKm ? '₹ ' + money(monthlyRent) : '-'}</td></tr>`;
  });

  return buildPaperShell(
    'Vehicle Partner Rental Rate Card',
    `WITHOUT DRIVER • Effective: ${formatDateIN(today())}`,
    `
      <p style="text-align:center;font-weight:800;font-size:13.5px;color:#0B2D62;margin:10px 0;background:#F9B500;padding:8px;border-radius:4px">
        WITHOUT DRIVER • Average Monthly Running: ${avgKm.toLocaleString('en-IN')} KM
      </p>
      <table class="dh-t">
        <thead><tr><th>Vehicle Type</th><th class="r">Rental Rate (₹/km/month)</th><th class="r">Avg. Monthly KM</th><th class="r">Monthly Rent (₹)</th></tr></thead>
        <tbody>${a}</tbody>
      </table>
      <div class="dh-tot"><div class="gt"><span>Grand Total (All Vehicles)</span><span>₹ ${money(grandTotal)}</span></div></div>
      <div class="dh-pn"><b>Terms &amp; Conditions</b><ol>
        <li>All rental rates are <b>WITHOUT DRIVER</b>. Driver cost is borne by the vehicle partner.</li>
        <li>Average monthly running considered: <b>${avgKm.toLocaleString('en-IN')} KM</b> per vehicle.</li>
        <li>Rates are per km running per month for partner vehicles.</li>
        <li>Rental rates exclude GST unless stated.</li>
        <li>Common minimum billable trip distance for all vehicles is 50 km.</li>
        <li>Vehicles are arranged through Daily Haulage's verified partner vehicle network.</li>
      </ol></div>
    `
  );
}

function renderInvoiceHistory() {
  return `
    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Customer</th>
            <th>Route &amp; Vehicle</th>
            <th>Total &amp; GST</th>
            <th>Balance Due</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${S.invoices.length
            ? S.invoices.map(inv => `
              <tr>
                <td><b>${E(inv.invoice_no)}</b><small>${E(inv.doc_type)} · ${E(inv.invoice_date)}</small></td>
                <td><b>${E(inv.customer_name)}</b><small>${E(inv.customer_gst || '-')}</small></td>
                <td>${E(inv.route || '-')}<small>${E(inv.vehicle_no || inv.vehicle_type || '-')}</small></td>
                <td><b>${inr(inv.total_amount)}</b><small>GST ${inv.gst_percent || 0}%</small></td>
                <td class="${Number(inv.balance_due) > 0 ? 'late' : 'ok-txt'}"><b>${inr(inv.balance_due)}</b></td>
                <td><span class="tag ${statusClass(inv.balance_due <= 0 ? 'Settled' : 'Pending')}">${E(inv.status)}</span></td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    <button class="btn sm pri" data-inv-load="${inv.id}">Open / PDF</button>
                    ${isA() ? `<button class="btn sm del" data-inv-del="${inv.id}">Delete</button>` : ''}
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="7" class="empty">No saved invoices yet. Create one in the Invoice tab and click "Save Invoice to CRM".</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function wireHistoryHandlers() {
  $('#m').querySelectorAll('[data-inv-load]').forEach(btn => {
    btn.onclick = () => {
      const inv = S.invoices.find(x => x.id === Number(btn.dataset.invLoad));
      if (!inv) return;
      let items = [{ d: '', q: 1, r: '' }];
      try {
        const parsed = JSON.parse(inv.items_json || '[]');
        if (parsed.length) items = parsed;
      } catch {}
      D.inv = {
        id: inv.id,
        booking_id: inv.booking_id || '',
        customer_id: inv.customer_id || '',
        doc_type: inv.doc_type || 'Tax Invoice',
        invoice_no: inv.invoice_no,
        invoice_date: inv.invoice_date || today(),
        due_date: inv.due_date || addd(15),
        customer_name: inv.customer_name,
        customer_addr: inv.customer_addr || '',
        customer_gst: inv.customer_gst || '',
        vehicle_type: inv.vehicle_type || '',
        vehicle_name: inv.vehicle_name || '',
        vehicle_no: inv.vehicle_no || '',
        route: inv.route || '',
        distance_km: inv.distance_km || '',
        items,
        gst_percent: String(inv.gst_percent || 0),
        is_igst: String(inv.is_igst || 0),
        advance_paid: inv.advance_paid || '',
        notes: inv.notes || '',
      };
      activeTab = 'inv';
      renderBilling();
    };
  });

  $('#m').querySelectorAll('[data-inv-del]').forEach(btn => {
    btn.onclick = async () => {
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = 'Confirm?';
        return;
      }
      await api('DELETE', '/billing/invoices/' + btn.dataset.invDel);
      await refreshAll();
      toast('Invoice deleted');
      renderBilling();
    };
  });
}

