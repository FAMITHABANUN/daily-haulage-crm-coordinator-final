import {
  $, E, api, VEHICLE_TYPES, BOOKING_STATUSES, statusClass,
  inr, money, inrWords, formatDateIN, nl, localDate
} from './api.js';
import { dlg, showPrintModal, openDrawer, closeDrawer, opt, fld, sel, toast, setRenderCallback, setRefreshCallback } from './ui.js';

const P = {
  me: null,
  role: '',
  today: '',
  profile: {},
  bookings: [],
  quotes: [],
  invoices: [],
  biz: {},
};

let view = 'trips';
let q = '';
let fStatus = '';

function paperShell(docTitle, metaHtml, bodyHtml) {
  const biz = P.biz || {};
  const contactLine = [biz.phone ? `Phone: ${E(biz.phone)}` : '', biz.email ? E(biz.email) : ''].filter(Boolean).join(' | ');
  const taxLine = [biz.gstin ? `GSTIN: ${E(biz.gstin)}` : '', biz.pan ? `PAN: ${E(biz.pan)}` : ''].filter(Boolean).join(' | ');
  return `
    <div class="dh-ph">
      <img src="/assets/images/logo.png" alt="${E(biz.name || 'Daily Haulage')}">
      <div class="dh-pt">
        <h1>${E(docTitle)}</h1>
        <p>${metaHtml}</p>
      </div>
    </div>
    <div class="dh-pf">
      <b>${E(biz.name || 'Daily Haulage')}</b><br>
      ${nl(biz.addr || 'Coimbatore, Tamil Nadu')}
      ${contactLine ? '<br>' + contactLine : ''}
      ${taxLine ? '<br>' + taxLine : ''}
    </div>
    ${bodyHtml}
  `;
}

function applyTheme(mode) {
  localStorage.setItem('dh_theme', mode);
  document.documentElement.dataset.theme =
    mode === 'dark' ? 'dark' : mode === 'light' ? 'light' : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const btn = $('#themeBtn');
  if (btn) btn.textContent = `Theme: ${mode[0].toUpperCase() + mode.slice(1)}`;
}

async function refreshPortal() {
  const d = await api('GET', '/portal/bootstrap');
  P.role = d.role;
  P.today = d.today;
  P.profile = d.profile || {};
  P.bookings = d.bookings || [];
  P.quotes = d.quotes || [];
  P.invoices = d.invoices || [];
  P.biz = d.business_profile || {};
}

function showLogin() {
  closeDrawer();
  $('#app').hidden = true;
  $('#login').hidden = false;
}

function renderNav() {
  const isClient = P.role === 'client';
  $('#portalKindLabel').textContent = isClient ? 'Client / Shipper Portal' : 'Fleet Partner Portal';
  $('#topbarTitle').textContent = isClient
    ? `${P.profile.company || 'Client Portal'}`
    : `${P.profile.name || 'Fleet Portal'} (${P.profile.kyc_status || 'Pending'} KYC)`;

  const primBtn = $('#portalPrimaryAction');
  primBtn.hidden = !isClient;
  primBtn.onclick = () => requestClientBooking();

  const items = isClient
    ? [
        ['trips', 'My Bookings & Trips', P.bookings.length || ''],
        ['quotes', 'My Quotations', P.quotes.length || ''],
        ['invoices', 'My Invoices', P.invoices.length || ''],
        ['profile', 'Company Profile'],
      ]
    : [
        ['trips', 'Assigned Trips', P.bookings.length || ''],
        ['profile', 'Fleet & Bank Profile'],
      ];

  $('#nav').innerHTML =
    `<div class="nav-section">${isClient ? 'Client Menu' : 'Fleet Menu'}</div>` +
    items
      .map(
        ([id, label, badge]) =>
          `<button class="nav-btn ${view === id ? 'on' : ''}" data-pv="${id}" type="button">
            <span>${label}</span>
            ${badge ? `<span class="nav-badge">${badge}</span>` : ''}
          </button>`
      )
      .join('');

  $('#nav').querySelectorAll('[data-pv]').forEach(btn => {
    btn.onclick = () => {
      view = btn.dataset.pv;
      renderAll();
    };
  });

  $('#who').innerHTML = `<b>${E(P.me.name)}</b><small>${E(P.role === 'client' ? 'Client Account' : 'Fleet Partner')}</small>`;
}

