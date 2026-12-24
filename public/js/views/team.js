import { $, E, S, api, addd, inr, isWonLead } from '../api.js';
import { dlg, opt, fld, sel } from '../ui.js';

export async function renderTeam() {
  const wk = addd(-6);

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Team &amp; Portal Users</h1>
        <p class="sub">Manage logins for staff (admin, employee, intern) as well as Client &amp; Fleet Partner portal accounts.</p>
      </div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addUserBtn">+ Add Team / Portal User</button>
    </div>

    <div class="wrap" style="margin-bottom:20px">
      <table>
        <thead>
          <tr>
            <th>Name &amp; Contact</th>
            <th>Username &amp; Role</th>
            <th>Leads &amp; Bookings</th>
            <th>Revenue</th>
            <th>Calls (7d)</th>
            <th>Last Login</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${S.users.map(u => {
            const uLeads = S.leads.filter(l => l.owner_id === u.id);
            const uBooks = S.bookings.filter(b => b.owner_id === u.id && b.status !== 'Cancelled');
            const uRev = uBooks.reduce((a, b) => a + Number(b.customer_rate || 0), 0);
            const uCalls = S.logs.filter(x => x.user_id === u.id && x.date >= wk).reduce((a, x) => a + Number(x.calls || 0), 0);
            return `
              <tr>
                <td><b>${E(u.name)}</b><small>${E(u.phone || '-')} ${u.email ? '· ' + E(u.email) : ''}</small></td>
                <td><code>${E(u.username)}</code><small>${E(u.role)}</small></td>
                <td>${uLeads.length} leads <small>${uLeads.filter(isWonLead).length} won · ${uBooks.length} bookings</small></td>
                <td><b>${inr(uRev)}</b></td>
                <td><b>${uCalls}</b><small>target ${u.target}/day</small></td>
                <td><small>${E(u.last_login || 'Never')}</small></td>
                <td><span class="tag ${u.active ? 's-won' : 's-lost'}">${u.active ? 'Active' : 'Disabled'}</span></td>
                <td><button class="btn sm" data-user-edit="${u.id}">Edit</button></td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>

    <div class="card">
      <h2>Recent Security &amp; Activity Audit Log</h2>
      <div id="auditHost"><div class="empty">Loading audit trail...</div></div>
    </div>
  `;

  $('#addUserBtn').onclick = () => editUser();
  $('#m').querySelectorAll('[data-user-edit]').forEach(el => {
    el.onclick = () => editUser(Number(el.dataset.userEdit));
  });

  try {
    const logs = await api('GET', '/audit');
    $('#auditHost').innerHTML = logs.length
      ? `<div class="wrap" style="box-shadow:none">
          <table class="compact">
            <tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr>
            ${logs.slice(0, 40).map(a => `
              <tr>
                <td><small>${E(a.created_at)}</small></td>
                <td>${E(a.user_name || 'System')}</td>
                <td><span class="tag s-mid">${E(a.action)}</span></td>
                <td>${E(a.entity)}${a.entity_id ? ' #' + a.entity_id : ''}</td>
                <td>${E(a.details)}</td>
              </tr>`).join('')}
          </table>
        </div>`
      : '<div class="empty">No audit events yet.</div>';
  } catch (ex) {
    $('#auditHost').innerHTML = `<div class="err">${E(ex.message)}</div>`;
  }
}

export function editUser(id = null, preset = {}) {
  const u = (id ? S.users.find(x => x.id === id) : null) || {
    name: '', username: '', role: 'intern', phone: '', email: '', target: 15,
    customer_id: '', fleet_partner_id: '', active: 1,
    ...preset,
  };

  dlg(
    `<h2>${id ? 'Edit User' : 'Add Team / Portal User'}</h2>
     <div class="f">
       ${fld('name', 'Full Name *', u.name, 'text', '', 'required')}
       ${fld('username', 'Login ID / Username *', u.username, 'text', '', id ? 'readonly' : 'required autocomplete="off"')}
       ${fld('password', id ? 'New Password (blank to keep)' : 'Password * (8+ chars)', '', 'text', '', (id ? '' : 'required ') + 'minlength="8" autocomplete="off"')}
       ${sel('role', 'Role', [
         { value: 'intern', label: 'Staff: Intern' },
         { value: 'employee', label: 'Staff: Employee' },
         { value: 'admin', label: 'Staff: Admin' },
         { value: 'client', label: 'Portal: Client / Shipper' },
         { value: 'fleet', label: 'Portal: Fleet Partner' },
       ], u.role)}
       <label id="uCustWrap" class="w" ${u.role === 'client' ? '' : 'hidden'}>Linked Customer Account *
         <select name="customer_id">
           <option value="">-- Select Customer --</option>
           ${S.customers.map(c => `<option value="${c.id}" ${c.id == u.customer_id ? 'selected' : ''}>${E(c.company)} (${E(c.mobile || c.city || '')})</option>`).join('')}
         </select>
       </label>
       <label id="uFleetWrap" class="w" ${u.role === 'fleet' ? '' : 'hidden'}>Linked Fleet Partner *
         <select name="fleet_partner_id">
           <option value="">-- Select Fleet Partner --</option>
           ${S.fleet.map(f => `<option value="${f.id}" ${f.id == u.fleet_partner_id ? 'selected' : ''}>${E(f.name)} (${E(f.phone || f.city || '')})</option>`).join('')}
         </select>
       </label>
       ${fld('phone', 'Mobile', u.phone, 'tel')}
       ${fld('email', 'Email', u.email || '', 'email')}
       ${fld('target', 'Daily Call Target (Staff)', u.target, 'number', '', 'min="1"')}
       <label>Status<select name="active"><option value="1">Active</option><option value="0" ${u.active ? '' : 'selected'}>Disabled</option></select></label>
     </div>`,
    v => {
      if (!v.password) delete v.password;
      return id ? api('PUT', '/users/' + id, v) : api('POST', '/users', v);
    },
    null,
    {
      successMessage: id ? 'User updated' : 'User created',
      onMount: form => {
        const roleSel = form.querySelector('[name="role"]');
        const syncRole = () => {
          form.querySelector('#uCustWrap').hidden = roleSel.value !== 'client';
          form.querySelector('#uFleetWrap').hidden = roleSel.value !== 'fleet';
        };
        roleSel.onchange = syncRole;
        syncRole();
      },
    }
  );
}

