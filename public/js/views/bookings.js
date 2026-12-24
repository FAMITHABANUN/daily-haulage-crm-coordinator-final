import {
  $, E, S, api, BOOKING_STATUSES, POD_STATUSES, VEHICLE_TYPES, PAYMENT_MODES,
  today, inr, money, inrWords, formatDateIN, buildPaperShell, getBiz, nl,
  isA, userName, statusClass, waLink, fillTemplate, downloadCsv, refreshAll
} from '../api.js';
import { dlg, showPrintModal, openDrawer, closeDrawer, opt, fld, sel, userSel, toast } from '../ui.js';
import { openBillingFromBooking } from './billing.js';

let q = '';
let fStatus = '';

export function renderBookings() {
  const needle = q.trim().toLowerCase();
  const rows = S.bookings.filter(b => {
    if (fStatus && b.status !== fStatus) return false;
    if (!needle) return true;
    return [
      b.booking_no, b.company, b.pickup, b.delivery,
      b.vehicle_no, b.driver_name, b.lr_no, b.fleet_partner_name
    ].some(v => String(v || '').toLowerCase().includes(needle));
  });

  const active = rows.filter(b => b.status !== 'Cancelled');
  const totRev = active.reduce((a, b) => a + Number(b.customer_rate || 0) + Number(b.extra_charges || 0), 0);
  const totCost = active.reduce((a, b) => a + Number(b.fleet_cost || 0), 0);
  const totMargin = totRev - totCost;

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Bookings &amp; Dispatch</h1>
        <p class="sub">Track trip execution, vehicle &amp; LR details, fleet margins, POD status, and payment settlements.</p>
      </div>
    </div>

    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><b>${active.length}</b><span>Active / Completed Trips</span></div>
      <div class="kpi ok"><b>${inr(totRev)}</b><span>Total Customer Billing</span></div>
      <div class="kpi info"><b>${inr(totCost)}</b><span>Total Fleet Cost</span></div>
      <div class="kpi ${totMargin >= 0 ? 'ok' : 'bad'}"><b>${inr(totMargin)}</b><span>Gross Margin (${totRev ? Math.round((totMargin / totRev) * 100) : 0}%)</span></div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addBookBtn">+ New Booking</button>
      <input id="bq" placeholder="Search booking #, client, vehicle #, LR #, route..." value="${E(q)}" style="min-width:250px">
      <select id="bfs"><option value="">All statuses</option>${opt(BOOKING_STATUSES, fStatus)}</select>
      <span style="flex:1"></span>
      <button class="btn" id="expBookCsv">Export CSV</button>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Booking #</th>
            <th>Client &amp; Route</th>
            <th>Vehicle &amp; Fleet</th>
            <th>Billing &amp; Margin</th>
            <th>Payments (Rec / Pay)</th>
            <th>Status &amp; POD</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(b => {
              const totalBill = Number(b.customer_rate || 0) + Number(b.extra_charges || 0);
              const recDue = Math.max(0, totalBill - Number(b.customer_paid || 0));
              const payDue = Math.max(0, Number(b.fleet_cost || 0) - Number(b.fleet_paid || 0));
              const margin = totalBill - Number(b.fleet_cost || 0);
              return `
                <tr>
                  <td>
                    <a href="javascript:void(0)" data-b-open="${b.id}" style="color:inherit;font-weight:700;text-decoration:none">${E(b.booking_no)}</a>
                    <small>${E(b.pickup_date || '-')} · ${E(userName(b.owner_id))}</small>
                  </td>
                  <td>
                    <b>${E(b.company)}</b>
                    <small>${E(b.pickup)} → ${E(b.delivery)}</small>
                  </td>
                  <td>
                    ${E(b.vehicle_no || b.vehicle || 'Vehicle TBD')}
                    <small>${E(b.fleet_partner_name || 'No fleet assigned')}${b.lr_no ? ' · LR: ' + E(b.lr_no) : ''}</small>
                  </td>
                  <td>
                    <b>${inr(totalBill)}</b> <small>Cost: ${inr(b.fleet_cost)}</small>
                    <small class="${margin >= 0 ? 'ok-txt' : 'late'}">Margin: ${inr(margin)}</small>
                  </td>
                  <td>
                    <small>Cust Due: <b class="${recDue > 0 ? 'late' : 'ok-txt'}">${inr(recDue)}</b></small>
                    <small>Fleet Due: <b>${inr(payDue)}</b></small>
                  </td>
                  <td>
                    <span class="tag ${statusClass(b.status)}">${E(b.status)}</span>
                    <small>POD: ${E(b.pod_status || 'Pending')}</small>
                  </td>
                  <td>
                    <div class="bar" style="margin:0;gap:5px">
                      <button class="btn sm" data-b-open="${b.id}">Manage</button>
                      <button class="btn sm" data-b-edit="${b.id}">Edit</button>
                    </div>
                  </td>
                </tr>`;
            }).join('')
            : '<tr><td colspan="7" class="empty">No bookings yet. Click "+ New Booking" or convert an accepted Quotation.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addBookBtn').onclick = () => editBooking();
  $('#bq').oninput = e => {
    q = e.target.value;
    renderBookings();
    const inp = $('#bq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#bfs').onchange = e => { fStatus = e.target.value; renderBookings(); };
  $('#expBookCsv').onclick = () =>
    downloadCsv(
      `daily-haulage-bookings-${today()}.csv`,
      ['booking_no', 'company', 'pickup', 'delivery', 'vehicle', 'vehicle_no', 'driver_name', 'driver_phone', 'lr_no', 'eway_bill', 'pickup_date', 'customer_rate', 'extra_charges', 'fleet_cost', 'margin', 'customer_paid', 'fleet_paid', 'pod_status', 'status'],
      rows
    );

  $('#m').querySelectorAll('[data-b-open]').forEach(el => {
    el.onclick = () => openBookingDrawer(Number(el.dataset.bOpen));
  });
  $('#m').querySelectorAll('[data-b-edit]').forEach(el => {
    el.onclick = () => editBooking(Number(el.dataset.bEdit));
  });
}

