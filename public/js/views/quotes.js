import {
  $, E, S, api, QUOTE_STATUSES, VEHICLE_TYPES, PAYMENT_TERMS, DH_DEFAULT_RATES, DH_DEFAULT_TERMS,
  today, addd, inr, money, inrWords, formatDateIN, buildPaperShell, getBiz, nl,
  isA, userName, statusClass, waLink, fillTemplate, downloadCsv, refreshAll
} from '../api.js';
import { dlg, showPrintModal, opt, fld, sel, userSel, toast } from '../ui.js';

let q = '';
let fStatus = '';

export function renderQuotes() {
  const needle = q.trim().toLowerCase();
  const rows = S.quotes.filter(x => {
    if (fStatus && x.status !== fStatus) return false;
    if (!needle) return true;
    return [x.quote_no, x.company, x.contact, x.pickup, x.delivery, x.vehicle].some(v =>
      String(v || '').toLowerCase().includes(needle)
    );
  });

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Freight Quotations</h1>
        <p class="sub">Generate itemized freight quotes, share via WhatsApp, print PDF, and convert to bookings.</p>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addQuoteBtn">+ Create Quotation</button>
      <input id="qq" placeholder="Search quote #, company, route..." value="${E(q)}" style="min-width:230px">
      <select id="qfs"><option value="">All statuses</option>${opt(QUOTE_STATUSES, fStatus)}</select>
      <span style="flex:1"></span>
      <button class="btn" id="expQuoteCsv">Export CSV</button>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Quote #</th>
            <th>Client</th>
            <th>Route &amp; Vehicle</th>
            <th>Freight Breakup</th>
            <th>Status &amp; Validity</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(x => `
              <tr>
                <td><b>${E(x.quote_no)}</b><small>${E(userName(x.owner_id))}</small></td>
                <td><b>${E(x.company)}</b><small>${E(x.contact || '-')}${x.mobile ? ' · ' + E(x.mobile) : ''}</small></td>
                <td>${E(x.pickup)} → ${E(x.delivery)}<small>${E(x.vehicle || '-')} · ${E(x.cargo || '-')} ${x.distance_km ? '· ' + x.distance_km + ' km' : ''}</small></td>
                <td><b>${inr(x.total_amount)}</b><small>Base ${inr(x.base_freight)} · GST ${x.gst_percent || 0}%</small></td>
                <td>
                  <span class="tag ${statusClass(x.status)}">${E(x.status)}</span>
                  <small class="${x.valid_until && x.valid_until < today() && ['Draft', 'Sent'].includes(x.status) ? 'late' : ''}">Valid: ${E(x.valid_until || '-')}</small>
                </td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    <button class="btn sm" data-q-print="${x.id}">PDF / Print</button>
                    ${x.mobile ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${quoteWaHref(x)}">WA</a>` : ''}
                    ${x.status !== 'Accepted' ? `<button class="btn sm ok" data-q-book="${x.id}">Book</button>` : ''}
                    <button class="btn sm" data-q-edit="${x.id}">Edit</button>
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="6" class="empty">No quotations yet. Click "+ Create Quotation" or create one directly from a Lead.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addQuoteBtn').onclick = () => editQuote();
  $('#qq').oninput = e => {
    q = e.target.value;
    renderQuotes();
    const inp = $('#qq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#qfs').onchange = e => { fStatus = e.target.value; renderQuotes(); };
  $('#expQuoteCsv').onclick = () =>
    downloadCsv(
      `daily-haulage-quotes-${today()}.csv`,
      ['quote_no', 'company', 'contact', 'mobile', 'pickup', 'delivery', 'vehicle', 'base_freight', 'gst_percent', 'total_amount', 'valid_until', 'status'],
      rows
    );

  $('#m').querySelectorAll('[data-q-edit]').forEach(el => {
    el.onclick = () => editQuote(Number(el.dataset.qEdit));
  });
  $('#m').querySelectorAll('[data-q-print]').forEach(el => {
    el.onclick = () => printQuotation(Number(el.dataset.qPrint));
  });
  $('#m').querySelectorAll('[data-q-book]').forEach(el => {
    el.onclick = () => convertQuoteToBooking(Number(el.dataset.qBook));
  });
}

function quoteWaHref(x) {
  const tpl = S.templates.find(t => t.category === 'Quotation');
  const msg = tpl
    ? fillTemplate(tpl.body, {
        contact: x.contact || 'Sir/Madam',
        company: x.company,
        quote_no: x.quote_no,
        pickup: x.pickup,
        delivery: x.delivery,
        vehicle: x.vehicle || 'Truck',
        cargo: x.cargo || 'Goods',
        total_amount: inr(x.total_amount),
        payment_terms: x.payment_terms || 'Advance',
        valid_until: x.valid_until || '-',
        sender: S.me.name,
      })
    : `Quotation ${x.quote_no}: ${x.pickup} to ${x.delivery} - ${inr(x.total_amount)}`;
  return waLink(x.mobile, msg);
}

export function editQuote(id = null, preset = {}) {
  const existing = id ? S.quotes.find(x => x.id === id) : null;
  const x = existing || {
    lead_id: '', customer_id: '', company: '', contact: '', mobile: '',
    pickup: '', delivery: '', distance_km: 0, vehicle: '', cargo: '', weight: '',
    base_freight: 0, loading_charges: 0, unloading_charges: 0, other_charges: 0,
    discount: 0, gst_percent: 0, valid_until: addd(7), payment_terms: '50% Advance, 50% on POD',
    transit_days: '2-3 Days', terms: DH_DEFAULT_TERMS,
    status: 'Draft', owner_id: S.me.id,
    ...preset,
  };

  dlg(
    `<h2>${id ? 'Edit Quotation ' + E(x.quote_no) : 'Create Freight Quotation'}</h2>
     <div class="f">
       <label>Link to Lead (Optional)
         <select name="lead_id">
           <option value="">-- None --</option>
           ${S.leads.map(l => `<option value="${l.id}" ${l.id == x.lead_id ? 'selected' : ''}>${E(l.company)} (${E(l.pickup || '?')}→${E(l.delivery || '?')})</option>`).join('')}
         </select>
       </label>
       <label>Link to Customer (Optional)
         <select name="customer_id">
           <option value="">-- None --</option>
           ${S.customers.map(c => `<option value="${c.id}" ${c.id == x.customer_id ? 'selected' : ''}>${E(c.company)}</option>`).join('')}
         </select>
       </label>
       ${fld('company', 'Company Name *', x.company, 'text', '', 'required')}
       ${fld('contact', 'Contact Person', x.contact)}
       ${fld('mobile', 'Mobile', x.mobile, 'tel')}
       ${sel('status', 'Quote Status', QUOTE_STATUSES, x.status)}
       ${fld('pickup', 'Pickup Location *', x.pickup, 'text', '', 'required')}
       ${fld('delivery', 'Delivery Location *', x.delivery, 'text', '', 'required')}
       <label>Vehicle Type
         <input name="vehicle" list="qVehOpts" value="${E(x.vehicle)}">
         <datalist id="qVehOpts">${VEHICLE_TYPES.map(v => `<option value="${E(v)}">`).join('')}</datalist>
       </label>
       ${fld('distance_km', 'Approx. Distance (km)', x.distance_km, 'number')}
       ${fld('cargo', 'Cargo / Commodity', x.cargo)}
       ${fld('weight', 'Weight', x.weight)}

       <div class="f-section">Rate &amp; Tax Calculation</div>
       ${fld('base_freight', 'Base Freight (₹)', x.base_freight, 'number', '', 'step="100"')}
       ${fld('loading_charges', 'Loading / Labour (₹)', x.loading_charges, 'number', '', 'step="50"')}
       ${fld('unloading_charges', 'Unloading Charges (₹)', x.unloading_charges, 'number', '', 'step="50"')}
       ${fld('other_charges', 'Other / Toll / Green Tax (₹)', x.other_charges, 'number', '', 'step="50"')}
       ${fld('discount', 'Discount (₹)', x.discount, 'number', '', 'step="50"')}
       ${sel('gst_percent', 'GST %', [{ value: 0, label: '0% (RCM / Exempt)' }, { value: 5, label: '5% (GTA RCM/FCM)' }, { value: 12, label: '12% (GTA ITC)' }, { value: 18, label: '18%' }], String(x.gst_percent || 0))}
       <div class="w card" style="padding:10px 14px;display:flex;justify-content:space-between;align-items:center">
         <span>Calculated Total Quote Amount:</span>
         <b id="liveQuoteTotal" style="font-size:18px;color:var(--ok)">₹0</b>
       </div>

       ${sel('payment_terms', 'Payment Terms', PAYMENT_TERMS, x.payment_terms)}
       ${fld('valid_until', 'Valid Until', x.valid_until, 'date')}
       ${fld('transit_days', 'Est. Transit Time', x.transit_days)}
       ${isA() ? userSel('owner_id', x.owner_id, 'Quote Owner') : ''}
       <label class="w">Terms &amp; Conditions<textarea name="terms" rows="3">${E(x.terms)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/quotes/' + id, v) : api('POST', '/quotes', v)),
    isA() && id ? () => api('DELETE', '/quotes/' + id) : null,
    {
      wide: true,
      successMessage: id ? 'Quotation updated' : 'Quotation created',
      onMount: form => {
        const calc = () => {
          const get = n => Number(form.querySelector(`[name="${n}"]`).value || 0);
          const sub = Math.max(0, get('base_freight') + get('loading_charges') + get('unloading_charges') + get('other_charges') - get('discount'));
          const gst = get('gst_percent');
          const tot = sub + (sub * gst) / 100;
          form.querySelector('#liveQuoteTotal').textContent = inr(tot);
        };
        ['base_freight', 'loading_charges', 'unloading_charges', 'other_charges', 'discount', 'gst_percent'].forEach(n => {
          form.querySelector(`[name="${n}"]`).addEventListener('input', calc);
          form.querySelector(`[name="${n}"]`).addEventListener('change', calc);
        });
        calc();

        // Auto-fill from selected lead/customer if company is empty
        form.querySelector('[name="lead_id"]').onchange = e => {
          const lead = S.leads.find(l => l.id == e.target.value);
          if (!lead) return;
          for (const k of ['company', 'contact', 'mobile', 'pickup', 'delivery', 'vehicle', 'cargo', 'weight']) {
            const el = form.querySelector(`[name="${k}"]`);
            if (el && !el.value) el.value = lead[k] || '';
          }
        };
      },
    }
  );
}

function convertQuoteToBooking(quoteId) {
  const q = S.quotes.find(x => x.id === quoteId);
  if (!q) return;
  dlg(
    `<h2>Convert ${E(q.quote_no)} to Booking</h2>
     <p class="sub">${E(q.company)} · ${E(q.pickup)} → ${E(q.delivery)} · Customer Freight: <b>${inr(q.total_amount)}</b></p>
     <div class="f">
       <label class="w">Assign Fleet Partner (Optional)
         <select name="fleet_partner_id">
           <option value="">-- Assign later --</option>
           ${S.fleet.map(f => `<option value="${f.id}">${E(f.name)} (${E(f.city || '')} · ${E(f.vehicles || '')})</option>`).join('')}
         </select>
       </label>
       ${fld('fleet_cost', 'Agreed Fleet / Vendor Cost (₹)', 0, 'number', '', 'step="100"')}
       ${fld('pickup_date', 'Pickup Date', addd(1), 'date')}
     </div>`,
    async v => {
      const res = await api('POST', `/quotes/${quoteId}/convert-booking`, v);
      toast(`Booking ${res.booking_no} created!`);
    },
    null,
    { saveLabel: 'Create Booking' }
  );
}

export function printQuotation(quoteId) {
  const x = S.quotes.find(q => q.id === quoteId);
  if (!x) return;
  const biz = getBiz();
  const sub = Math.max(0, Number(x.base_freight) + Number(x.loading_charges) + Number(x.unloading_charges) + Number(x.other_charges) - Number(x.discount));
  const gstAmt = (sub * Number(x.gst_percent || 0)) / 100;
  const cust = x.customer_id ? S.customers.find(c => c.id === x.customer_id) : null;
  const termsList = String(x.terms || DH_DEFAULT_TERMS)
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => `<li>${E(s)}</li>`)
    .join('');

  const body = `
    <div class="dh-pg">
      <div>
        <b class="l">Prepared For</b>
        <b>${E(x.company)}</b>
        ${x.contact ? `<br>Attn: ${E(x.contact)}` : ''}
        ${x.mobile ? `<br>Phone: ${E(x.mobile)}` : ''}
        ${cust && cust.gstin ? `<br>GSTIN: ${E(cust.gstin)}` : ''}
      </div>
      <div>
        <b class="l">Movement Details</b>
        Route: <b>${E(x.pickup)} to ${E(x.delivery)}</b><br>
        Vehicle: ${E(x.vehicle || '-')}<br>
        Cargo: ${E(x.cargo || '-')} ${x.weight ? '(' + E(x.weight) + ')' : ''}<br>
        ${x.distance_km ? `Distance: ${x.distance_km} km · ` : ''}Est. Transit: ${E(x.transit_days || '-')}
      </div>
    </div>

    <table class="dh-t">
      <thead>
        <tr><th>#</th><th>Charge Description</th><th class="r">Amount (₹)</th></tr>
      </thead>
      <tbody>
        <tr><td>1</td><td>Base Freight (${E(x.pickup)} to ${E(x.delivery)}${x.distance_km && x.distance_km < 50 ? ' — 50 km minimum trip policy' : ''})</td><td class="r">${money(x.base_freight)}</td></tr>
        ${Number(x.loading_charges) ? `<tr><td>2</td><td>Loading / Labour Charges</td><td class="r">${money(x.loading_charges)}</td></tr>` : ''}
        ${Number(x.unloading_charges) ? `<tr><td>•</td><td>Unloading Charges</td><td class="r">${money(x.unloading_charges)}</td></tr>` : ''}
        ${Number(x.other_charges) ? `<tr><td>•</td><td>Other / Toll / Accessorial Charges</td><td class="r">${money(x.other_charges)}</td></tr>` : ''}
        ${Number(x.discount) ? `<tr><td>•</td><td>Discount</td><td class="r">− ${money(x.discount)}</td></tr>` : ''}
      </tbody>
    </table>

    <div class="dh-tot">
      <div><span>Subtotal</span><span>${money(sub)}</span></div>
      ${Number(x.gst_percent) ? `<div><span>GST @ ${x.gst_percent}%</span><span>${money(gstAmt)}</span></div>` : ''}
      <div class="gt"><span>Total Freight</span><span>₹ ${money(x.total_amount)}</span></div>
    </div>
    <p class="dh-words">${E(inrWords(x.total_amount))}</p>

    <div class="dh-pn"><b>Payment Terms:</b> ${E(x.payment_terms || 'Advance')}</div>
    ${biz.bank ? `<div class="dh-pn"><b>Payment / Bank Details</b><br>${nl(biz.bank)}</div>` : ''}
    ${termsList ? `<div class="dh-pn"><b>Terms &amp; Conditions</b><ol>${termsList}</ol></div>` : ''}

    <div class="dh-sig">
      <span>For ${E(biz.name || 'Daily Haulage')}<br>Authorised signatory (${E(userName(x.owner_id))})</span>
    </div>
  `;

  showPrintModal(
    `Freight Quotation ${x.quote_no}`,
    buildPaperShell(
      'Freight Quotation',
      `No: <b>${E(x.quote_no)}</b><br>Date: ${formatDateIN(x.created_at)}<br>Valid until: ${formatDateIN(x.valid_until)}`,
      body
    ),
    `Daily-Haulage-Quotation-${x.quote_no}.pdf`
  );
}

