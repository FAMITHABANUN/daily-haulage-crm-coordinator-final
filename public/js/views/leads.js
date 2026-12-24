import {
  $, E, S, api, LEAD_STATUSES, LEAD_SOURCES, VEHICLE_TYPES,
  today, addd, inr, isA, userName, activeUsers, isOpenLead,
  statusClass, waLink, fillTemplate, downloadCsv, parseCsv, refreshAll
} from '../api.js';
import { dlg, openDrawer, closeDrawer, opt, fld, sel, userSel, toast } from '../ui.js';
import { editQuote } from './quotes.js';

let viewMode = 'table'; // 'table' | 'kanban'
let q = '';
let fStatus = '';
let fOwner = '';
let fSource = '';

const KANBAN_COLS = [
  'New Lead',
  'Contacted',
  'Interested',
  'Requirement Received',
  'Quotation Sent',
  'Negotiation',
  'Booking Confirmed',
  'Completed',
];

function filteredLeads() {
  const needle = q.trim().toLowerCase();
  return S.leads.filter(l => {
    if (fStatus && l.status !== fStatus) return false;
    if (fOwner && String(l.owner_id) !== fOwner) return false;
    if (fSource && l.source !== fSource) return false;
    if (!needle) return true;
    return [
      l.company, l.contact, l.mobile, l.email, l.city,
      l.pickup, l.delivery, l.vehicle, l.cargo, l.remarks, l.status
    ].some(v => String(v || '').toLowerCase().includes(needle));
  });
}

