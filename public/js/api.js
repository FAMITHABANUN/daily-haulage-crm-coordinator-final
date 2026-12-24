export const LEAD_STATUSES = [
  'New Lead',
  'Contacted',
  'Interested',
  'Requirement Received',
  'Quotation Sent',
  'Negotiation',
  'Booking Confirmed',
  'Completed',
  'Postponed',
  'Lost',
  'Do Not Contact',
];

export const LEAD_SOURCES = [
  'Website',
  'Google Maps',
  'IndiaMART',
  'LinkedIn',
  'Referral',
  'Social Media',
  'Telecalling',
  'Justdial',
  'TradeIndia',
];

export const VEHICLE_TYPES = [
  'DH-01 Mini LCV',
  'DH-02 Pickup LCV',
  'DH-03 Medium LCV',
  'DH-04 14 FT Goods Truck',
  'DH-05 17 FT Goods Truck',
  'DH-06 20 FT Container Truck',
  'DH-07 32 FT Container Truck',
  'DH-08 Multi-Axle Container Truck',
  'DH-09 10-Wheel Tipper',
  'DH-10 12-Wheel Tipper',
  'Tata Ace / Pickup (1-2T)',
  'Eicher 14ft (3.5T)',
  'Eicher 17ft (5T)',
  'Eicher 19ft (7T)',
  '20ft Container',
  '22ft / 24ft Open/Closed',
  '32ft SXL Container (7-9T)',
  '32ft MXL Container (15-18T)',
  'Taurus 10-Wheeler (16T)',
  'Taurus 12-Wheeler (21T)',
  'Taurus 14-Wheeler (25T)',
  'Taurus 16-Wheeler (30T+)',
  '40ft High Bed / Semi-Low Bed Trailer',
  'Part Load / PTL',
  'Reefer / Cold Chain',
];

export const DH_FLEET_GROUPS = {
  'LCV (Light Commercial)': ['DH-01 Mini LCV', 'DH-02 Pickup LCV', 'DH-03 Medium LCV'],
  'Goods Trucks': ['DH-04 14 FT Goods Truck', 'DH-05 17 FT Goods Truck'],
  'Container Trucks': ['DH-06 20 FT Container Truck', 'DH-07 32 FT Container Truck', 'DH-08 Multi-Axle Container Truck'],
  'Tippers': ['DH-09 10-Wheel Tipper', 'DH-10 12-Wheel Tipper'],
};

export const DH_VEHICLE_MODELS = {
  'Daily Haulage Fleet (DH)': [
    'DH-01 Mini LCV', 'DH-02 Pickup LCV', 'DH-03 Medium LCV',
    'DH-04 14 FT Goods Truck', 'DH-05 17 FT Goods Truck',
    'DH-06 20 FT Container Truck', 'DH-07 32 FT Container Truck', 'DH-08 Multi-Axle Container Truck',
    'DH-09 10-Wheel Tipper', 'DH-10 12-Wheel Tipper',
  ],
  'Tata Motors': ['Tata Ace', 'Tata Intra', 'Tata 407', 'Tata Ultra', 'Tata LPT', 'Tata Signa', 'Tata Prima'],
  'Ashok Leyland': ['Ashok Leyland Dost', 'Ashok Leyland Bada Dost', 'Ashok Leyland Partner', 'Ashok Leyland Ecomet', 'Ashok Leyland Boss', 'Ashok Leyland Captain'],
  'BharatBenz': ['BharatBenz Rigid Truck', 'BharatBenz Tipper', 'BharatBenz Tractor-Trailer'],
  'Eicher': ['Eicher Pro 2000 Series', 'Eicher Pro 3000 Series', 'Eicher Pro 6000 Series', 'Eicher Pro 8000 Series'],
  'Mahindra': ['Mahindra Bolero Pickup', 'Mahindra Jayo', 'Mahindra Furio', 'Mahindra Blazo X'],
  'Volvo & Heavy Commercial': ['Volvo FM', 'Volvo FMX', 'Scania P-Series', 'Scania G-Series', 'MAN CLA'],
};

export const DH_DEFAULT_RATES = {
  'DH-01 Mini LCV': { r: '22', m: '1100', rentKm: '' },
  'DH-02 Pickup LCV': { r: '26', m: '1300', rentKm: '' },
  'DH-03 Medium LCV': { r: '32', m: '1600', rentKm: '' },
  'DH-04 14 FT Goods Truck': { r: '38', m: '1900', rentKm: '' },
  'DH-05 17 FT Goods Truck': { r: '44', m: '2200', rentKm: '' },
  'DH-06 20 FT Container Truck': { r: '58', m: '2900', rentKm: '' },
  'DH-07 32 FT Container Truck': { r: '72', m: '3600', rentKm: '' },
  'DH-08 Multi-Axle Container Truck': { r: '88', m: '4400', rentKm: '' },
  'DH-09 10-Wheel Tipper': { r: '65', m: '3250', rentKm: '' },
  'DH-10 12-Wheel Tipper': { r: '78', m: '3900', rentKm: '' },
};

export const DH_DEFAULT_TERMS =
  'Rates are for the stated route and load and are confirmed in writing before dispatch.\n' +
  'Common minimum billable trip distance for all vehicles is 50 km.\n' +
  'GST, tolls, loading and unloading, waiting and detention are extra unless stated.\n' +
  'Vehicles are arranged through Daily Haulage’s verified partner vehicle network.\n' +
  'Payment terms are as agreed in the trip confirmation.\n' +
  'Rates are valid until the date shown.';

export const QUOTE_STATUSES = ['Draft', 'Sent', 'Revised', 'Accepted', 'Rejected', 'Expired'];