export function editBooking(id = null, preset = {}) {
  const existing = id ? S.bookings.find(x => x.id === id) : null;
  const x = existing || {
    quote_id: '', lead_id: '', customer_id: '', fleet_partner_id: '',
    company: '', contact: '', mobile: '', pickup: '', delivery: '',
    vehicle: '', vehicle_no: '', driver_name: '', driver_phone: '',
    cargo: '', weight: '', lr_no: '', eway_bill: '',
    pickup_date: today(), delivery_date: '',
    customer_rate: 0, fleet_cost: 0, extra_charges: 0,
    pod_status: 'Pending', pod_ref: '', status: 'Confirmed',
    notes: '', owner_id: S.me.id,
    ...preset,
  };

  dlg(
    `<h2>${id ? 'Edit Booking ' + E(x.booking_no) : 'Create Booking / Dispatch'}</h2>
     <div class="f">
       <div class="f-section">Client &amp; Route</div>
       ${fld('company', 'Company Name *', x.company, 'text', '', 'required')}
       ${fld('contact', 'Contact Person', x.contact)}
       ${fld('mobile', 'Client Mobile', x.mobile, 'tel')}
       ${sel('status', 'Trip Status', BOOKING_STATUSES, x.status)}
       ${fld('pickup', 'Pickup Location *', x.pickup, 'text', '', 'required')}
       ${fld('delivery', 'Delivery Location *', x.delivery, 'text', '', 'required')}
       ${fld('pickup_date', 'Pickup Date', x.pickup_date, 'date')}
       ${fld('delivery_date', 'Delivery Date', x.delivery_date, 'date')}

       <div class="f-section">Vehicle, Fleet Partner &amp; Documents</div>
       <label>Fleet Partner
         <select name="fleet_partner_id">
           <option value="">-- Select Fleet Partner --</option>
           ${S.fleet.map(f => `<option value="${f.id}" ${f.id == x.fleet_partner_id ? 'selected' : ''}>${E(f.name)} (${E(f.phone || '')})</option>`).join('')}
         </select>
       </label>
       <label>Vehicle Type
         <input name="vehicle" list="bVehOpts" value="${E(x.vehicle)}">
         <datalist id="bVehOpts">${VEHICLE_TYPES.map(v => `<option value="${E(v)}">`).join('')}</datalist>
       </label>
       ${fld('vehicle_no', 'Vehicle Reg. No (e.g. MH12AB1234)', x.vehicle_no)}
       ${fld('driver_name', 'Driver Name', x.driver_name)}
       ${fld('driver_phone', 'Driver Mobile', x.driver_phone, 'tel')}
       ${fld('lr_no', 'LR / Bilty No', x.lr_no)}
       ${fld('eway_bill', 'E-Way Bill No', x.eway_bill)}
       ${fld('cargo', 'Cargo / Commodity', x.cargo)}
       ${fld('weight', 'Weight', x.weight)}

       <div class="f-section">Financials &amp; POD</div>
       ${fld('customer_rate', 'Customer Freight Rate (₹)', x.customer_rate, 'number', '', 'step="100"')}
       ${fld('extra_charges', 'Extra / Detention Charges (₹)', x.extra_charges, 'number', '', 'step="50"')}
       ${fld('fleet_cost', 'Fleet Partner Cost (₹)', x.fleet_cost, 'number', '', 'step="100"')}
       ${sel('pod_status', 'POD Status', POD_STATUSES, x.pod_status)}
       ${fld('pod_ref', 'POD Tracking / Courier Ref', x.pod_ref)}
       ${isA() ? userSel('owner_id', x.owner_id, 'Booking Owner') : ''}
       <label class="w">Notes<textarea name="notes" rows="2">${E(x.notes)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/bookings/' + id, v) : api('POST', '/bookings', v)),
    isA() && id ? () => api('DELETE', '/bookings/' + id) : null,
    { wide: true, successMessage: id ? 'Booking updated' : 'Booking created' }
  );
}

export async function openBookingDrawer(id) {
  const b = S.bookings.find(x => x.id === id);
  if (!b) return toast('Booking not found', 'bad');

  const totalBill = Number(b.customer_rate || 0) + Number(b.extra_charges || 0);
  const custDue = Math.max(0, totalBill - Number(b.customer_paid || 0));
  const fleetDue = Math.max(0, Number(b.fleet_cost || 0) - Number(b.fleet_paid || 0));
  const margin = totalBill - Number(b.fleet_cost || 0);

  const dispTpl = S.templates.find(t => t.category === 'Dispatch');
  const dispMsg = dispTpl
    ? fillTemplate(dispTpl.body, {
        contact: b.contact || 'Sir/Madam',
        booking_no: b.booking_no,
        pickup: b.pickup,
        delivery: b.delivery,
        vehicle_no: b.vehicle_no || 'Assigned shortly',
        vehicle: b.vehicle || 'Truck',
        driver_name: b.driver_name || '-',
        driver_phone: b.driver_phone || '-',
        lr_no: b.lr_no || '-',
        pickup_date: b.pickup_date || '-',
      })
    : `Booking ${b.booking_no}: Vehicle ${b.vehicle_no || 'TBD'}, Driver ${b.driver_name || ''} (${b.driver_phone || ''})`;

  const podTpl = S.templates.find(t => t.category === 'POD & Payment');
  const podMsg = podTpl
    ? fillTemplate(podTpl.body, {
        contact: b.contact || 'Sir/Madam',
        booking_no: b.booking_no,
        pickup: b.pickup,
        delivery: b.delivery,
        pod_ref: b.pod_ref || b.pod_status,
        balance_due: inr(custDue),
      })
    : `Booking ${b.booking_no} balance due: ${inr(custDue)}`;

  openDrawer(
    `${b.booking_no} · ${b.company}`,
    `${b.pickup} → ${b.delivery} · Status: ${b.status}`,
    `
      <div class="bar">
        <button class="btn sm pri" id="bkEditBtn">Edit Dispatch</button>
        <button class="btn sm" id="bkInvoiceBtn">Invoice PDF</button>
        <button class="btn sm" id="bkPrintBtn">LR / Confirmation PDF</button>
        ${b.mobile ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(b.mobile, dispMsg)}">WA Dispatch</a>` : ''}
        ${b.mobile && custDue > 0 ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(b.mobile, podMsg)}">WA Payment</a>` : ''}
      </div>

      <div class="kv-grid">
        <div><small>Vehicle / Driver</small><b>${E(b.vehicle_no || '-')} (${E(b.vehicle || '-')})</b><small>${E(b.driver_name || '-')} ${E(b.driver_phone || '')}</small></div>
        <div><small>Fleet Partner</small><b>${E(b.fleet_partner_name || 'Not assigned')}</b><small>${E(b.fleet_partner_phone || '')}</small></div>
        <div><small>LR / E-Way Bill</small><b>${E(b.lr_no || '-')}</b><small>EWB: ${E(b.eway_bill || '-')}</small></div>
        <div><small>POD Status</small><b>${E(b.pod_status || 'Pending')}</b><small>${E(b.pod_ref || '-')}</small></div>
        <div><small>Customer Billing</small><b>${inr(totalBill)}</b><small>Paid: ${inr(b.customer_paid)} · Due: ${inr(custDue)}</small></div>
        <div><small>Fleet Cost &amp; Margin</small><b>${inr(b.fleet_cost)}</b><small class="${margin >= 0 ? 'ok-txt' : 'late'}">Margin: ${inr(margin)} · Fleet Due: ${inr(fleetDue)}</small></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h3>Record Payment (Receivable or Fleet Payable)</h3>
        <form id="payForm" class="f" style="gap:8px">
          ${sel('direction', 'Direction', [{ value: 'Receivable', label: 'Receivable (From Customer)' }, { value: 'Payable', label: 'Payable (To Fleet Partner)' }], 'Receivable')}
          ${fld('amount', 'Amount (₹) *', '', 'number', '', 'required min="1" step="0.01"')}
          ${sel('mode', 'Payment Mode', PAYMENT_MODES, 'NEFT/RTGS')}
          ${fld('paid_on', 'Date', today(), 'date', '', 'required')}
          ${fld('reference', 'UTR / Ref No', '')}
          ${fld('notes', 'Notes', '')}
          <div class="w"><button class="btn pri sm" type="submit">Add Payment Entry</button></div>
        </form>
      </div>

      <h3>Payment Ledger</h3>
      <div id="payLedger"><div class="empty">Loading payments...</div></div>
    `,
    async body => {
      body.querySelector('#bkEditBtn').onclick = () => { closeDrawer(); editBooking(b.id); };
      body.querySelector('#bkInvoiceBtn').onclick = () => { closeDrawer(); openBillingFromBooking(b.id); };
      body.querySelector('#bkPrintBtn').onclick = () => printBooking(b.id);

      const loadPayments = async () => {
        try {
          const pays = await api('GET', `/bookings/${b.id}/payments`);
          const host = body.querySelector('#payLedger');
          host.innerHTML = pays.length
            ? `<table class="compact">
                <tr><th>Date</th><th>Type</th><th>Amount</th><th>Mode &amp; Ref</th><th></th></tr>
                ${pays.map(p => `
                  <tr>
                    <td>${E(p.paid_on)}</td>
                    <td><span class="tag ${p.direction === 'Receivable' ? 's-won' : 's-warn'}">${p.direction === 'Receivable' ? 'Received' : 'Paid Fleet'}</span></td>
                    <td><b>${inr(p.amount)}</b></td>
                    <td>${E(p.mode)}<small>${E(p.reference || p.notes || '-')}</small></td>
                    <td>${isA() ? `<button class="btn sm del" data-del-pay="${p.id}">×</button>` : ''}</td>
                  </tr>`).join('')}
              </table>`
            : '<div class="empty" style="padding:14px">No payment entries yet.</div>';

          host.querySelectorAll('[data-del-pay]').forEach(btn => {
            btn.onclick = async () => {
              await api('DELETE', `/bookings/${b.id}/payments/${btn.dataset.delPay}`);
              await refreshAll();
              toast('Payment removed');
              openBookingDrawer(b.id);
            };
          });
        } catch (ex) {
          body.querySelector('#payLedger').innerHTML = `<div class="err">${E(ex.message)}</div>`;
        }
      };

      body.querySelector('#payForm').onsubmit = async e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        try {
          await api('POST', `/bookings/${b.id}/payments`, data);
          await refreshAll();
          toast('Payment recorded');
          openBookingDrawer(b.id);
        } catch (ex) {
          toast(ex.message, 'bad');
        }
      };

      await loadPayments();
    }
  );
}

function printBooking(bookingId) {
  const b = S.bookings.find(x => x.id === bookingId);
  if (!b) return;
  const biz = getBiz();
  const totalBill = Number(b.customer_rate || 0) + Number(b.extra_charges || 0);
  const custDue = Math.max(0, totalBill - Number(b.customer_paid || 0));
  const cust = b.customer_id ? S.customers.find(c => c.id === b.customer_id) : null;

  const body = `
    <div class="dh-pg">
      <div>
        <b class="l">Consignor / Client</b>
        <b>${E(b.company)}</b>
        ${b.contact ? `<br>Attn: ${E(b.contact)}` : ''}
        ${b.mobile ? `<br>Phone: ${E(b.mobile)}` : ''}
        ${cust && cust.gstin ? `<br>GSTIN: ${E(cust.gstin)}` : ''}
      </div>
      <div>
        <b class="l">Dispatch &amp; Vehicle</b>
        Route: <b>${E(b.pickup)} to ${E(b.delivery)}</b><br>
        Vehicle: ${E(b.vehicle || '-')}<br>
        Vehicle No: <b>${E(b.vehicle_no || 'TBD')}</b><br>
        Driver: ${E(b.driver_name || '-')} ${b.driver_phone ? '(' + E(b.driver_phone) + ')' : ''}
      </div>
    </div>

    <table class="dh-t">
      <thead>
        <tr><th>#</th><th>Particulars</th><th class="r">Details / Amount (₹)</th></tr>
      </thead>
      <tbody>
        <tr><td>1</td><td>Cargo &amp; Weight</td><td class="r">${E(b.cargo || '-')} · ${E(b.weight || '-')}</td></tr>
        <tr><td>2</td><td>LR / Bilty No. &amp; E-Way Bill</td><td class="r">LR: ${E(b.lr_no || '-')} | EWB: ${E(b.eway_bill || '-')}</td></tr>
        <tr><td>3</td><td>POD Status</td><td class="r">${E(b.pod_status || 'Pending')}${b.pod_ref ? ' (' + E(b.pod_ref) + ')' : ''}</td></tr>
        <tr><td>4</td><td>Base Customer Freight</td><td class="r">${money(b.customer_rate)}</td></tr>
        ${Number(b.extra_charges) ? `<tr><td>5</td><td>Extra / Detention Charges</td><td class="r">${money(b.extra_charges)}</td></tr>` : ''}
      </tbody>
    </table>

    <div class="dh-tot">
      <div><span>Total Freight</span><span>${money(totalBill)}</span></div>
      ${Number(b.customer_paid) ? `<div><span>Advance / Paid</span><span>− ${money(b.customer_paid)}</span></div>` : ''}
      <div class="gt"><span>${Number(b.customer_paid) ? 'Balance Due' : 'Total'}</span><span>₹ ${money(custDue)}</span></div>
    </div>
    <p class="dh-words">${E(inrWords(custDue))}</p>

    ${biz.bank ? `<div class="dh-pn"><b>Payment / Bank Details</b><br>${nl(biz.bank)}</div>` : ''}
    ${b.notes ? `<div class="dh-pn"><b>Dispatch Notes</b><br>${nl(b.notes)}</div>` : ''}

    <div class="dh-sig">
      <span>For ${E(biz.name || 'Daily Haulage')}<br>Authorised signatory (${E(userName(b.owner_id))})</span>
    </div>
  `;

  showPrintModal(
    `Booking Confirmation ${b.booking_no}`,
    buildPaperShell(
      'Booking Confirmation / LR',
      `No: <b>${E(b.booking_no)}</b><br>Pickup: ${formatDateIN(b.pickup_date)}<br>Status: <b>${E(b.status)}</b>`,
      body
    ),
    `Daily-Haulage-Booking-${b.booking_no}.pdf`
  );
}