export function renderLeads() {
  const L = filteredLeads();
  const t = today();

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Leads Pipeline</h1>
        <p class="sub">${isA() ? 'All sales leads across Daily Haulage.' : 'Leads assigned to you.'} (${L.length} shown)</p>
      </div>
      <div class="btn-group">
        <button class="btn sm ${viewMode === 'table' ? 'on' : ''}" id="vmTable">Table</button>
        <button class="btn sm ${viewMode === 'kanban' ? 'on' : ''}" id="vmKanban">Kanban Board</button>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addLeadBtn">+ Add Lead</button>
      <input id="lq" placeholder="Search company, mobile, route, vehicle..." value="${E(q)}" style="min-width:230px">
      <select id="lfs"><option value="">All statuses</option>${opt(LEAD_STATUSES, fStatus)}</select>
      <select id="lfsrc"><option value="">All sources</option>${opt(LEAD_SOURCES, fSource)}</select>
      ${isA() ? `<select id="lfo"><option value="">All executives</option>${activeUsers().map(u => `<option value="${u.id}" ${String(u.id) === fOwner ? 'selected' : ''}>${E(u.name)}</option>`).join('')}</select>` : ''}
      <span style="flex:1"></span>
      <button class="btn" id="impCsvBtn">Import CSV</button>
      <button class="btn" id="expCsvBtn">Export CSV</button>
    </div>

    ${viewMode === 'table' ? renderTable(L, t) : renderKanban(L, t)}
  `;

  $('#vmTable').onclick = () => { viewMode = 'table'; renderLeads(); };
  $('#vmKanban').onclick = () => { viewMode = 'kanban'; renderLeads(); };
  $('#addLeadBtn').onclick = () => editLead();
  $('#lq').oninput = e => {
    q = e.target.value;
    renderLeads();
    const inp = $('#lq');
    inp.focus();
    inp.setSelectionRange(q.length, q.length);
  };
  $('#lfs').onchange = e => { fStatus = e.target.value; renderLeads(); };
  $('#lfsrc').onchange = e => { fSource = e.target.value; renderLeads(); };
  if ($('#lfo')) $('#lfo').onchange = e => { fOwner = e.target.value; renderLeads(); };
  $('#expCsvBtn').onclick = () => exportLeadsCsv(L);
  $('#impCsvBtn').onclick = () => openImportModal();

  $('#m').querySelectorAll('[data-lead-open]').forEach(el => {
    el.onclick = () => openLeadDrawer(Number(el.dataset.leadOpen));
  });
  $('#m').querySelectorAll('[data-lead-edit]').forEach(el => {
    el.onclick = e => { e.stopPropagation(); editLead(Number(el.dataset.leadEdit)); };
  });
}

function renderTable(L, t) {
  return `
    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Company &amp; Contact</th>
            <th>Route &amp; Load</th>
            <th>Status</th>
            <th>Owner</th>
            <th>Next Follow-up</th>
            <th>Est. Value</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${L.length
            ? L.map(l => `
              <tr>
                <td>
                  <a href="javascript:void(0)" data-lead-open="${l.id}" style="color:inherit;font-weight:600;text-decoration:none">${E(l.company)}</a>
                  <small>${E(l.contact || '-')}${l.mobile ? ' · ' + E(l.mobile) : ''}</small>
                </td>
                <td>
                  ${E(l.pickup || '-')} → ${E(l.delivery || '-')}
                  <small>${E(l.vehicle || 'Any vehicle')} · ${E(l.cargo || 'General')} ${l.weight ? '(' + E(l.weight) + ')' : ''} · ${E(l.freq || '-')}</small>
                </td>
                <td><span class="tag ${statusClass(l.status)}">${E(l.status)}</span></td>
                <td>${E(userName(l.owner_id))}<small>${E(l.source || '-')} · ${l.activity_count || 0} logs</small></td>
                <td class="${isOpenLead(l) && l.next_fu && l.next_fu <= t ? 'late' : ''}">${E(l.next_fu || '-')}</td>
                <td>${inr(l.value)}</td>
                <td>
                  <div class="bar" style="margin:0;gap:5px">
                    <button class="btn sm" data-lead-open="${l.id}">View</button>
                    <button class="btn sm" data-lead-edit="${l.id}">Edit</button>
                  </div>
                </td>
              </tr>`).join('')
            : '<tr><td colspan="7" class="empty">No leads match your filters. Click "+ Add Lead" to get started.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

function renderKanban(L, t) {
  return `
    <div class="kanban">
      ${KANBAN_COLS.map(col => {
        const items = L.filter(l => l.status === col);
        const sum = items.reduce((a, x) => a + Number(x.value || 0), 0);
        return `
          <div class="kcol">
            <div class="kcol-head">
              <span>${E(col)} (${items.length})</span>
              <small style="color:var(--mute);font-weight:400">${inr(sum)}</small>
            </div>
            <div class="kcol-list">
              ${items.length
                ? items.map(l => `
                  <div class="kcard" data-lead-open="${l.id}">
                    <b>${E(l.company)}</b>
                    <small>${E(l.pickup || '?')} → ${E(l.delivery || '?')}</small>
                    <small>${E(l.vehicle || 'Vehicle TBD')} · ${E(userName(l.owner_id))}</small>
                    <div class="kcard-foot">
                      <span>${inr(l.value)}</span>
                      <span class="${isOpenLead(l) && l.next_fu && l.next_fu <= t ? 'late' : ''}">${E(l.next_fu || 'No FU')}</span>
                    </div>
                  </div>`).join('')
                : '<div class="empty" style="padding:14px;font-size:12px">Empty</div>'}
            </div>
          </div>`;
      }).join('')}
    </div>
  `;
}

export function editLead(id = null) {
  const l = S.leads.find(x => x.id === id) || {
    company: '', contact: '', mobile: '', email: '', city: '', industry: '',
    pickup: '', delivery: '', vehicle: '', cargo: '', weight: '', freq: 'Weekly',
    source: 'Telecalling', owner_id: S.me.id, status: 'New Lead', next_fu: addd(1),
    value: 0, remarks: '', lost_reason: '',
  };

  dlg(
    `<h2>${id ? 'Edit Lead' : 'Add New Lead'}</h2>
     <div id="dupWarn" class="err" style="margin-bottom:8px;font-size:13px"></div>
     <div class="f">
       <div class="f-section">Client &amp; Contact</div>
       ${fld('company', 'Company Name *', l.company, 'text', '', 'required')}
       ${fld('contact', 'Contact Person', l.contact)}
       ${fld('mobile', 'Mobile Number', l.mobile, 'tel')}
       ${fld('email', 'Email', l.email, 'email')}
       ${fld('city', 'City / Hub', l.city)}
       ${fld('industry', 'Industry', l.industry)}

       <div class="f-section">Freight Requirement</div>
       ${fld('pickup', 'Pickup Location', l.pickup)}
       ${fld('delivery', 'Delivery Location', l.delivery)}
       <label>Vehicle Type
         <input name="vehicle" list="vehOpts" value="${E(l.vehicle)}" placeholder="Select or type vehicle">
         <datalist id="vehOpts">${VEHICLE_TYPES.map(v => `<option value="${E(v)}">`).join('')}</datalist>
       </label>
       ${fld('cargo', 'Cargo / Commodity', l.cargo)}
       ${fld('weight', 'Load Weight (e.g. 15 MT)', l.weight)}
       ${sel('freq', 'Trip Frequency', ['Daily', 'Weekly', 'Monthly', 'Ad hoc'], l.freq)}

       <div class="f-section">Pipeline &amp; Assignment</div>
       ${sel('source', 'Lead Source', LEAD_SOURCES, l.source)}
       ${sel('status', 'Status', LEAD_STATUSES, l.status)}
       ${isA() ? userSel('owner_id', l.owner_id, 'Assigned Executive') : ''}
       ${fld('next_fu', 'Next Follow-up Date', l.next_fu, 'date')}
       ${fld('value', 'Estimated Freight Value (₹)', l.value, 'number', '', 'step="100"')}
       ${fld('lost_reason', 'Lost / Postponed Reason (if applicable)', l.lost_reason)}
       <label class="w">Remarks / Notes<textarea name="remarks" rows="2">${E(l.remarks)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/leads/' + id, v) : api('POST', '/leads', v)),
    isA() && id ? () => api('DELETE', '/leads/' + id) : null,
    {
      wide: true,
      successMessage: id ? 'Lead updated' : 'Lead added',
      onMount: form => {
        const mobInput = form.querySelector('[name="mobile"]');
        const compInput = form.querySelector('[name="company"]');
        const warn = form.querySelector('#dupWarn');
        const checkDup = async () => {
          const mob = mobInput.value.trim();
          const comp = compInput.value.trim();
          if (mob.replace(/\D/g, '').length < 8 && comp.length < 3) {
            warn.textContent = '';
            return;
          }
          try {
            const res = await api('GET', `/leads/check-duplicate?mobile=${encodeURIComponent(mob)}&company=${encodeURIComponent(comp)}&exclude_id=${id || 0}`);
            warn.textContent = res.duplicates.length
              ? `Warning: Possible duplicate found (${res.duplicates.map(d => `${d.company} - ${d.mobile || 'no mobile'} [${d.status}]`).join(', ')})`
              : '';
          } catch {}
        };
        mobInput.addEventListener('blur', checkDup);
        compInput.addEventListener('blur', checkDup);
      },
    }
  );
}

export async function openLeadDrawer(id) {
  const l = S.leads.find(x => x.id === id);
  if (!l) return toast('Lead not found', 'bad');

  const introTpl = S.templates.find(t => t.category === 'Lead Outreach') || S.templates[0];
  const waMsg = introTpl
    ? fillTemplate(introTpl.body, {
        contact: l.contact || 'Sir/Madam',
        company: l.company,
        pickup: l.pickup || 'Origin',
        delivery: l.delivery || 'Destination',
        vehicle: l.vehicle || 'Truck',
        sender: S.me.name,
      })
    : `Hello ${l.contact || ''}, regarding your transport requirement (${l.pickup} to ${l.delivery}).`;

  const linkedQuotes = S.quotes.filter(q => q.lead_id === l.id);
  const linkedBookings = S.bookings.filter(b => b.lead_id === l.id);

  openDrawer(
    l.company,
    `${l.status} · Owner: ${userName(l.owner_id)}`,
    `
      <div class="bar">
        ${l.mobile ? `<a class="btn sm ok" href="tel:${E(l.mobile)}">Call ${E(l.mobile)}</a>` : ''}
        ${l.mobile ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(l.mobile, waMsg)}">WhatsApp</a>` : ''}
        <button class="btn sm pri" id="drQuoteBtn">+ Create Quote</button>
        <button class="btn sm" id="drConvertBtn">${l.customer_id ? 'Linked Customer #' + l.customer_id : 'Convert to Customer'}</button>
        <button class="btn sm" id="drEditBtn">Edit Lead</button>
      </div>

      <div class="kv-grid">
        <div><small>Contact</small><b>${E(l.contact || '-')}</b></div>
        <div><small>Mobile</small><b>${E(l.mobile || '-')}</b></div>
        <div><small>Route</small><b>${E(l.pickup || '-')} → ${E(l.delivery || '-')}</b></div>
        <div><small>Vehicle / Cargo</small><b>${E(l.vehicle || '-')} · ${E(l.cargo || '-')}</b></div>
        <div><small>Frequency / Source</small><b>${E(l.freq || '-')} · ${E(l.source || '-')}</b></div>
        <div><small>Est. Value / Follow-up</small><b>${inr(l.value)} · ${E(l.next_fu || '-')}</b></div>
      </div>

      ${l.remarks ? `<div class="card" style="margin-bottom:14px;padding:10px 12px"><small style="color:var(--mute)">Remarks</small><div>${E(l.remarks)}</div></div>` : ''}

      <div class="card" style="margin-bottom:16px">
        <h3>Log Call / Follow-up</h3>
        <form id="actForm" class="f" style="gap:8px">
          ${sel('type', 'Activity Type', ['Call', 'WhatsApp', 'Email', 'Meeting', 'Note'], 'Call')}
          ${sel('outcome', 'Outcome', ['Connected - Interested', 'Follow-up Requested', 'No Answer', 'Busy / Call Later', 'Rate Shared', 'Not Interested'], 'Connected - Interested')}
          ${sel('status', 'Update Lead Status', LEAD_STATUSES, l.status)}
          ${fld('next_fu', 'Next Follow-up', l.next_fu || addd(1), 'date')}
          <label class="w">Summary *<textarea name="summary" rows="2" required placeholder="What was discussed?"></textarea></label>
          <div class="w"><button class="btn pri sm" type="submit">Save Activity</button></div>
        </form>
      </div>

      ${linkedQuotes.length ? `
        <h3>Linked Quotations (${linkedQuotes.length})</h3>
        <div style="margin-bottom:14px">
          ${linkedQuotes.map(q => `<div class="row"><b>${E(q.quote_no)}</b><span style="flex:1">${E(q.pickup)} → ${E(q.delivery)} (${inr(q.total_amount)})</span><span class="tag ${statusClass(q.status)}">${E(q.status)}</span></div>`).join('')}
        </div>` : ''}

      ${linkedBookings.length ? `
        <h3>Linked Bookings (${linkedBookings.length})</h3>
        <div style="margin-bottom:14px">
          ${linkedBookings.map(b => `<div class="row"><b>${E(b.booking_no)}</b><span style="flex:1">${E(b.pickup)} → ${E(b.delivery)} (${inr(b.customer_rate)})</span><span class="tag ${statusClass(b.status)}">${E(b.status)}</span></div>`).join('')}
        </div>` : ''}

      <h3>Activity Timeline</h3>
      <div id="tlHost" class="timeline"><div class="empty">Loading timeline...</div></div>
    `,
    async body => {
      body.querySelector('#drEditBtn').onclick = () => { closeDrawer(); editLead(l.id); };
      body.querySelector('#drQuoteBtn').onclick = () => {
        closeDrawer();
        editQuote(null, {
          lead_id: l.id,
          customer_id: l.customer_id || '',
          company: l.company,
          contact: l.contact,
          mobile: l.mobile,
          pickup: l.pickup,
          delivery: l.delivery,
          vehicle: l.vehicle,
          cargo: l.cargo,
          weight: l.weight,
          base_freight: l.value || 0,
        });
      };

      body.querySelector('#drConvertBtn').onclick = async () => {
        if (l.customer_id) {
          toast(`Already linked to Customer #${l.customer_id}`, 'ok');
          return;
        }
        try {
          const res = await api('POST', `/leads/${l.id}/convert`, {});
          await refreshAll();
          toast(`Converted to Customer #${res.customer_id}`);
          openLeadDrawer(l.id);
        } catch (ex) {
          toast(ex.message, 'bad');
        }
      };

      const loadTimeline = async () => {
        try {
          const acts = await api('GET', `/leads/${l.id}/activities`);
          const tl = body.querySelector('#tlHost');
          tl.innerHTML = acts.length
            ? acts.map(a => `
              <div class="tl-item ${E(a.type)}">
                <div class="tl-head">
                  <b>${E(a.type)}${a.outcome ? ' · ' + E(a.outcome) : ''}</b>
                  <span>${E(a.user_name || 'System')} · ${E(a.created_at)}</span>
                </div>
                <div>${E(a.summary)}</div>
                ${a.next_fu ? `<small style="color:var(--mute)">Next follow-up: ${E(a.next_fu)}</small>` : ''}
              </div>`).join('')
            : '<div class="empty">No activities recorded yet.</div>';
        } catch (ex) {
          body.querySelector('#tlHost').innerHTML = `<div class="err">${E(ex.message)}</div>`;
        }
      };

      body.querySelector('#actForm').onsubmit = async e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target));
        try {
          await api('POST', `/leads/${l.id}/activities`, data);
          await refreshAll();
          toast('Activity logged');
          openLeadDrawer(l.id);
        } catch (ex) {
          toast(ex.message, 'bad');
        }
      };

      await loadTimeline();
    }
  );
}