function renderAll() {
  renderNav();
  if (view === 'trips') renderTrips();
  else if (view === 'quotes') renderQuotes();
  else if (view === 'invoices') renderInvoices();
  else if (view === 'profile') renderProfile();
}

function renderTrips() {
  const isClient = P.role === 'client';
  const needle = q.trim().toLowerCase();
  const rows = P.bookings.filter(b => {
    if (fStatus && b.status !== fStatus) return false;
    if (!needle) return true;
    return [b.booking_no, b.pickup, b.delivery, b.vehicle, b.vehicle_no, b.driver_name, b.lr_no, b.company].some(v =>
      String(v || '').toLowerCase().includes(needle)
    );
  });

  const active = rows.filter(b => b.status !== 'Cancelled');
  const inTransit = active.filter(b => ['Confirmed', 'Vehicle Assigned', 'In Transit'].includes(b.status));
  const totalAmt = active.reduce((a, b) => a + (isClient ? Number(b.customer_rate || 0) + Number(b.extra_charges || 0) : Number(b.fleet_cost || 0)), 0);
  const totalPaid = active.reduce((a, b) => a + (isClient ? Number(b.customer_paid || 0) : Number(b.fleet_paid || 0)), 0);
  const totalBal = Math.max(0, totalAmt - totalPaid);

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>${isClient ? 'My Bookings & Shipments' : 'My Assigned Trips & Dispatch'}</h1>
        <p class="sub">${isClient ? 'Track live shipment status, LR details, PODs, and request new trips.' : 'Update vehicle/driver details, LR/E-Way Bill, trip status, and POD submissions.'}</p>
      </div>
      ${isClient ? '<button class="btn pri" id="newTripBtn">+ Request New Booking</button>' : ''}
    </div>

    <div class="kpis">
      <div class="kpi"><b>${active.length}</b><span>Total Trips</span></div>
      <div class="kpi info"><b>${inTransit.length}</b><span>Active / In Transit</span></div>
      <div class="kpi ok"><b>${inr(totalAmt)}</b><span>${isClient ? 'Total Freight Billing' : 'Total Trip Earnings'}</span></div>
      <div class="kpi ${totalBal > 0 ? 'bad' : 'ok'}"><b>${inr(totalBal)}</b><span>${isClient ? 'Balance Payable' : 'Settlement Receivable'}</span></div>
    </div>

    <div class="bar">
      <input id="pq" placeholder="Search booking #, route, vehicle #, LR #..." value="${E(q)}" style="min-width:240px">
      <select id="pfs"><option value="">All statuses</option>${opt(BOOKING_STATUSES, fStatus)}</select>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Booking #</th>
            <th>${isClient ? 'Route & Cargo' : 'Client & Route'}</th>
            <th>Vehicle &amp; Driver</th>
            <th>LR / E-Way / POD</th>
            <th>${isClient ? 'Freight & Paid' : 'Payout & Received'}</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(b => {
              const tot = isClient ? Number(b.customer_rate || 0) + Number(b.extra_charges || 0) : Number(b.fleet_cost || 0);
              const paid = isClient ? Number(b.customer_paid || 0) : Number(b.fleet_paid || 0);
              const bal = Math.max(0, tot - paid);
              return `
                <tr>
                  <td><b>${E(b.booking_no)}</b><small>${E(b.pickup_date || '-')}</small></td>
                  <td>
                    ${!isClient ? `<b>${E(b.company)}</b><br>` : ''}
                    ${E(b.pickup)} → ${E(b.delivery)}
                    <small>${E(b.cargo || '-')} ${b.weight ? '(' + E(b.weight) + ')' : ''}</small>
                  </td>
                  <td>
                    <b>${E(b.vehicle_no || b.vehicle || 'Vehicle TBD')}</b>
                    <small>${E(b.driver_name || '-')} ${b.driver_phone ? '· ' + E(b.driver_phone) : ''}</small>
                  </td>
                  <td>
                    LR: ${E(b.lr_no || '-')}<small>EWB: ${E(b.eway_bill || '-')} · POD: ${E(b.pod_status || 'Pending')}</small>
                  </td>
                  <td>
                    <b>${inr(tot)}</b>
                    <small>Paid: ${inr(paid)} · Bal: <span class="${bal > 0 ? 'late' : 'ok-txt'}">${inr(bal)}</span></small>
                  </td>
                  <td><span class="tag ${statusClass(b.status)}">${E(b.status)}</span></td>
                  <td>
                    <div class="bar" style="margin:0;gap:5px">
                      <button class="btn sm pri" data-pt-open="${b.id}">${isClient ? 'Details' : 'Update Trip'}</button>
                      <button class="btn sm" data-pt-pdf="${b.id}">PDF</button>
                    </div>
                  </td>
                </tr>`;
            }).join('')
            : '<tr><td colspan="7" class="empty">No bookings or trips found yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  if ($('#newTripBtn')) $('#newTripBtn').onclick = () => requestClientBooking();
  $('#pq').oninput = e => {
    q = e.target.value;
    renderTrips();
    const inp = $('#pq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#pfs').onchange = e => { fStatus = e.target.value; renderTrips(); };

  $('#m').querySelectorAll('[data-pt-open]').forEach(el => {
    el.onclick = () => openTripDrawer(Number(el.dataset.ptOpen));
  });
  $('#m').querySelectorAll('[data-pt-pdf]').forEach(el => {
    el.onclick = () => printTripPdf(Number(el.dataset.ptPdf));
  });
}

function requestClientBooking() {
  dlg(
    `<h2>Request New Trip / Booking</h2>
     <div class="f">
       ${fld('pickup', 'Pickup Location *', '', 'text', '', 'required placeholder="e.g. Coimbatore"')}
       ${fld('delivery', 'Delivery Location *', '', 'text', '', 'required placeholder="e.g. Chennai"')}
       <label>Preferred Vehicle Type
         <input name="vehicle" list="pVehList" placeholder="Select or type vehicle">
         <datalist id="pVehList">${VEHICLE_TYPES.map(v => `<option value="${E(v)}">`).join('')}</datalist>
       </label>
       ${fld('pickup_date', 'Pickup Date', localDate(1), 'date')}
       ${fld('cargo', 'Cargo / Commodity', '')}
       ${fld('weight', 'Approx. Weight (e.g. 15 MT)', '')}
       ${fld('contact', 'Pickup Contact Person', P.profile.contact || P.me.name)}
       ${fld('mobile', 'Pickup Mobile', P.profile.mobile || P.me.phone || '', 'tel')}
       <label class="w">Instructions / Notes<textarea name="notes" rows="2"></textarea></label>
     </div>`,
    async v => {
      const res = await api('POST', '/portal/bookings', v);
      toast(`Booking ${res.booking_no} submitted!`);
    },
    null,
    { saveLabel: 'Submit Booking Request' }
  );
}

async function openTripDrawer(id) {
  const b = P.bookings.find(x => x.id === id);
  if (!b) return;
  const isClient = P.role === 'client';
  const tot = isClient ? Number(b.customer_rate || 0) + Number(b.extra_charges || 0) : Number(b.fleet_cost || 0);
  const paid = isClient ? Number(b.customer_paid || 0) : Number(b.fleet_paid || 0);
  const bal = Math.max(0, tot - paid);

  openDrawer(
    `${b.booking_no} · ${b.pickup} → ${b.delivery}`,
    `Status: ${b.status} · Pickup: ${b.pickup_date || '-'}`,
    `
      <div class="bar">
        <button class="btn sm pri" id="ptPdfBtn">Download LR / Trip PDF</button>
        ${isClient && b.status === 'Confirmed' ? '<button class="btn sm del" id="ptCancelBtn">Cancel Booking</button>' : ''}
      </div>

      <div class="kv-grid">
        <div><small>Vehicle &amp; Reg No</small><b>${E(b.vehicle_no || 'TBD')}</b><small>${E(b.vehicle || '-')}</small></div>
        <div><small>Driver</small><b>${E(b.driver_name || '-')}</b><small>${E(b.driver_phone || '-')}</small></div>
        <div><small>LR / E-Way Bill</small><b>${E(b.lr_no || '-')}</b><small>EWB: ${E(b.eway_bill || '-')}</small></div>
        <div><small>POD Status</small><b>${E(b.pod_status || 'Pending')}</b><small>${E(b.pod_ref || '-')}</small></div>
        <div><small>${isClient ? 'Total Freight' : 'Agreed Fleet Rate'}</small><b>${inr(tot)}</b></div>
        <div><small>${isClient ? 'Paid / Balance' : 'Received / Receivable'}</small><b>${inr(paid)}</b><small class="${bal > 0 ? 'late' : 'ok-txt'}">Bal: ${inr(bal)}</small></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h3>${isClient ? 'Update Pickup Notes / Contact' : 'Update Dispatch, LR, Status & POD'}</h3>
        <form id="ptUpdateForm" class="f" style="gap:8px">
          ${isClient
            ? `
              ${fld('contact', 'Contact Person', b.contact)}
              ${fld('mobile', 'Mobile', b.mobile, 'tel')}
              ${fld('pickup_date', 'Pickup Date', b.pickup_date, 'date')}
              ${fld('weight', 'Weight', b.weight)}
              <label class="w">Notes<textarea name="notes" rows="2">${E(b.notes || '')}</textarea></label>
            `
            : `
              ${sel('status', 'Trip Status', ['Confirmed', 'Vehicle Assigned', 'In Transit', 'Delivered', 'POD Received'], b.status)}
              ${fld('vehicle_no', 'Vehicle Reg. No', b.vehicle_no)}
              ${fld('driver_name', 'Driver Name', b.driver_name)}
              ${fld('driver_phone', 'Driver Phone', b.driver_phone, 'tel')}
              ${fld('lr_no', 'LR / Bilty No', b.lr_no)}
              ${fld('eway_bill', 'E-Way Bill No', b.eway_bill)}
              ${sel('pod_status', 'POD Status', ['Pending', 'Soft Copy', 'Hard Copy'], b.pod_status || 'Pending')}
              ${fld('pod_ref', 'POD Tracking / Courier Ref', b.pod_ref)}
              ${fld('delivery_date', 'Delivery Date', b.delivery_date, 'date')}
              <label class="w">Trip Notes<textarea name="notes" rows="2">${E(b.notes || '')}</textarea></label>
            `}
          <div class="w"><button class="btn pri sm" type="submit">Save Update</button></div>
        </form>
      </div>

      <h3>${isClient ? 'Payment Receipts' : 'Settlements Received'}</h3>
      <div id="ptPayHost"><div class="empty">Loading payments...</div></div>
    `,
    async body => {
      body.querySelector('#ptPdfBtn').onclick = () => printTripPdf(b.id);
      if (body.querySelector('#ptCancelBtn')) {
        body.querySelector('#ptCancelBtn').onclick = async () => {
          await api('PUT', `/portal/bookings/${b.id}`, { cancel: true });
          await refreshPortal();
          toast('Booking cancelled');
          closeDrawer();
          renderAll();
        };
      }

      body.querySelector('#ptUpdateForm').onsubmit = async e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        try {
          await api('PUT', `/portal/bookings/${b.id}`, data);
          await refreshPortal();
          toast('Trip updated');
          openTripDrawer(b.id);
          renderAll();
        } catch (ex) {
          toast(ex.message, 'bad');
        }
      };

      try {
        const pays = await api('GET', `/portal/bookings/${b.id}/payments`);
        body.querySelector('#ptPayHost').innerHTML = pays.length
          ? `<table class="compact">
              <tr><th>Date</th><th>Amount</th><th>Mode &amp; Ref</th></tr>
              ${pays.map(p => `<tr><td>${E(p.paid_on)}</td><td><b>${inr(p.amount)}</b></td><td>${E(p.mode)}<small>${E(p.reference || p.notes || '-')}</small></td></tr>`).join('')}
            </table>`
          : '<div class="empty" style="padding:12px">No payment entries recorded yet.</div>';
      } catch (ex) {
        body.querySelector('#ptPayHost').innerHTML = `<div class="err">${E(ex.message)}</div>`;
      }
    }
  );
}

