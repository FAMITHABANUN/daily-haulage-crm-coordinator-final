import { $, E, S, api, inr, isA, waLink, fillTemplate } from '../api.js';
import { dlg, fld, sel, toast } from '../ui.js';

export function renderTemplates() {
  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>WhatsApp &amp; Message Composer</h1>
        <p class="sub">Auto-fill customer, route, quotation, or dispatch messages and send in 1 click via WhatsApp.</p>
      </div>
      ${isA() ? '<button class="btn pri" id="addTplBtn">+ New Template</button>' : ''}
    </div>

    <div class="grid">
      <div class="card">
        <h2>Smart Message Composer</h2>
        <div class="f" style="margin-bottom:10px">
          <label class="w">1. Choose Template
            <select id="cmpTpl">
              ${S.templates.map(t => `<option value="${t.id}">[${E(t.category)}] ${E(t.name)}</option>`).join('')}
            </select>
          </label>
          <label class="w">2. Fill From Lead / Quote / Booking
            <select id="cmpRecord">
              <option value="">-- Optional: Select record to auto-fill --</option>
              <optgroup label="Leads">
                ${S.leads.slice(0, 40).map(l => `<option value="lead:${l.id}">${E(l.company)} (${E(l.pickup || '?')} → ${E(l.delivery || '?')})</option>`).join('')}
              </optgroup>
              <optgroup label="Quotations">
                ${S.quotes.slice(0, 40).map(q => `<option value="quote:${q.id}">${E(q.quote_no)} · ${E(q.company)} (${inr(q.total_amount)})</option>`).join('')}
              </optgroup>
              <optgroup label="Bookings">
                ${S.bookings.slice(0, 40).map(b => `<option value="booking:${b.id}">${E(b.booking_no)} · ${E(b.company)} (${E(b.status)})</option>`).join('')}
              </optgroup>
            </select>
          </label>
          <label class="w">Recipient Mobile
            <input id="cmpPhone" placeholder="10-digit mobile e.g. 9876543210">
          </label>
          <label class="w">Message Preview (Editable)
            <textarea id="cmpBody" rows="7"></textarea>
          </label>
        </div>
        <div class="bar" style="margin:0">
          <button class="btn pri" id="copyMsgBtn" type="button">Copy Message</button>
          <a class="btn wa" id="sendWaBtn" target="_blank" rel="noopener" href="#">Open in WhatsApp</a>
        </div>
      </div>

      <div class="card">
        <h2>Saved Templates (${S.templates.length})</h2>
        <p class="sub" style="margin-bottom:10px">Placeholders: <code>{{contact}}</code>, <code>{{company}}</code>, <code>{{pickup}}</code>, <code>{{delivery}}</code>, <code>{{vehicle}}</code>, <code>{{quote_no}}</code>, <code>{{total_amount}}</code>, <code>{{booking_no}}</code>, <code>{{vehicle_no}}</code>, <code>{{driver_name}}</code>, <code>{{lr_no}}</code>, <code>{{balance_due}}</code></p>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${S.templates.map(t => `
            <div style="border:1px solid var(--line);border-radius:6px;padding:10px;background:var(--panel-alt)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <b>${E(t.name)}</b>
                <div class="bar" style="margin:0;gap:6px">
                  <span class="tag s-mid">${E(t.category)}</span>
                  ${isA() ? `<button class="btn sm" data-tpl-edit="${t.id}">Edit</button>` : ''}
                </div>
              </div>
              <small style="color:var(--mute);white-space:pre-wrap;display:block">${E(t.body)}</small>
            </div>`).join('')}
        </div>
      </div>
    </div>
  `;

  if ($('#addTplBtn')) $('#addTplBtn').onclick = () => editTemplate();
  $('#m').querySelectorAll('[data-tpl-edit]').forEach(el => {
    el.onclick = () => editTemplate(Number(el.dataset.tplEdit));
  });

  const refreshComposer = () => {
    const tpl = S.templates.find(t => t.id == $('#cmpTpl').value);
    const recVal = $('#cmpRecord').value;
    let vars = { sender: S.me.name };
    let phone = '';

    if (recVal.startsWith('lead:')) {
      const l = S.leads.find(x => x.id == recVal.split(':')[1]);
      if (l) {
        phone = l.mobile || '';
        vars = { ...vars, contact: l.contact || 'Sir/Madam', company: l.company, pickup: l.pickup, delivery: l.delivery, vehicle: l.vehicle, cargo: l.cargo };
      }
    } else if (recVal.startsWith('quote:')) {
      const q = S.quotes.find(x => x.id == recVal.split(':')[1]);
      if (q) {
        phone = q.mobile || '';
        vars = { ...vars, contact: q.contact || 'Sir/Madam', company: q.company, quote_no: q.quote_no, pickup: q.pickup, delivery: q.delivery, vehicle: q.vehicle, cargo: q.cargo, total_amount: inr(q.total_amount), payment_terms: q.payment_terms, valid_until: q.valid_until };
      }
    } else if (recVal.startsWith('booking:')) {
      const b = S.bookings.find(x => x.id == recVal.split(':')[1]);
      if (b) {
        phone = b.mobile || '';
        const due = Math.max(0, Number(b.customer_rate || 0) + Number(b.extra_charges || 0) - Number(b.customer_paid || 0));
        vars = { ...vars, contact: b.contact || 'Sir/Madam', company: b.company, booking_no: b.booking_no, pickup: b.pickup, delivery: b.delivery, vehicle: b.vehicle, vehicle_no: b.vehicle_no, driver_name: b.driver_name, driver_phone: b.driver_phone, lr_no: b.lr_no, pickup_date: b.pickup_date, pod_ref: b.pod_ref || b.pod_status, balance_due: inr(due) };
      }
    }

    if (phone) $('#cmpPhone').value = phone;
    $('#cmpBody').value = tpl ? fillTemplate(tpl.body, vars) : '';
    updateWaBtn();
  };

  const updateWaBtn = () => {
    const p = $('#cmpPhone').value.trim();
    const txt = $('#cmpBody').value;
    $('#sendWaBtn').href = p ? waLink(p, txt) : `https://wa.me/?text=${encodeURIComponent(txt)}`;
  };

  $('#cmpTpl').onchange = refreshComposer;
  $('#cmpRecord').onchange = refreshComposer;
  $('#cmpPhone').oninput = updateWaBtn;
  $('#cmpBody').oninput = updateWaBtn;

  $('#copyMsgBtn').onclick = async () => {
    await navigator.clipboard.writeText($('#cmpBody').value);
    toast('Message copied to clipboard');
  };

  refreshComposer();
}

function editTemplate(id = null) {
  const t = S.templates.find(x => x.id === id) || { name: '', category: 'Lead Outreach', body: '' };
  dlg(
    `<h2>${id ? 'Edit Template' : 'New Template'}</h2>
     <div class="f">
       ${fld('name', 'Template Name *', t.name, 'text', '', 'required')}
       ${sel('category', 'Category', ['Lead Outreach', 'Quotation', 'Follow-up', 'Dispatch', 'POD & Payment'], t.category)}
       <label class="w">Message Body *<textarea name="body" rows="6" required>${E(t.body)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/templates/' + id, v) : api('POST', '/templates', v)),
    id ? () => api('DELETE', '/templates/' + id) : null,
    { successMessage: id ? 'Template updated' : 'Template added' }
  );
}

