import { $, E, S, api, isA, refreshAll, setUnauthorizedHandler, inr } from './api.js';
import { dlg, closeDrawer, setRenderCallback, toast } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderLeads, editLead, openLeadDrawer } from './views/leads.js';
import { renderCustomers, openCustomerDrawer } from './views/customers.js';
import { renderFleet, openFleetDrawer } from './views/fleet.js';
import { renderQuotes, editQuote } from './views/quotes.js';
import { renderBookings, editBooking, openBookingDrawer } from './views/bookings.js';
import { renderBilling } from './views/billing.js';
import { renderTasks } from './views/tasks.js';
import { renderLogs } from './views/logs.js';
import { renderTeam } from './views/team.js';
import { renderTemplates } from './views/templates.js';

const VIEWS = {
  dashboard: () => renderDashboard(navigate),
  leads: () => renderLeads(),
  customers: () => renderCustomers(),
  fleet: () => renderFleet(),
  quotes: () => renderQuotes(),
  bookings: () => renderBookings(),
  billing: () => renderBilling(navigate),
  tasks: () => renderTasks(() => renderCurrentView()),
  logs: () => renderLogs(),
  templates: () => renderTemplates(),
  team: () => renderTeam(),
};

let currentView = 'dashboard';

function applyTheme(mode) {
  localStorage.setItem('dh_theme', mode);
  const root = document.documentElement;
  if (mode === 'dark') {
    root.dataset.theme = 'dark';
  } else if (mode === 'light') {
    root.dataset.theme = 'light';
  } else {
    root.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const btn = $('#themeBtn');
  if (btn) btn.textContent = `Theme: ${mode[0].toUpperCase() + mode.slice(1)}`;
}

function initTheme() {
  const saved = localStorage.getItem('dh_theme') || 'auto';
  applyTheme(saved);
  $('#themeBtn').onclick = () => {
    const cur = localStorage.getItem('dh_theme') || 'auto';
    const next = cur === 'auto' ? 'light' : cur === 'light' ? 'dark' : 'auto';
    applyTheme(next);
  };
}

function showLogin() {
  closeDrawer();
  $('#app').hidden = true;
  $('#login').hidden = false;
}

function navigate(view) {
  if (!VIEWS[view]) view = 'dashboard';
  if (view === 'team' && !isA()) view = 'dashboard';
  currentView = view;
  if (location.hash !== '#' + view) {
    history.replaceState(null, '', '#' + view);
  }
  renderNav();
  renderCurrentView();
}

function renderNav() {
  const openTasks = S.tasks.filter(t => t.status !== 'Done').length;
  const activeBookings = S.bookings.filter(b => ['Confirmed', 'Vehicle Assigned', 'In Transit'].includes(b.status)).length;

  const sections = [
    {
      label: 'Overview',
      items: [['dashboard', 'Dashboard']],
    },
    {
      label: 'Sales & Clients',
      items: [
        ['leads', 'Leads', S.leads.length || ''],
        ['quotes', 'Quotations', S.quotes.length || ''],
        ['customers', 'Customers', S.customers.length || ''],
      ],
    },
    {
      label: 'Operations',
      items: [
        ['bookings', 'Bookings & Trips', activeBookings || ''],
        ['billing', 'Billing & PDF Desk', S.invoices.length || ''],
        ['fleet', 'Fleet Partners', S.fleet.length || ''],
      ],
    },
    {
      label: 'Productivity',
      items: [
        ['tasks', 'Tasks', openTasks || ''],
        ['logs', 'Daily Logs'],
        ['templates', 'WhatsApp Composer'],
      ],
    },
  ];

  if (isA()) {
    sections.push({
      label: 'Admin',
      items: [['team', 'Team & Audit']],
    });
  }

  $('#nav').innerHTML = sections
    .map(
      sec =>
        `<div class="nav-section">${sec.label}</div>` +
        sec.items
          .map(
            ([id, label, badge]) =>
              `<button class="nav-btn ${id === currentView ? 'on' : ''}" data-view="${id}" type="button">
                <span>${label}</span>
                ${badge ? `<span class="nav-badge">${badge}</span>` : ''}
              </button>`
          )
          .join('')
    )
    .join('');

  $('#nav')
    .querySelectorAll('[data-view]')
    .forEach(btn => {
      btn.onclick = () => navigate(btn.dataset.view);
    });

  $('#who').innerHTML = `<b>${E(S.me.name)}</b><small>${E(S.me.role)} · Target ${S.me.target}/day</small>`;
}

function renderCurrentView() {
  renderNav();
  const fn = VIEWS[currentView] || VIEWS.dashboard;
  fn();
}

async function boot() {
  try {
    S.me = await api('GET', '/me');
  } catch {
    return showLogin();
  }
  if (['client', 'fleet'].includes(S.me.role)) {
    location.replace('/portal');
    return;
  }
  $('#login').hidden = true;
  $('#app').hidden = false;
  await refreshAll();
  const hashView = location.hash.replace('#', '');
  navigate(VIEWS[hashView] ? hashView : 'dashboard');
}

// Global Search (Ctrl+K)
let searchTimer = null;
function initGlobalSearch() {
  const input = $('#globalSearch');
  const box = $('#searchResults');

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      input.focus();
      input.select();
    }
    if (e.key === 'Escape') {
      box.hidden = true;
      closeDrawer();
    }
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('.search-box')) box.hidden = true;
  });

  input.oninput = () => {
    clearTimeout(searchTimer);
    const val = input.value.trim();
    if (val.length < 2) {
      box.hidden = true;
      return;
    }
    searchTimer = setTimeout(async () => {
      try {
        const res = await api('GET', '/search?q=' + encodeURIComponent(val));
        const groups = [
          ['Leads', res.leads, l => ({ title: l.company, sub: `${l.pickup || '-'} → ${l.delivery || '-'} · ${l.status}`, onClick: () => { navigate('leads'); openLeadDrawer(l.id); } })],
          ['Quotations', res.quotes, q => ({ title: `${q.quote_no} · ${q.company}`, sub: `${q.pickup} → ${q.delivery} · ${inr(q.total_amount)}`, onClick: () => navigate('quotes') })],
          ['Bookings', res.bookings, b => ({ title: `${b.booking_no} · ${b.company}`, sub: `${b.pickup} → ${b.delivery} · ${b.vehicle_no || b.status}`, onClick: () => { navigate('bookings'); openBookingDrawer(b.id); } })],
          ['Invoices', res.invoices || [], i => ({ title: `${i.invoice_no} · ${i.customer_name}`, sub: `${i.doc_type} · ${inr(i.total_amount)}`, onClick: () => navigate('billing') })],
          ['Customers', res.customers, c => ({ title: c.company, sub: `${c.city || '-'} · ${c.gstin || c.mobile || ''}`, onClick: () => { navigate('customers'); openCustomerDrawer(c.id); } })],
          ['Fleet Partners', res.fleet, f => ({ title: f.name, sub: `${f.vehicles || '-'} · ${f.lanes || ''}`, onClick: () => { navigate('fleet'); openFleetDrawer(f.id); } })],
        ];

        const handlers = [];
        let html = '';
        for (const [label, list, mapFn] of groups) {
          if (!list.length) continue;
          html += `<div class="sr-group">${label}</div>`;
          for (const item of list) {
            const info = mapFn(item);
            const idx = handlers.length;
            handlers.push(info.onClick);
            html += `<div class="sr-item" data-sr-idx="${idx}"><div><b>${E(info.title)}</b><small>${E(info.sub)}</small></div></div>`;
          }
        }
        box.innerHTML = html || '<div class="empty" style="padding:14px">No matching records found.</div>';
        box.hidden = false;
        box.querySelectorAll('[data-sr-idx]').forEach(el => {
          el.onclick = () => {
            box.hidden = true;
            input.value = '';
            handlers[Number(el.dataset.srIdx)]();
          };
        });
      } catch {}
    }, 180);
  };
}

// Wire global handlers
setUnauthorizedHandler(showLogin);
setRenderCallback(renderCurrentView);

$('#lf').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $('#lerr').textContent = '';
  try {
    await api('POST', '/login', { username: fd.get('u'), password: fd.get('p') });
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

$('#quickAddLead').onclick = () => editLead();
$('#quickAddQuote').onclick = () => editQuote();
$('#quickAddBooking').onclick = () => editBooking();

window.addEventListener('hashchange', () => {
  const v = location.hash.replace('#', '');
  if (S.me && VIEWS[v] && v !== currentView) navigate(v);
});

initTheme();
initGlobalSearch();
boot();