function printTripPdf(bookingId) {
  const b = P.bookings.find(x => x.id === bookingId);
  if (!b) return;
  const isClient = P.role === 'client';
  const tot = isClient ? Number(b.customer_rate || 0) + Number(b.extra_charges || 0) : Number(b.fleet_cost || 0);
  const paid = isClient ? Number(b.customer_paid || 0) : Number(b.fleet_paid || 0);
  const bal = Math.max(0, tot - paid);

  const body = `
    <div class="dh-pg">
      <div>
        <b class="l">${isClient ? 'Consignor / Client' : 'Fleet Partner'}</b>
        <b>${E(isClient ? b.company : P.profile.name)}</b><br>
        ${E(isClient ? (b.contact || '') : (P.profile.company || ''))}
      </div>
      <div>
        <b class="l">Dispatch &amp; Vehicle</b>
        Route: <b>${E(b.pickup)} to ${E(b.delivery)}</b><br>
        Vehicle: ${E(b.vehicle || '-')} · <b>${E(b.vehicle_no || 'TBD')}</b><br>
        Driver: ${E(b.driver_name || '-')} ${b.driver_phone ? '(' + E(b.driver_phone) + ')' : ''}
      </div>
    </div>
    <table class="dh-t">
      <thead><tr><th>#</th><th>Particulars</th><th class="r">Details / Amount (₹)</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>Cargo &amp; Weight</td><td class="r">${E(b.cargo || '-')} · ${E(b.weight || '-')}</td></tr>
        <tr><td>2</td><td>LR No. &amp; E-Way Bill</td><td class="r">LR: ${E(b.lr_no || '-')} | EWB: ${E(b.eway_bill || '-')}</td></tr>
        <tr><td>3</td><td>POD Status</td><td class="r">${E(b.pod_status || 'Pending')} ${b.pod_ref ? '(' + E(b.pod_ref) + ')' : ''}</td></tr>
        <tr><td>4</td><td>${isClient ? 'Total Freight' : 'Agreed Fleet Rate'}</td><td class="r">${money(tot)}</td></tr>
      </tbody>
    </table>
    <div class="dh-tot">
      <div><span>${isClient ? 'Total Freight' : 'Agreed Payout'}</span><span>${money(tot)}</span></div>
      ${paid ? `<div><span>${isClient ? 'Paid' : 'Received'}</span><span>− ${money(paid)}</span></div>` : ''}
      <div class="gt"><span>Balance</span><span>₹ ${money(bal)}</span></div>
    </div>
    <p class="dh-words">${E(inrWords(bal))}</p>
    <div class="dh-sig"><span>For ${E(P.biz.name || 'Daily Haulage')}<br>Authorised signatory</span></div>
  `;

  showPrintModal(
    `Trip Summary ${b.booking_no}`,
    paperShell('Booking Confirmation / LR', `No: <b>${E(b.booking_no)}</b><br>Pickup: ${formatDateIN(b.pickup_date)}<br>Status: <b>${E(b.status)}</b>`, body),
    `Daily-Haulage-Trip-${b.booking_no}.pdf`
  );
}

