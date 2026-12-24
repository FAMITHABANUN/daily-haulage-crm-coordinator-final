import { $, E, S, api, today, isA, userName, downloadCsv } from '../api.js';
import { dlg, fld, userSel } from '../ui.js';

let fUser = '';

export function renderLogs() {
  const rows = S.logs.filter(x => !fUser || String(x.user_id) === fUser);
  const totCalls = rows.reduce((a, x) => a + Number(x.calls || 0), 0);
  const totAdded = rows.reduce((a, x) => a + Number(x.added || 0), 0);
  const totQuotes = rows.reduce((a, x) => a + Number(x.quotes_sent || 0), 0);
  const totBooks = rows.reduce((a, x) => a + Number(x.bookings_closed || 0), 0);

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>Daily Activity Logs</h1>
        <p class="sub">Daily outreach scorecard: calls made, leads added, quotations sent &amp; bookings closed.</p>
      </div>
    </div>

    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><b>${totCalls}</b><span>Total Calls Logged</span></div>
      <div class="kpi info"><b>${totAdded}</b><span>Leads Added</span></div>
      <div class="kpi"><b>${totQuotes}</b><span>Quotes Sent</span></div>
      <div class="kpi ok"><b>${totBooks}</b><span>Bookings Closed</span></div>
    </div>

    <div class="bar">
      <button class="btn pri" id="addLogBtn">+ Log Daily Activity</button>
      ${isA() ? `<select id="lfu"><option value="">All team members</option>${S.users.map(u => `<option value="${u.id}" ${String(u.id) === fUser ? 'selected' : ''}>${E(u.name)}</option>`).join('')}</select>` : ''}
      <span style="flex:1"></span>
      <button class="btn" id="expLogCsv">Export CSV</button>
    </div>

    <div class="wrap">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Team Member</th>
            <th>Calls</th>
            <th>Leads Added</th>
            <th>Quotes Sent</th>
            <th>Bookings</th>
            <th>Notes</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${rows.length
            ? rows.map(x => `
              <tr>
                <td><b>${E(x.date)}</b></td>
                <td>${E(userName(x.user_id))}</td>
                <td>${x.calls}</td>
                <td>${x.added}</td>
                <td>${x.quotes_sent || 0}</td>
                <td>${x.bookings_closed || 0}</td>
                <td>${E(x.notes || '-')}</td>
                <td><button class="btn sm" data-log-edit="${x.id}">Edit</button></td>
              </tr>`).join('')
            : '<tr><td colspan="8" class="empty">No daily log entries yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#addLogBtn').onclick = () => editLog();
  if ($('#lfu')) $('#lfu').onchange = e => { fUser = e.target.value; renderLogs(); };
  $('#expLogCsv').onclick = () =>
    downloadCsv(
      `daily-haulage-logs-${today()}.csv`,
      ['date', 'user_id', 'calls', 'added', 'quotes_sent', 'bookings_closed', 'notes'],
      rows
    );

  $('#m').querySelectorAll('[data-log-edit]').forEach(el => {
    el.onclick = () => editLog(Number(el.dataset.logEdit));
  });
}

export function editLog(id = null) {
  const x = S.logs.find(a => a.id === id) || {
    date: today(), user_id: S.me.id, calls: 0, added: 0, quotes_sent: 0, bookings_closed: 0, notes: '',
  };

  dlg(
    `<h2>${id ? 'Edit Daily Log' : 'Add Daily Log'}</h2>
     <div class="f">
       ${fld('date', 'Date', x.date, 'date', '', 'required')}
       ${isA() ? userSel('user_id', x.user_id, 'Team Member') : ''}
       ${fld('calls', 'Calls Made', x.calls, 'number', '', 'min="0"')}
       ${fld('added', 'New Leads Added', x.added, 'number', '', 'min="0"')}
       ${fld('quotes_sent', 'Quotations Sent', x.quotes_sent || 0, 'number', '', 'min="0"')}
       ${fld('bookings_closed', 'Bookings Closed', x.bookings_closed || 0, 'number', '', 'min="0"')}
       <label class="w">Summary / Highlights<textarea name="notes" rows="2">${E(x.notes)}</textarea></label>
     </div>`,
    v => (id ? api('PUT', '/logs/' + id, v) : api('POST', '/logs', v)),
    isA() && id ? () => api('DELETE', '/logs/' + id) : null,
    { successMessage: id ? 'Log updated' : 'Log saved' }
  );
}