export const BOOKING_STATUSES = [
  'Confirmed',
  'Vehicle Assigned',
  'In Transit',
  'Delivered',
  'POD Received',
  'Invoiced',
  'Settled',
  'Cancelled',
];

export const POD_STATUSES = ['Pending', 'Soft Copy', 'Hard Copy', 'Verified'];
export const PAYMENT_TERMS = ['Advance', '50% Advance, 50% on POD', '7 Days Credit', '15 Days Credit', '30 Days Credit', 'To Pay'];
export const PAYMENT_MODES = ['NEFT/RTGS', 'UPI', 'IMPS', 'Cash', 'Cheque', 'TDS'];

export const S = {
  me: null,
  today: '',
  users: [],
  leads: [],
  customers: [],
  fleet: [],
  quotes: [],
  bookings: [],
  invoices: [],
  tasks: [],
  logs: [],
  templates: [],
  settings: {
    business_profile: {
      name: 'Daily Haulage',
      tagline: 'Transport & Logistics Solutions',
      addr: 'Coimbatore, Tamil Nadu',
      phone: '+91 90803 90546',
      email: 'contact@dailyhaulage.in',
      gstin: '',
      pan: '',
      bank: '',
    },
    rate_card: {
      vt: DH_DEFAULT_RATES,
      ch: [],
    },
  },
};

export const $ = s => document.querySelector(s);
export const $$ = s => Array.from(document.querySelectorAll(s));

export const E = s =>
  String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const today = () => S.today || localDate(0);
export const addd = n => localDate(n);

export const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const money = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const nl = s => E(s).replace(/\n/g, '<br>');
export const formatDateIN = s => {
  if (!s) return '-';
  const p = String(s).slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s;
};

export function inrWords(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = x => (x > 99 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const amt = Math.max(0, Number(n || 0));
  const totalPaise = Math.round(amt * 100);
  const R = Math.floor(totalPaise / 100);
  const p = totalPaise % 100;
  let s = '';
  const cr = Math.floor(R / 1e7);
  const la = Math.floor((R % 1e7) / 1e5);
  const th = Math.floor((R % 1e5) / 1e3);
  const h = R % 1e3;
  if (cr) s += three(cr) + ' Crore ';
  if (la) s += two(la) + ' Lakh ';
  if (th) s += two(th) + ' Thousand ';
  if (h) s += three(h) + ' ';
  if (!s) s = 'Zero ';
  let res = 'Rupees ' + s.trim();
  if (p) res += ' and ' + two(p) + ' Paise';
  return res + ' Only';
}

export function getBiz() {
  return (S.settings && S.settings.business_profile) || {
    name: 'Daily Haulage',
    addr: 'Coimbatore, Tamil Nadu',
    phone: '+91 90803 90546',
    email: 'contact@dailyhaulage.in',
    gstin: '',
    pan: '',
    bank: '',
  };
}

export function buildPaperShell(docTitle, metaHtml, bodyHtml) {
  const biz = getBiz();
  const contactLine = [biz.phone ? `Phone: ${E(biz.phone)}` : '', biz.email ? E(biz.email) : ''].filter(Boolean).join(' | ');
  const taxLine = [biz.gstin ? `GSTIN: ${E(biz.gstin)}` : '', biz.pan ? `PAN: ${E(biz.pan)}` : ''].filter(Boolean).join(' | ');
  const fromHtml = `
    <div class="dh-pf">
      <b>${E(biz.name || 'Daily Haulage')}</b><br>
      ${nl(biz.addr || 'Coimbatore, Tamil Nadu')}
      ${contactLine ? '<br>' + contactLine : ''}
      ${taxLine ? '<br>' + taxLine : ''}
    </div>
  `;

  return `
    <div class="dh-ph">
      <img src="/assets/images/logo.png" alt="${E(biz.name || 'Daily Haulage')}">
      <div class="dh-pt">
        <h1>${E(docTitle)}</h1>
        <p>${metaHtml}</p>
      </div>
    </div>
    ${fromHtml}
    ${bodyHtml}
  `;
}

export const isA = () => S.me && S.me.role === 'admin';
export const userName = id => (S.users.find(u => u.id == id) || {}).name || 'Unassigned';
export const activeUsers = () => S.users.filter(u => u.active);
export const staffUsers = () => S.users.filter(u => u.role !== 'admin' && u.active);

export const isWonLead = l => ['Booking Confirmed', 'Completed'].includes(l.status);
export const isOpenLead = l => !['Completed', 'Lost', 'Do Not Contact', 'Postponed'].includes(l.status);

export const statusClass = s => {
  if (['Booking Confirmed', 'Completed', 'Accepted', 'Delivered', 'POD Received', 'Settled', 'Verified', 'Done', 'Available'].includes(s)) {
    return 's-won';
  }
  if (['Lost', 'Do Not Contact', 'Rejected', 'Expired', 'Cancelled', 'Inactive'].includes(s)) {
    return 's-lost';
  }
  if (['Negotiation', 'Revised', 'In Transit', 'Postponed', 'On Trip', 'Pending', 'High', 'Urgent'].includes(s)) {
    return 's-warn';
  }
  return 's-mid';
};

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && url !== '/login') onUnauthorized();
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

export async function refreshAll() {
  const bundle = await api('GET', '/bootstrap');
  Object.assign(S, bundle);
}

export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits;
}

export function waLink(phone, text = '') {
  const p = normalizePhone(phone);
  if (!p) return '#';
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function fillTemplate(body, vars = {}) {
  return String(body || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== '' ? vars[k] : '-'));
}

export function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.join(','),
    ...rows.map(r => headers.map(h => '"' + String(r[h] ?? '').replace(/"/g, '""') + '"').join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

