import {
  $, E, S, LEAD_STATUSES, LEAD_SOURCES, today, addd, inr, isA,
  userName, staffUsers, isWonLead, isOpenLead, statusClass
} from '../api.js';
import { openLeadDrawer } from './leads.js';
import { openBookingDrawer } from './bookings.js';
import { editTask } from './tasks.js';
import { editLog } from './logs.js';

export function renderDashboard(navigate) {
  const L = S.leads;
  const B = S.bookings.filter(b => b.status !== 'Cancelled');
  const Q = S.quotes;
  const t = today();
  const wk = addd(-6);

  const lateLeads = L
    .filter(l => isOpenLead(l) && l.next_fu && l.next_fu <= t)
    .sort((a, b) => a.next_fu.localeCompare(b.next_fu));

  const wonLeads = L.filter(isWonLead);
  const openPipelineVal = L.filter(isOpenLead).reduce((a, l) => a + Number(l.value || 0), 0);
  const totalRevenue = B.reduce((a, b) => a + Number(b.customer_rate || 0) + Number(b.extra_charges || 0), 0);
  const totalFleetCost = B.reduce((a, b) => a + Number(b.fleet_cost || 0), 0);
  const totalMargin = totalRevenue - totalFleetCost;
  const marginPct = totalRevenue ? Math.round((totalMargin / totalRevenue) * 100) : 0;
  const receivableDue = B.reduce((a, b) => a + Math.max(0, Number(b.customer_rate || 0) + Number(b.extra_charges || 0) - Number(b.customer_paid || 0)), 0);
  const activeTrips = B.filter(b => ['Confirmed', 'Vehicle Assigned', 'In Transit'].includes(b.status));
  const pendingPods = B.filter(b => ['Delivered', 'In Transit'].includes(b.status) && b.pod_status === 'Pending');
  const openQuotes = Q.filter(q => ['Draft', 'Sent', 'Revised'].includes(q.status));
  const pendTasks = S.tasks.filter(x => x.status !== 'Done');

  const myTodayCalls = S.logs
    .filter(x => x.user_id === S.me.id && x.date === t)
    .reduce((a, x) => a + Number(x.calls || 0), 0);
  const myTarget = Number(S.me.target || 15);
  const targetPct = Math.min(100, Math.round((myTodayCalls / Math.max(1, myTarget)) * 100));

  const maxStatus = Math.max(1, ...LEAD_STATUSES.map(s => L.filter(l => l.status === s).length));

  $('#m').innerHTML = `
    <div class="page-head">
      <div>
        <h1>${isA() ? 'Operations & Sales Dashboard' : 'My Workspace Dashboard'}</h1>
        <p class="sub">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </div>
      <div class="bar" style="margin:0">
        <button class="btn sm" id="dashLogBtn">Log Today's Calls (${myTodayCalls}/${myTarget})</button>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi">
        <b>${L.length}</b>
        <span>Total Leads</span>
        <small>${inr(openPipelineVal)} open pipeline</small>
      </div>
      <div class="kpi info">
        <b>${openQuotes.length}</b>
        <span>Active Quotations</span>
        <small>${inr(openQuotes.reduce((a, q) => a + Number(q.total_amount || 0), 0))} quoted</small>
      </div>
      <div class="kpi ok">
        <b>${B.length}</b>
        <span>Total Bookings</span>
        <small>${activeTrips.length} active in transit/dispatch</small>
      </div>
      <div class="kpi ok">
        <b>${inr(totalRevenue)}</b>
        <span>Booking Revenue</span>
        <small>Margin: ${inr(totalMargin)} (${marginPct}%)</small>
      </div>
      <div class="kpi ${receivableDue > 0 ? 'bad' : 'ok'}">
        <b>${inr(receivableDue)}</b>
        <span>Customer Receivables</span>
        <small>${pendingPods.length} trips awaiting POD</small>
      </div>
      <div class="kpi">
        <b>${L.length ? Math.round((wonLeads.length / L.length) * 100) : 0}%</b>
        <span>Lead Conversion</span>
        <small>${wonLeads.length} won of ${L.length} leads</small>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="row" style="margin:0">
        <span style="font-weight:600">My Daily Call Target (${t})</span>
        <span class="t" style="height:14px"><i style="width:${targetPct}%;background:${targetPct >= 100 ? 'var(--ok)' : 'var(--amb)'}"></i></span>
        <span><b>${myTodayCalls} / ${myTarget}</b> calls (${targetPct}%)</span>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <h2>Follow-ups Due / Overdue (${lateLeads.length})</h2>
        ${lateLeads.length
          ? lateLeads.slice(0, 8).map(l => `
            <div class="row">
              <span style="flex:1">
                <b>${E(l.company)}</b> · <small style="display:inline;color:var(--mute)">${E(l.pickup)} → ${E(l.delivery)}</small><br>
                <small class="${l.next_fu < t ? 'late' : ''}">${l.next_fu < t ? 'Overdue since ' : 'Due today '}${E(l.next_fu)} · ${E(l.status)}</small>
              </span>
              <span style="font-size:12px;color:var(--mute)">${E(userName(l.owner_id))}</span>
              <button class="btn sm" data-open-lead="${l.id}">Open</button>
            </div>`).join('')
          : '<div class="empty">All caught up! No overdue follow-ups.</div>'}
      </div>

      <div class="card">
        <h2>Active Dispatch &amp; Trips (${activeTrips.length})</h2>
        ${activeTrips.length
          ? activeTrips.slice(0, 8).map(b => `
            <div class="row">
              <span style="flex:1">
                <b>${E(b.booking_no)}</b> · ${E(b.company)}<br>
                <small style="color:var(--mute)">${E(b.pickup)} → ${E(b.delivery)} ${b.vehicle_no ? '· ' + E(b.vehicle_no) : ''}</small>
              </span>
              <span class="tag ${statusClass(b.status)}">${E(b.status)}</span>
              <button class="btn sm" data-open-booking="${b.id}">View</button>
            </div>`).join('')
          : '<div class="empty">No active trips right now.</div>'}
      </div>

      <div class="card">
        <h2>Lead Pipeline</h2>
        ${LEAD_STATUSES.map(s => {
          const n = L.filter(l => l.status === s).length;
          return `<div class="row"><span class="l">${E(s)}</span><span class="t"><i style="width:${(n / maxStatus) * 100}%"></i></span><span class="n">${n}</span></div>`;
        }).join('')}
      </div>

      ${isA()
        ? `<div class="card">
            <h2>Team Performance (7 Days)</h2>
            ${staffUsers().length
              ? `<table class="compact">
                  <tr><th>Member</th><th>Leads</th><th>Bookings</th><th>Revenue</th><th>Calls (7d)</th><th>Tasks</th></tr>
                  ${staffUsers().map(u => {
                    const uLeads = L.filter(l => l.owner_id === u.id).length;
                    const uBooks = B.filter(b => b.owner_id === u.id);
                    const uRev = uBooks.reduce((a, b) => a + Number(b.customer_rate || 0), 0);
                    const uCalls = S.logs.filter(x => x.user_id === u.id && x.date >= wk).reduce((a, x) => a + Number(x.calls || 0), 0);
                    const uTasks = pendTasks.filter(x => x.user_id === u.id).length;
                    return `<tr><td><b>${E(u.name)}</b><small>${E(u.role)}</small></td><td>${uLeads}</td><td>${uBooks.length}</td><td>${inr(uRev)}</td><td>${uCalls}</td><td>${uTasks}</td></tr>`;
                  }).join('')}
                </table>`
              : '<div class="empty">Add employees or interns in the Team tab to track performance.</div>'}
          </div>`
        : `<div class="card">
            <h2>My Open Tasks (${pendTasks.length})</h2>
            ${pendTasks.length
              ? pendTasks.slice(0, 8).map(x => `
                <div class="row">
                  <span style="flex:1">
                    <b>${E(x.title)}</b><br>
                    <small class="${x.due && x.due < t ? 'late' : ''}">${x.due ? 'Due ' + E(x.due) : 'No due date'} · ${E(x.priority || 'Normal')}</small>
                  </span>
                  <span class="tag ${statusClass(x.status)}">${E(x.status)}</span>
                  <button class="btn sm" data-open-task="${x.id}">Update</button>
                </div>`).join('')
              : '<div class="empty">No pending tasks assigned.</div>'}
          </div>`}

      <div class="card">
        <h2>Lead Sources</h2>
        ${LEAD_SOURCES.map(s => {
          const n = L.filter(l => l.source === s).length;
          return `<div class="row"><span class="l">${E(s)}</span><span class="t"><i style="width:${L.length ? (n / L.length) * 100 : 0}%"></i></span><span class="n">${n}</span></div>`;
        }).join('')}
      </div>
    </div>
  `;

  $('#dashLogBtn').onclick = () => editLog();
  $('#m').querySelectorAll('[data-open-lead]').forEach(el => {
    el.onclick = () => openLeadDrawer(Number(el.dataset.openLead));
  });
  $('#m').querySelectorAll('[data-open-booking]').forEach(el => {
    el.onclick = () => openBookingDrawer(Number(el.dataset.openBooking));
  });
  $('#m').querySelectorAll('[data-open-task]').forEach(el => {
    el.onclick = () => editTask(Number(el.dataset.openTask));
  });
}

