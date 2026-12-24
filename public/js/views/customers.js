import {
  $, E, S, api, PAYMENT_TERMS, today, inr, isA, userName, statusClass, waLink, downloadCsv
} from '../api.js';
import { dlg, openDrawer, closeDrawer, opt, fld, sel, userSel, toast } from '../ui.js';
import { editQuote } from './quotes.js';
import { editBooking } from './bookings.js';
import { editUser } from './team.js';

let q = '';

export function renderCustomers() {
  const needle = q.trim().toLowerCase();
  const rows = S.customers.filter(c => {
    if (!needle) return true;
    return [c.company, c.contact, c.mobile, c.gstin, c.city, c.industry].some(v =>
      String(v || '').toLowerCase().includes(needle)
    );
  });

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Customers &amp; Shippers</h1>
        <p class="sub">Active B2B shipper accounts, GST details, credit terms &amp; lifetime revenue.</p>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addCustBtn">+ Add Customer</button>
      <input id="cq" placeholder="Search company, GSTIN, city, mobile..." value="${E(q)}" style="min-width:240px">
      <span style="flex:1"></span>
      <button class="btn" id="copyClientOnboard">Copy Client Signup Link</button>
      <a class="btn" href="/onboard?type=client" target="_blank" rel="noopener">Open Form ↗</a>
      <button class="btn" id="expCustCsv">Export CSV</button>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Company &amp; Contact</th>
            <th>Location &amp; GSTIN</th>
            <th>Payment Terms</th>
            <th>Bookings</th>
            <th>Total Revenue</th>
            <th>Owner</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(c => `
              <tr>
                <td>
                  <a href="javascript:void(0)" data-cust-open="${c.id}" style="color:inherit;font-weight:600;text-decoration:none">${E(c.company)}</a>
                  <small>${E(c.contact || '-')}${c.mobile ? ' · ' + E(c.mobile) : ''}</small>
                </td>
                <td>${E(c.city || '-')}${c.state ? ', ' + E(c.state) : ''}<small>${E(c.gstin || 'No GSTIN')}</small></td>
                <td>${E(c.payment_terms || 'Advance')}<small>${c.credit_days ? c.credit_days + ' days' : 'Immediate'}</small></td>
                <td>${c.booking_count || 0}</td>
                <td><b>${inr(c.total_revenue)}</b></td>
                <td>${E(userName(c.owner_id))}<small><span class="tag ${c.active ? 's-won' : 's-lost'}">${c.active ? 'Active' : 'Inactive'}</span></small></td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    <button class="btn sm" data-cust-open="${c.id}">View</button>
                    <button class="btn sm" data-cust-edit="${c.id}">Edit</button>
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="7" class="empty">No customers yet. Convert a lead or click "+ Add Customer".</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addCustBtn').onclick = () => editCustomer();
  $('#copyClientOnboard').onclick = async () => {
    const url = location.origin + '/onboard?type=client';
    await navigator.clipboard.writeText(url);
    toast('Copied: ' + url);
  };
  $('#cq').oninput = e => {
    q = e.target.value;
    renderCustomers();
    const inp = $('#cq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#expCustCsv').onclick = () =>
    downloadCsv(
      `daily-haulage-customers-${today()}.csv`,
      ['company', 'contact', 'mobile', 'email', 'gstin', 'pan', 'city', 'state', 'payment_terms', 'credit_days', 'credit_limit', 'total_revenue'],
      rows
    );

  $('#m').querySelectorAll('[data-cust-open]').forEach(el => {
    el.onclick = () => openCustomerDrawer(Number(el.dataset.custOpen));
  });
  $('#m').querySelectorAll('[data-cust-edit]').forEach(el => {
    el.onclick = () => editCustomer(Number(el.dataset.custEdit));
  });
}

export function editCustomer(id = null) {
  const c = S.customers.find(x => x.id === id) || {
    company: '', contact: '', mobile: '', email: '', gstin: '', pan: '',
    industry: '', address: '', city: '', state: '', payment_terms: 'Advance',
    credit_days: 0, credit_limit: 0, owner_id: S.me.id, notes: '', active: 1,
  };

  dlg(
    `<h2>${id ? 'Edit Customer' : 'Add Customer'}</h2>
     <div class="f">
       ${fld('company', 'Company Name *', c.company, 'text', '', 'required')}
       ${fld('contact', 'Primary Contact', c.contact)}
       ${fld('mobile', 'Mobile', c.mobile, 'tel')}
       ${fld('email', 'Email', c.email, 'email')}
       ${fld('gstin', 'GSTIN', c.gstin)}
       ${fld('pan', 'PAN', c.pan)}
       ${fld('industry', 'Industry', c.industry)}
       ${fld('city', 'City', c.city)}
       ${fld('state', 'State', c.state)}
       ${sel('payment_terms', 'Payment Terms', PAYMENT_TERMS, c.payment_terms)}
       ${fld('credit_days', 'Credit Days', c.credit_days, 'number')}
       ${fld('credit_limit', 'Credit Limit (₹)', c.credit_limit, 'number')}
       ${isA() ? userSel('owner_id', c.owner_id, 'Account Owner') : ''}
       <label>Status<select name="active"><option value="1">Active</option><option value="0" ${c.active ? '' : 'selected'}>Inactive</option></select></label>
       <label class="w">Billing Address<textarea name="address" rows="2">${E(c.address)}</textarea></label>
       <label class="w">Notes<textarea name="notes" rows="2">${E(c.notes)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/customers/' + id, v) : api('POST', '/customers', v)),
    isA() && id ? () => api('DELETE', '/customers/' + id) : null,
    { wide: true, successMessage: id ? 'Customer updated' : 'Customer added' }
  );
}

export function openCustomerDrawer(id) {
  const c = S.customers.find(x => x.id === id);
  if (!c) return toast('Customer not found', 'bad');

  const custBookings = S.bookings.filter(b => b.customer_id === c.id);
  const custQuotes = S.quotes.filter(q => q.customer_id === c.id);

  openDrawer(
    c.company,
    `Customer #${c.id} · ${c.city || 'India'} · ${c.payment_terms}`,
    `
      <div class="bar">
        ${c.mobile ? `<a class="btn sm ok" href="tel:${E(c.mobile)}">Call</a>` : ''}
        ${c.mobile ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(c.mobile, `Hello ${c.contact || c.company}, greetings from Daily Haulage!`)}">WhatsApp</a>` : ''}
        <button class="btn sm pri" id="cdQuoteBtn">+ New Quote</button>
        <button class="btn sm" id="cdBookBtn">+ New Booking</button>
        ${isA() ? '<button class="btn sm ok" id="cdPortalBtn">Portal Login</button>' : ''}
        <button class="btn sm" id="cdEditBtn">Edit</button>
      </div>

      <div class="kv-grid">
        <div><small>Contact</small><b>${E(c.contact || '-')}</b></div>
        <div><small>Mobile / Email</small><b>${E(c.mobile || '-')} · ${E(c.email || '-')}</b></div>
        <div><small>GSTIN / PAN</small><b>${E(c.gstin || '-')} / ${E(c.pan || '-')}</b></div>
        <div><small>Credit Terms</small><b>${E(c.payment_terms)} (${c.credit_days || 0}d)</b></div>
        <div><small>Total Revenue</small><b>${inr(c.total_revenue)}</b></div>
        <div><small>Bookings</small><b>${c.booking_count || 0} trips</b></div>
      </div>

      ${c.address ? `<p style="font-size:13px;color:var(--mute)"><b>Address:</b> ${E(c.address)}</p>` : ''}

      <h3>Bookings (${custBookings.length})</h3>
      ${custBookings.length
        ? custBookings.map(b => `<div class="row"><b>${E(b.booking_no)}</b><span style="flex:1">${E(b.pickup)} → ${E(b.delivery)} (${inr(b.customer_rate)})</span><span class="tag ${statusClass(b.status)}">${E(b.status)}</span></div>`).join('')
        : '<div class="empty" style="padding:12px">No bookings yet.</div>'}

      <h3 style="margin-top:14px">Quotations (${custQuotes.length})</h3>
      ${custQuotes.length
        ? custQuotes.map(qt => `<div class="row"><b>${E(qt.quote_no)}</b><span style="flex:1">${E(qt.pickup)} → ${E(qt.delivery)} (${inr(qt.total_amount)})</span><span class="tag ${statusClass(qt.status)}">${E(qt.status)}</span></div>`).join('')
        : '<div class="empty" style="padding:12px">No quotations yet.</div>'}
    `,
    body => {
      body.querySelector('#cdEditBtn').onclick = () => { closeDrawer(); editCustomer(c.id); };
      body.querySelector('#cdQuoteBtn').onclick = () => {
        closeDrawer();
        editQuote(null, { customer_id: c.id, company: c.company, contact: c.contact, mobile: c.mobile, payment_terms: c.payment_terms });
      };
      body.querySelector('#cdBookBtn').onclick = () => {
        closeDrawer();
        editBooking(null, { customer_id: c.id, company: c.company, contact: c.contact, mobile: c.mobile });
      };
      if (body.querySelector('#cdPortalBtn')) {
        body.querySelector('#cdPortalBtn').onclick = () => {
          closeDrawer();
          const existingLogin = S.users.find(u => u.role === 'client' && u.customer_id === c.id);
          if (existingLogin) editUser(existingLogin.id);
          else editUser(null, { role: 'client', customer_id: c.id, name: c.contact || c.company, username: c.email || c.mobile || '', email: c.email || '', phone: c.mobile || '' });
        };
      }
    }
  );
}