function renderQuotes() {
  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>My Freight Quotations</h1>
        <p class="sub">Review freight quotes, download PDF copies, and accept to confirm booking immediately.</p>
      </div>
    </div>
    <div class="wrap">
      <table>
        <thead><tr><th>Quote #</th><th>Route &amp; Vehicle</th><th>Total Freight</th><th>Valid Until</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          ${P.quotes.length
            ? P.quotes.map(x => `
              <tr>
                <td><b>${E(x.quote_no)}</b></td>
                <td>${E(x.pickup)} → ${E(x.delivery)}<small>${E(x.vehicle || '-')} · ${E(x.cargo || '-')}</small></td>
                <td><b>${inr(x.total_amount)}</b><small>GST ${x.gst_percent || 0}%</small></td>
                <td>${E(x.valid_until || '-')}</td>
                <td><span class="tag ${statusClass(x.status)}">${E(x.status)}</span></td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    <button class="btn sm" data-pq-pdf="${x.id}">PDF</button>
                    ${['Sent', 'Revised', 'Draft'].includes(x.status) ? `
                      <button class="btn sm ok" data-pq-acc="${x.id}">Accept &amp; Book</button>
                      <button class="btn sm del" data-pq-rej="${x.id}">Reject</button>
                    ` : ''}
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="6" class="empty">No quotations available yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#m').querySelectorAll('[data-pq-pdf]').forEach(btn => {
    btn.onclick = () => {
      const x = P.quotes.find(q => q.id === Number(btn.dataset.pqPdf));
      if (!x) return;
      const sub = Math.max(0, Number(x.base_freight) + Number(x.loading_charges) + Number(x.unloading_charges) + Number(x.other_charges) - Number(x.discount));
      const gstAmt = (sub * Number(x.gst_percent || 0)) / 100;
      const body = `
        <div class="dh-pg">
          <div><b class="l">Prepared For</b><b>${E(x.company)}</b></div>
          <div><b class="l">Route</b>${E(x.pickup)} to ${E(x.delivery)}<br>Vehicle: ${E(x.vehicle || '-')}</div>
        </div>
        <table class="dh-t">
          <thead><tr><th>#</th><th>Description</th><th class="r">Amount (₹)</th></tr></thead>
          <tbody>
            <tr><td>1</td><td>Base Freight</td><td class="r">${money(x.base_freight)}</td></tr>
            ${Number(x.loading_charges) ? `<tr><td>•</td><td>Loading</td><td class="r">${money(x.loading_charges)}</td></tr>` : ''}
            ${Number(x.unloading_charges) ? `<tr><td>•</td><td>Unloading</td><td class="r">${money(x.unloading_charges)}</td></tr>` : ''}
            ${Number(x.other_charges) ? `<tr><td>•</td><td>Other Charges</td><td class="r">${money(x.other_charges)}</td></tr>` : ''}
          </tbody>
        </table>
        <div class="dh-tot">
          <div><span>Subtotal</span><span>${money(sub)}</span></div>
          ${Number(x.gst_percent) ? `<div><span>GST @ ${x.gst_percent}%</span><span>${money(gstAmt)}</span></div>` : ''}
          <div class="gt"><span>Total Freight</span><span>₹ ${money(x.total_amount)}</span></div>
        </div>
        <p class="dh-words">${E(inrWords(x.total_amount))}</p>
        <div class="dh-sig"><span>For ${E(P.biz.name || 'Daily Haulage')}<br>Authorised signatory</span></div>
      `;
      showPrintModal(
        `Quotation ${x.quote_no}`,
        paperShell('Freight Quotation', `No: <b>${E(x.quote_no)}</b><br>Valid until: ${formatDateIN(x.valid_until)}`, body),
        `Daily-Haulage-Quotation-${x.quote_no}.pdf`
      );
    };
  });

  $('#m').querySelectorAll('[data-pq-acc]').forEach(btn => {
    btn.onclick = async () => {
      const res = await api('POST', `/portal/quotes/${btn.dataset.pqAcc}/respond`, { decision: 'Accepted' });
      await refreshPortal();
      toast(`Accepted! Booking ${res.booking_no} created.`);
      renderAll();
    };
  });

  $('#m').querySelectorAll('[data-pq-rej]').forEach(btn => {
    btn.onclick = async () => {
      await api('POST', `/portal/quotes/${btn.dataset.pqRej}/respond`, { decision: 'Rejected' });
      await refreshPortal();
      toast('Quotation marked rejected');
      renderAll();
    };
  });
}

function renderInvoices() {
  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>My Invoices</h1>
        <p class="sub">Download GST Tax Invoices and view payment balances.</p>
      </div>
    </div>
    <div class="wrap">
      <table>
        <thead><tr><th>Invoice #</th><th>Date &amp; Due</th><th>Route &amp; Vehicle</th><th>Total</th><th>Balance Due</th><th>Status</th><th>PDF</th></tr></thead>
        <tbody>
          ${P.invoices.length
            ? P.invoices.map(inv => `
              <tr>
                <td><b>${E(inv.invoice_no)}</b><small>${E(inv.doc_type)}</small></td>
                <td>${E(inv.invoice_date)}<small>Due: ${E(inv.due_date || '-')}</small></td>
                <td>${E(inv.route || '-')}<small>${E(inv.vehicle_no || inv.vehicle_type || '-')}</small></td>
                <td><b>${inr(inv.total_amount)}</b><small>GST ${inv.gst_percent || 0}%</small></td>
                <td class="${Number(inv.balance_due) > 0 ? 'late' : 'ok-txt'}"><b>${inr(inv.balance_due)}</b></td>
                <td><span class="tag ${statusClass(inv.balance_due <= 0 ? 'Settled' : 'Pending')}">${E(inv.status)}</span></td>
                <td><button class="btn sm pri" data-pinv-pdf="${inv.id}">Download PDF</button></td>
              </tr>`).join('')
            : '<tr><td colspan="7" class="empty">No invoices issued yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#m').querySelectorAll('[data-pinv-pdf]').forEach(btn => {
    btn.onclick = () => {
      const inv = P.invoices.find(x => x.id === Number(btn.dataset.pinvPdf));
      if (!inv) return;
      let items = [];
      try { items = JSON.parse(inv.items_json || '[]'); } catch {}
      const rowsHtml = items.map((it, i) => `<tr><td>${i + 1}</td><td>${E(it.d)}</td><td class="r">${it.q}</td><td class="r">${money(it.r)}</td><td class="r">${money(Number(it.q) * Number(it.r))}</td></tr>`).join('');
      const taxHtml = Number(inv.gst_percent)
        ? inv.is_igst
          ? `<div><span>IGST @ ${inv.gst_percent}%</span><span>${money(inv.gst_amount)}</span></div>`
          : `<div><span>CGST @ ${inv.gst_percent / 2}%</span><span>${money(inv.gst_amount / 2)}</span></div><div><span>SGST @ ${inv.gst_percent / 2}%</span><span>${money(inv.gst_amount / 2)}</span></div>`
        : '';

      const body = `
        <div class="dh-pg">
          <div><b class="l">Bill To</b><b>${E(inv.customer_name)}</b><br>${nl(inv.customer_addr)}${inv.customer_gst ? `<br>GSTIN: ${E(inv.customer_gst)}` : ''}</div>
          <div><b class="l">Trip</b>Vehicle: ${E(inv.vehicle_type || inv.vehicle_name || '-')}<br>Vehicle no.: ${E(inv.vehicle_no || '-')}<br>Route: ${E(inv.route || '-')}</div>
        </div>
        <table class="dh-t">
          <thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate (₹)</th><th class="r">Amount (₹)</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="dh-tot">
          <div><span>Subtotal</span><span>${money(inv.subtotal)}</span></div>
          ${taxHtml}
          ${Number(inv.advance_paid) ? `<div><span>Total</span><span>${money(inv.total_amount)}</span></div><div><span>Advance received</span><span>− ${money(inv.advance_paid)}</span></div>` : ''}
          <div class="gt"><span>${Number(inv.advance_paid) ? 'Balance due' : 'Total'}</span><span>₹ ${money(inv.balance_due)}</span></div>
        </div>
        <p class="dh-words">${E(inrWords(inv.balance_due))}</p>
        ${P.biz.bank ? `<div class="dh-pn"><b>Payment details</b><br>${nl(P.biz.bank)}</div>` : ''}
        <div class="dh-sig"><span>For ${E(P.biz.name || 'Daily Haulage')}<br>Authorised signatory</span></div>
      `;
      showPrintModal(
        `${inv.doc_type} ${inv.invoice_no}`,
        paperShell(inv.doc_type || 'Tax Invoice', `No: <b>${E(inv.invoice_no)}</b><br>Date: ${formatDateIN(inv.invoice_date)}`, body),
        `Daily-Haulage-Invoice-${inv.invoice_no}.pdf`
      );
    };
  });
}

function renderProfile() {
  const isClient = P.role === 'client';
  const pr = P.profile;

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>${isClient ? 'Company & Billing Profile' : 'Fleet Partner & Bank Profile'}</h1>
        <p class="sub">Keep your contact, vehicle, and billing details up to date.</p>
      </div>
    </div>
    <div class="card" style="max-width:740px">
      <form id="profForm" class="f">
        ${isClient
          ? `
            <label class="w">Company Name<input value="${E(pr.company)}" readonly></label>
            ${fld('contact', 'Contact Person', pr.contact)}
            ${fld('mobile', 'Mobile', pr.mobile, 'tel')}
            ${fld('email', 'Email', pr.email, 'email')}
            ${fld('industry', 'Industry', pr.industry)}
            ${fld('gstin', 'GSTIN', pr.gstin)}
            ${fld('pan', 'PAN', pr.pan)}
            ${fld('city', 'City', pr.city)}
            ${fld('state', 'State', pr.state)}
            <label class="w">Billing Address<textarea name="address" rows="2">${E(pr.address || '')}</textarea></label>
          `
          : `
            <label>Owner / Partner Name<input value="${E(pr.name)}" readonly></label>
            <label>KYC Status<input value="${E(pr.kyc_status)}" readonly></label>
            ${fld('phone', 'Primary Phone', pr.phone, 'tel')}
            ${fld('alt_phone', 'Alternate Phone', pr.alt_phone, 'tel')}
            ${fld('email', 'Email', pr.email, 'email')}
            ${sel('availability', 'Current Availability', ['Available', 'On Trip', 'Inactive'], pr.availability)}
            ${fld('city', 'Base City', pr.city)}
            ${fld('state', 'State', pr.state)}
            ${fld('fleet_size', 'Fleet Size (Trucks)', pr.fleet_size, 'number')}
            ${fld('vehicles', 'Vehicle Types', pr.vehicles, 'text', 'w')}
            ${fld('lanes', 'Operating Lanes', pr.lanes, 'text', 'w')}
            <label class="w">Bank / UPI Payment Details<textarea name="bank_details" rows="2">${E(pr.bank_details || '')}</textarea></label>
          `}
        <div class="w"><button class="btn pri" type="submit">Save Profile</button></div>
      </form>
    </div>
  `;

  $('#profForm').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    try {
      await api('PUT', '/portal/profile', data);
      await refreshPortal();
      toast('Profile updated');
      renderAll();
    } catch (ex) {
      toast(ex.message, 'bad');
    }
  };
}

