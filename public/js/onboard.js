const $ = s => document.querySelector(s);

let activeTab = new URLSearchParams(location.search).get('type') === 'fleet' ? 'fleet' : 'client';

function switchTab(tab) {
  activeTab = tab;
  $('#panel-done').hidden = true;
  $('#panel-client').hidden = tab !== 'client';
  $('#panel-fleet').hidden = tab !== 'fleet';
  document.querySelectorAll('#tabBar .tab-btn').forEach(btn => {
    btn.classList.toggle('on', btn.dataset.tab === tab);
  });
}

document.querySelectorAll('#tabBar .tab-btn').forEach(btn => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

// Vehicle multi-select chips for Fleet Partner form
const selectedVehicles = new Set();
document.querySelectorAll('#vehChips .chip').forEach(chip => {
  chip.onclick = () => {
    const val = chip.dataset.v;
    if (selectedVehicles.has(val)) {
      selectedVehicles.delete(val);
      chip.classList.remove('on');
    } else {
      selectedVehicles.add(val);
      chip.classList.add('on');
    }
    const input = $('#fleetVehiclesInput');
    const customParts = input.value
      .split(',')
      .map(s => s.trim())
      .filter(s => s && !Array.from(document.querySelectorAll('#vehChips .chip')).some(c => c.dataset.v === s));
    input.value = [...selectedVehicles, ...customParts].join(', ');
  };
});

async function submitOnboarding(url, formEl, errEl, title, msg) {
  errEl.textContent = '';
  const btn = formEl.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const payload = Object.fromEntries(new FormData(formEl));
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Submission failed');

    formEl.reset();
    selectedVehicles.clear();
    document.querySelectorAll('#vehChips .chip').forEach(c => c.classList.remove('on'));

    $('#panel-client').hidden = true;
    $('#panel-fleet').hidden = true;
    $('#doneTitle').textContent = title;
    $('#doneRef').textContent = `Reference: ${data.ref}` + (data.portal_login ? ` · Login ID: ${data.portal_login}` : '');
    $('#doneMsg').textContent = msg;
    $('#panel-done').hidden = false;
  } catch (ex) {
    errEl.textContent = ex.message;
  } finally {
    btn.disabled = false;
  }
}

$('#clientForm').onsubmit = e => {
  e.preventDefault();
  submitOnboarding(
    '/api/public/onboard/client',
    e.target,
    $('#clientErr'),
    'Client Onboarding Complete!',
    'Thank you for registering with Daily Haulage. Your shipper account and freight inquiry are now with our operations team, who will contact you shortly.'
  );
};

$('#fleetForm').onsubmit = e => {
  e.preventDefault();
  submitOnboarding(
    '/api/public/onboard/fleet',
    e.target,
    $('#fleetErr'),
    'Fleet Partner Registration Received!',
    'Thank you for onboarding with Daily Haulage. Your fleet profile is queued for KYC verification and load matching.'
  );
};

$('#doneAgainBtn').onclick = () => switchTab(activeTab);

switchTab(activeTab);