function exportLeadsCsv(L) {
  const cols = [
    'company', 'contact', 'mobile', 'email', 'city', 'industry',
    'pickup', 'delivery', 'vehicle', 'cargo', 'weight', 'freq',
    'source', 'status', 'next_fu', 'value', 'remarks', 'created_at',
  ];
  downloadCsv(`daily-haulage-leads-${today()}.csv`, cols, L);
}

function openImportModal() {
  dlg(
    `<h2>Import Leads from CSV</h2>
     <p class="sub" style="margin-bottom:10px">Upload a CSV file with headers like: <code>company,contact,mobile,pickup,delivery,vehicle,cargo,freq,source,status,value,remarks</code></p>
     <div class="bar">
       <button type="button" class="btn sm" id="dlSampleCsv">Download Sample CSV</button>
     </div>
     <div class="f">
       <label class="w">Select CSV File *
         <input type="file" id="csvFileInput" accept=".csv,text/csv" required>
       </label>
       <div class="w" id="csvPreview" style="font-size:13px;color:var(--mute)"></div>
     </div>`,
    async (_, form) => {
      const parsed = form._parsedRows || [];
      if (!parsed.length) throw new Error('Please choose a valid CSV file with at least one data row');
      const res = await api('POST', '/leads/import', { rows: parsed });
      toast(`Imported ${res.imported} leads (${res.skipped} skipped)`);
    },
    null,
    {
      saveLabel: 'Import Leads',
      onMount: form => {
        form.querySelector('#dlSampleCsv').onclick = () => {
          downloadCsv(
            'leads-import-template.csv',
            ['company', 'contact', 'mobile', 'pickup', 'delivery', 'vehicle', 'cargo', 'freq', 'source', 'value', 'remarks'],
            [{
              company: 'Apex Steel Pvt Ltd',
              contact: 'Rajesh Sharma',
              mobile: '9876543210',
              pickup: 'Pune',
              delivery: 'Ahmedabad',
              vehicle: '32ft MXL Container (15-18T)',
              cargo: 'Steel Coils',
              freq: 'Weekly',
              source: 'IndiaMART',
              value: '42000',
              remarks: 'Regular weekly movement',
            }]
          );
        };
        form.querySelector('#csvFileInput').onchange = async e => {
          const file = e.target.files[0];
          if (!file) return;
          const text = await file.text();
          const matrix = parseCsv(text);
          if (matrix.length < 2) {
            form.querySelector('#csvPreview').textContent = 'CSV needs a header row and at least 1 data row.';
            form._parsedRows = [];
            return;
          }
          const headers = matrix[0].map(h => h.toLowerCase().trim());
          const objects = matrix.slice(1).map(r => {
            const obj = {};
            headers.forEach((h, i) => { obj[h] = r[i] || ''; });
            return obj;
          });
          form._parsedRows = objects;
          form.querySelector('#csvPreview').textContent = `Ready to import ${objects.length} rows (${headers.join(', ')}).`;
        };
      },
    }
  );
}