async function boot() {
  try {
    P.me = await api('GET', '/me');
  } catch {
    return showLogin();
  }
  if (!['client', 'fleet'].includes(P.me.role)) {
    location.replace('/');
    return;
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  await refreshPortal();
  renderAll();
}

setRefreshCallback(refreshPortal);
setRenderCallback(renderAll);

$('#lf').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $('#lerr').textContent = '';
  try {
    const res = await api('POST', '/login', { username: fd.get('u'), password: fd.get('p') });
    if (res.role && !['client', 'fleet'].includes(res.role)) {
      location.replace('/');
      return;
    }
    e.target.reset();
    await boot();
  } catch (ex) {
    $('#lerr').textContent = ex.message;
  }
};

$('#out').onclick = async () => {
  await api('POST', '/logout');
  showLogin();
};

$('#cpw').onclick = () => {
  dlg(
    `<h2>Change Password</h2>
     <div class="f">
       <label class="w">Current Password<input name="current" type="password" required></label>
       <label class="w">New Password (8+ characters)<input name="new" type="password" minlength="8" required></label>
     </div>`,
    v => api('POST', '/password', v),
    null,
    { skipRefresh: true, successMessage: 'Password updated successfully' }
  );
};

$('#drawerClose').onclick = closeDrawer;
$('#drawerHost').onclick = e => {
  if (e.target === $('#drawerHost')) closeDrawer();
};

const savedTheme = localStorage.getItem('dh_theme') || 'auto';
applyTheme(savedTheme);
$('#themeBtn').onclick = () => {
  const cur = localStorage.getItem('dh_theme') || 'auto';
  applyTheme(cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto');
};

boot();
