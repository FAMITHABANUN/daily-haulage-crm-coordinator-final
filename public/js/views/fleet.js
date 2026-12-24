import { $, E, S, api, today, inr, isA, statusClass, waLink, downloadCsv } from '../api.js';
import { dlg, openDrawer, closeDrawer, opt, fld, sel, toast } from '../ui.js';
import { editUser } from './team.js';

let q = '';
let fKyc = '';
let fAvail = '';

export function renderFleet() {
  const needle = q.trim().toLowerCase();
  const rows = S.fleet.filter(f => {
    if (fKyc && f.kyc_status !== fKyc) return false;
    if (fAvail && f.availability !== fAvail) return false;
    if (!needle) return true;
    return [f.name, f.company, f.phone, f.city, f.lanes, f.vehicles].some(v =>
      String(v || '').toLowerCase().includes(needle)
    );
  });

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Fleet Partners &amp; Transporters</h1>
        <p class="sub">Verified truck owners, fleet operators, vehicle types &amp; regular lanes.</p>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addFleetBtn">+ Add Fleet Partner</button>
      <input id="fq" placeholder="Search name, lane (e.g. Pune-Delhi), vehicle, phone..." value="${E(q)}" style="min-width:250px">
      <select id="ffk"><option value="">All KYC</option>${opt(['Pending', 'Verified', 'Rejected'], fKyc)}</select>
      <select id="ffa"><option value="">All availability</option>${opt(['Available', 'On Trip', 'Inactive'], fAvail)}</select>
      <span style="flex:1"></span>
      <button class="btn" id="copyFleetOnboard">Copy Fleet Signup Link</button>
      <a class="btn" href="/onboard?type=fleet" target="_blank" rel="noopener">Open Form ↗</a>
      <button class="btn" id="expFleetCsv">Export CSV</button>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Partner / Transporter</th>
            <th>Vehicles &amp; Lanes</th>
            <th>City &amp; Fleet Size</th>
            <th>KYC &amp; Availability</th>
            <th>Trips &amp; Volume</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(f => `
              <tr>
                <td>
                  <a href="javascript:void(0)" data-fleet-open="${f.id}" style="color:inherit;font-weight:600;text-decoration:none">${E(f.name)}</a>
                  <small>${E(f.company || '-')} · ${E(f.phone || '-')}</small>
                </td>
                <td>${E(f.vehicles || '-')}<small>Lanes: ${E(f.lanes || '-')}</small></td>
                <td>${E(f.city || '-')}${f.state ? ', ' + E(f.state) : ''}<small>${f.fleet_size || 1} trucks · ${'★'.repeat(f.rating || 4)}</small></td>
                <td>
                  <span class="tag ${statusClass(f.kyc_status)}">${E(f.kyc_status)}</span>
                  <span class="tag ${statusClass(f.availability)}">${E(f.availability)}</span>
                </td>
                <td>${f.trip_count || 0} trips<small>${inr(f.total_business)}</small></td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    ${f.phone ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(f.phone, `Hi ${f.name}, do you have vehicle availability today? - Daily Haulage`)}">WA</a>` : ''}
                    <button class="btn sm" data-fleet-open="${f.id}">View</button>
                    <button class="btn sm" data-fleet-edit="${f.id}">Edit</button>
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="6" class="empty">No fleet partners match. Click "+ Add Fleet Partner" to build your transporter network.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addFleetBtn').onclick = () => editFleet();
  $('#copyFleetOnboard').onclick = async () => {
    const url = location.origin + '/onboard?type=fleet';
    await navigator.clipboard.writeText(url);
    toast('Copied: ' + url);
  };
  $('#fq').oninput = e => {
    q = e.target.value;
    renderFleet();
    const inp = $('#fq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#ffk').onchange = e => { fKyc = e.target.value; renderFleet(); };
  $('#ffa').onchange = e => { fAvail = e.target.value; renderFleet(); };
  $('#expFleetCsv').onclick = () =>
    downloadCsv(
      `daily-haulage-fleet-${today()}.csv`,
      ['name', 'company', 'phone', 'city', 'state', 'lanes', 'vehicles', 'fleet_size', 'pan', 'gstin', 'kyc_status', 'availability', 'trip_count'],
      rows
    );

  $('#m').querySelectorAll('[data-fleet-open]').forEach(el => {
    el.onclick = () => openFleetDrawer(Number(el.dataset.fleetOpen));
  });
  $('#m').querySelectorAll('[data-fleet-edit]').forEach(el => {
    el.onclick = () => editFleet(Number(el.dataset.fleetEdit));
  });
}

export function editFleet(id = null) {
  const f = S.fleet.find(x => x.id === id) || {
    name: '', company: '', phone: '', alt_phone: '', email: '', city: '', state: '',
    lanes: '', vehicles: '', fleet_size: 1, pan: '', gstin: '', bank_details: '',
    kyc_status: 'Pending', availability: 'Available', rating: 4, notes: '',
  };

  dlg(
    `<h2>${id ? 'Edit Fleet Partner' : 'Add Fleet Partner'}</h2>
     <div class="f">
       ${fld('name', 'Owner / Broker Name *', f.name, 'text', '', 'required')}
       ${fld('company', 'Transport Company', f.company)}
       ${fld('phone', 'Primary Phone *', f.phone, 'tel', '', 'required')}
       ${fld('alt_phone', 'Alternate Phone', f.alt_phone, 'tel')}
       ${fld('city', 'Base City / Hub', f.city)}
       ${fld('state', 'State', f.state)}
       ${fld('vehicles', 'Vehicle Types (e.g. 32ft MXL, Taurus 14W)', f.vehicles, 'text', 'w')}
       ${fld('lanes', 'Operating Lanes (e.g. Mumbai-Delhi, Pune-Chennai)', f.lanes, 'text', 'w')}
       ${fld('fleet_size', 'Fleet Size (Trucks)', f.fleet_size, 'number')}
       ${sel('availability', 'Availability', ['Available', 'On Trip', 'Inactive'], f.availability)}
       ${fld('pan', 'PAN Number', f.pan)}
       ${fld('gstin', 'GSTIN', f.gstin)}
       ${isA() ? sel('kyc_status', 'KYC Status', ['Pending', 'Verified', 'Rejected'], f.kyc_status) : ''}
       ${sel('rating', 'Rating (1-5)', ['5', '4', '3', '2', '1'], String(f.rating || 4))}
       <label class="w">Bank / UPI Payment Details<textarea name="bank_details" rows="2">${E(f.bank_details)}</textarea></label>
       <label class="w">Notes<textarea name="notes" rows="2">${E(f.notes)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/fleet/' + id, v) : api('POST', '/fleet', v)),
    isA() && id ? () => api('DELETE', '/fleet/' + id) : null,
    { wide: true, successMessage: id ? 'Fleet partner updated' : 'Fleet partner added' }
  );
}

export function openFleetDrawer(id) {
  const f = S.fleet.find(x => x.id === id);
  if (!f) return toast('Fleet partner not found', 'bad');

  const trips = S.bookings.filter(b => b.fleet_partner_id === f.id);

  openDrawer(
    f.name,
    `${f.company || 'Independent Operator'} · ${f.city || 'India'} · KYC: ${f.kyc_status}`,
    `
      <div class="bar">
        ${f.phone ? `<a class="btn sm ok" href="tel:${E(f.phone)}">Call ${E(f.phone)}</a>` : ''}
        ${f.phone ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(f.phone, `Hi ${f.name}, checking truck availability for a load today. - Daily Haulage`)}">WhatsApp</a>` : ''}
        ${isA() ? '<button class="btn sm ok" id="fdPortalBtn">Portal Login</button>' : ''}
        <button class="btn sm" id="fdEditBtn">Edit</button>
      </div>

      <div class="kv-grid">
        <div><small>Vehicles</small><b>${E(f.vehicles || '-')}</b></div>
        <div><small>Operating Lanes</small><b>${E(f.lanes || '-')}</b></div>
        <div><small>Fleet Size / Rating</small><b>${f.fleet_size || 1} trucks · ${'★'.repeat(f.rating || 4)}</b></div>
        <div><small>PAN / GSTIN</small><b>${E(f.pan || '-')} / ${E(f.gstin || '-')}</b></div>
        <div><small>Trips Completed</small><b>${f.trip_count || 0}</b></div>
        <div><small>Total Payable Volume</small><b>${inr(f.total_business)}</b></div>
      </div>

      ${f.bank_details ? `<div class="card" style="margin-bottom:14px"><small style="color:var(--mute)">Bank / Payment Details</small><div>${E(f.bank_details)}</div></div>` : ''}

      <h3>Assigned Bookings (${trips.length})</h3>
      ${trips.length
        ? trips.map(b => `<div class="row"><b>${E(b.booking_no)}</b><span style="flex:1">${E(b.pickup)} → ${E(b.delivery)} (${inr(b.fleet_cost)})</span><span class="tag ${statusClass(b.status)}">${E(b.status)}</span></div>`).join('')
        : '<div class="empty">No trips assigned yet.</div>'}
    `,
    body => {
      body.querySelector('#fdEditBtn').onclick = () => { closeDrawer(); editFleet(f.id); };
      if (body.querySelector('#fdPortalBtn')) {
        body.querySelector('#fdPortalBtn').onclick = () => {
          closeDrawer();
          const existingLogin = S.users.find(u => u.role === 'fleet' && u.fleet_partner_id === f.id);
          if (existingLogin) editUser(existingLogin.id);
          else editUser(null, { role: 'fleet', fleet_partner_id: f.id, name: f.name, username: f.phone || f.email || '', email: f.email || '', phone: f.phone || '' });
        };
      }
    }
  );
}

