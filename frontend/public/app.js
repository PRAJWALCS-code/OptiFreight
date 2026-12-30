const API = '/api';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' }, ...opts,
  });
  if (!res.ok && res.status >= 500) throw new Error(`${res.status}`);
  return res.json();
}

const money = (n, c = 'USD') => {
  if (n == null || isNaN(n)) return '—';
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: c, maximumFractionDigits: 0 }).format(n); }
  catch { return `${c} ${Number(n).toLocaleString()}`; }
};
const when = (t) => t ? new Date(t).toLocaleString() : '—';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// Supply-chain function metadata (health/status comes live from the platform).
const SERVICE_META = {
  shipment: { port: 4001, label: 'Order Management', role: 'Order intake & master record · starts the flow' },
  compliance: { port: 4003, label: 'Customs & Cost', role: 'HS classification, duty, landed cost & screening' },
  booking: { port: 4002, label: 'Transportation', role: 'Carrier selection & multimodal routing' },
  documentation: { port: 4004, label: 'Documentation', role: 'B/L, invoice, CoO, packing list' },
  finance: { port: 4005, label: 'Trade Finance', role: 'Letters of Credit (UCP 600) & cash flow' },
  tracking: { port: 4006, label: 'Visibility', role: 'Track-and-trace milestones' },
  notification: { port: 4007, label: 'Alerts', role: 'Exception alerts & activity feed' },
  workflow: { port: 4008, label: 'Control Tower', role: 'Order pipeline & exception handling' },
};

// ---- Navigation -----------------------------------------------------------
function showView(view) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.remove('active'));
  $('#view-' + view).classList.add('active');
  window.scrollTo(0, 0);
  onView(view);
}
$$('.nav-item').forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));
// "Start the demo" and any other in-page jump buttons
$$('[data-goto]').forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.goto)));

function onView(view) {
  if (view === 'assistant') loadAssistant();
  if (view === 'tower') loadControlTower();
  if (view === 'optimizer') initOptimizer();
  if (view === 'crisis') initCrisisRoom();
  if (view === 'sourcing') srcInit();
  if (view === 'inventory') invInit();
  if (view === 'bullwhip') bwInit();
  if (view === 'risk') riskInit();
  if (view === 'shock') shockInit();
  if (view === 'overview') loadHealth();
  if (view === 'customs') loadCustomsDesk();
  if (view === 'finance-desk') loadBankDesk();
  if (view === 'workflow') loadSagaBoard();
  if (view === 'map') loadMap();
  if (view === 'analytics') loadAnalytics();
  if (view === 'shipments') loadShipments();
  if (view === 'events') loadEvents();
}

// ---- Live Map -------------------------------------------------------------
// Port gazetteer (lat, lng) for every port the platform ships through.
const PORTS = {
  'shanghai': [31.23, 121.47], 'hamburg': [53.55, 9.99], 'mumbai': [19.08, 72.88],
  'new york': [40.71, -74.01], 'haiphong': [20.86, 106.68], 'rotterdam': [51.92, 4.48],
  'nagoya': [35.18, 136.91], 'los angeles': [33.74, -118.27], 'santos': [-23.96, -46.33],
  'le havre': [49.49, 0.11], 'singapore': [1.35, 103.82], 'shenzhen': [22.54, 114.06],
  'felixstowe': [51.96, 1.35], 'chicago': [41.88, -87.63], 'tokyo': [35.68, 139.69],
  'chennai': [13.08, 80.27], 'jebel ali': [25.01, 55.06], 'ningbo': [29.87, 121.54],
  'marseille': [43.30, 5.37], 'yokohama': [35.44, 139.64], 'sydney': [-33.87, 151.21],
  'da nang': [16.05, 108.22], 'houston': [29.76, -95.37], 'bremerhaven': [53.54, 8.58],
  'nhava sheva': [18.95, 72.95], 'qingdao': [36.07, 120.38], 'st petersburg': [59.93, 30.34],
  'long beach': [33.75, -118.19], 'bangalore': [12.97, 77.59], 'london': [51.51, -0.13],
  'busan': [35.10, 129.04], 'antwerp': [51.26, 4.40], 'dubai': [25.20, 55.27],
};
// Country-centroid fallback when a city isn't in the gazetteer.
const COUNTRY_LL = {
  CN: [34, 110], DE: [51, 10], IN: [22, 79], US: [39, -98], VN: [16, 108], NL: [52, 5],
  JP: [36, 138], BR: [-10, -52], FR: [46, 2], SG: [1.35, 103.8], GB: [53, -2], AE: [24, 54],
  AU: [-25, 134], RU: [60, 90], KR: [36, 128], IT: [42, 13], ES: [40, -4],
};
function geocode(label) {
  if (!label) return null;
  const parts = String(label).trim().split(/\s+/);
  let cc = null, city = label;
  if (/^[A-Z]{2}$/.test(parts[0])) { cc = parts[0]; city = parts.slice(1).join(' '); }
  const hit = PORTS[city.toLowerCase()];
  if (hit) return hit;
  if (cc && COUNTRY_LL[cc]) return COUNTRY_LL[cc];
  return null;
}
// Build a curved great-circle-ish arc (quadratic bezier, lifted control point).
function arcPts(a, b, n = 28) {
  let [la1, lo1] = a, [la2, lo2] = b;
  while (lo2 - lo1 > 180) lo2 -= 360;   // shortest path across the dateline
  while (lo2 - lo1 < -180) lo2 += 360;
  const mLa = (la1 + la2) / 2, mLo = (lo1 + lo2) / 2;
  const dLa = la2 - la1, dLo = lo2 - lo1;
  const dist = Math.hypot(dLa, dLo);
  const bend = Math.min(0.35, 18 / (dist + 20));
  const cLa = mLa - dLo * bend, cLo = mLo + dLa * bend; // perpendicular lift
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * la1 + 2 * u * t * cLa + t * t * la2, u * u * lo1 + 2 * u * t * cLo + t * t * lo2]);
  }
  return out;
}
const MAP_COLOR = (st) => st === 'DELIVERED' ? '#059669'
  : st === 'ON_HOLD' ? '#dc2626'
  : ['IN_TRANSIT', 'BOOKED', 'DOCUMENTS_READY'].includes(st) ? '#2563eb' : '#94a3b8';

let _map = null, _mapLayer = null, _mapAnim = null, _movers = [];
async function loadMap() {
  const note = $('#mapNote');
  if (!window.L) { note.textContent = 'Map library could not load (no network connection?).'; return; }
  note.textContent = '';
  if (!_map) {
    _map = L.map('worldMap', { zoomControl: false, worldCopyJump: true, minZoom: 2, maxZoom: 7, attributionControl: false })
      .setView([28, 60], 2);
    // Keyless OpenStreetMap tiles, darkened via CSS filter to match the ops aesthetic.
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { subdomains: 'abc', maxZoom: 7, className: 'map-tiles-dark' }).addTo(_map);
    L.control.zoom({ position: 'bottomright' }).addTo(_map);
    _mapLayer = L.layerGroup().addTo(_map);
  }
  setTimeout(() => _map.invalidateSize(), 60);

  let ships = [];
  try { ships = await api('/shipments'); } catch { /* ignore */ }
  _mapLayer.clearLayers();
  if (_mapAnim) { clearInterval(_mapAnim); _mapAnim = null; }
  _movers = [];
  const ports = {}, bounds = [];

  ships.forEach((s) => {
    const o = geocode(s.origin), d = geocode(s.destination);
    if (!o || !d) return;
    const pts = arcPts(o, d);
    const col = MAP_COLOR(s.status);
    const line = L.polyline(pts, { color: col, weight: 1.7, opacity: 0.8 }).addTo(_mapLayer);
    line.bindTooltip(`${s.reference} · ${s.origin} → ${s.destination} · ${s.status.replace(/_/g, ' ')}`, { sticky: true });
    line.on('click', () => openDrawer(s.id));

    [[o, s.origin], [d, s.destination]].forEach(([p, name]) => {
      bounds.push(pts[p === o ? 0 : pts.length - 1]);
      if (!ports[name]) {
        ports[name] = true;
        L.circleMarker(p, { radius: 3.6, color: '#38bdf8', weight: 1, fillColor: '#2563eb', fillOpacity: 0.95 })
          .addTo(_mapLayer).bindTooltip(name, { direction: 'top' });
      }
    });

    if (['IN_TRANSIT', 'BOOKED', 'DOCUMENTS_READY'].includes(s.status) && _movers.length < 18) {
      const m = L.circleMarker(pts[0], { radius: 4, color: '#fff', weight: 1.2, fillColor: col, fillOpacity: 1 }).addTo(_mapLayer);
      _movers.push({ m, pts, i: Math.floor(Math.random() * pts.length) });
    }
  });

  if (bounds.length) _map.fitBounds(bounds, { padding: [34, 34], maxZoom: 4 });
  const delivered = ships.filter((s) => s.status === 'DELIVERED').length;
  const transit = _movers.length;
  $('#mapStats').innerHTML = `<b>${ships.length}</b> shipments · <b>${Object.keys(ports).length}</b> ports · <b>${transit}</b> moving · <b>${delivered}</b> delivered`;

  _mapAnim = setInterval(() => {
    _movers.forEach((mv) => { mv.i = (mv.i + 1) % mv.pts.length; mv.m.setLatLng(mv.pts[mv.i]); });
  }, 110);
}

// ---- Overview / health ----------------------------------------------------
async function loadHealth() {
  let data;
  try { data = await api('/health/services'); }
  catch { data = { services: [] }; }

  const grid = $('#serviceGrid');
  grid.innerHTML = Object.entries(SERVICE_META).map(([key, meta]) => {
    const live = (data.services || []).find((s) => s.service === key);
    const up = live && live.status === 'UP';
    return `<div class="svc">
      <div class="svc-top">
        <span class="svc-name">${meta.label || key}</span>
        <span class="badge ${up ? 'up' : 'down'}">${up ? 'UP' : 'DOWN'}</span>
      </div>
      <span class="svc-port">${key} · :${meta.port}</span>
      <span class="svc-role">${meta.role}</span>
    </div>`;
  }).join('');

  const upCount = (data.services || []).filter((s) => s.status === 'UP').length;
  const total = Object.keys(SERVICE_META).length;
  const dot = $('#globalHealthDot');
  dot.className = upCount === total ? 'dot-ok' : 'dot-bad';
  $('#globalHealthText').textContent = `${upCount}/${total} services up`;

  let ships = [];
  try { ships = await api('/shipments'); } catch { /* ignore */ }
  const inTransit = ships.filter((s) => ['BOOKED', 'IN_TRANSIT', 'DOCUMENTS_READY'].includes(s.status)).length;
  const held = ships.filter((s) => s.status === 'ON_HOLD').length;
  $('#statRow').innerHTML = `
    <div class="stat"><div class="num accent">${total}</div><div class="lbl">SC functions</div></div>
    <div class="stat"><div class="num ok">${upCount}</div><div class="lbl">Functions healthy</div></div>
    <div class="stat"><div class="num">${ships.length}</div><div class="lbl">Orders</div></div>
    <div class="stat"><div class="num ${held ? 'warn' : ''}">${inTransit} <span style="font-size:14px;color:var(--muted)">/ ${held} held</span></div><div class="lbl">In transit / exceptions</div></div>`;
}

// ---- Reference data (HS codes + incoterms) --------------------------------
let HS_CACHE = [];
async function loadReference() {
  try {
    HS_CACHE = await api('/reference/hs-codes');
    const opts = HS_CACHE.map((h) => `<option value="${h.code}">${h.code} — ${esc(h.description)}</option>`).join('');
    $('#hsSelect').innerHTML = opts;
    $('#lc_hs').innerHTML = opts;
    // Default the create form to laptops so the HS code matches the default description.
    if (HS_CACHE.find((h) => h.code === '8471.30')) $('#hsSelect').value = '8471.30';
  } catch { /* services still booting */ }

  try {
    const inco = await api('/reference/incoterms');
    $('#incotermRef').innerHTML = Object.entries(inco)
      .map(([code, v]) => `<div class="chip"><b>${code}</b> ${esc(v.name)} · freight: ${v.freightBy}</div>`).join('');
  } catch { /* ignore */ }
}

// ---- Example scenarios (one-click form fill) ------------------------------
const SCENARIOS = {
  standard: {
    origin: 'CN Shanghai', destination: 'DE Hamburg', mode: 'OCEAN', incoterm: 'CIF',
    hsCode: '8471.30', goodsValue: 420000, description: 'Portable laptop computers',
    quantity: 500, weightKg: 2200, currency: 'USD', freight: 8500, insurance: 2100,
    shipperName: 'Shenzhen Tech Exports', shipperCountry: 'CN',
    consigneeName: 'Bavaria Imports GmbH', consigneeCountry: 'DE',
  },
  hold: {
    origin: 'CN Shanghai', destination: 'DE Hamburg', mode: 'AIR', incoterm: 'FOB',
    hsCode: '8517.12', goodsValue: 90000, description: 'Smartphones',
    quantity: 300, weightKg: 600, currency: 'USD', freight: 4000, insurance: 800,
    shipperName: 'Darkwater Freight', shipperCountry: 'CN',
    consigneeName: 'Bavaria Imports GmbH', consigneeCountry: 'DE',
  },
};
$$('.scn').forEach((btn) => btn.addEventListener('click', () => {
  const data = SCENARIOS[btn.dataset.scn];
  const f = $('#shipmentForm');
  for (const [k, v] of Object.entries(data)) { if (f[k]) f[k].value = v; }
  $$('.scn').forEach((b) => b.classList.remove('picked'));
  btn.classList.add('picked');
}));

// Keep the goods description in sync with the HS code the user picks, so the
// cargo isn't stuck on the default ("Portable laptop computers").
const hsSelectEl = $('#hsSelect');
if (hsSelectEl) hsSelectEl.addEventListener('change', () => {
  const hs = HS_CACHE.find((h) => h.code === hsSelectEl.value);
  const f = $('#shipmentForm');
  if (hs && f && f.description) f.description.value = hs.description;
});

// ---- New shipment + saga watcher -----------------------------------------
$('#shipmentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const payload = {
    origin: f.origin.value, destination: f.destination.value, mode: f.mode.value,
    incoterm: f.incoterm.value, hsCode: f.hsCode.value, currency: f.currency.value,
    description: f.description.value, quantity: +f.quantity.value, weightKg: +f.weightKg.value,
    goodsValue: +f.goodsValue.value, freight: +f.freight.value, insurance: +f.insurance.value,
    shipper: { name: f.shipperName.value, country: f.shipperCountry.value },
    consignee: { name: f.consigneeName.value, country: f.consigneeCountry.value },
  };
  const btn = f.querySelector('button');
  btn.disabled = true; btn.textContent = 'Creating…';
  try {
    const created = await api('/shipments', { method: 'POST', body: JSON.stringify(payload) });
    watchSaga(created.id);
  } catch (err) {
    $('#sagaSteps').classList.remove('empty');
    $('#sagaSteps').innerHTML = `<div class="result-bad">Failed: ${esc(err.message)}. Are the services up yet?</div>`;
  } finally {
    btn.disabled = false; btn.textContent = 'Create shipment & run the workflow';
  }
});

function sagaModel(ov) {
  const s = ov.shipment || {};
  const held = s.status === 'ON_HOLD';
  const hasBooking = ov.booking && !ov.booking.error;
  const hasDocs = (ov.documents || []).length > 0;
  const moving = ['IN_TRANSIT', 'DELIVERED'].includes(s.status) ||
    (ov.tracking || []).some((t) => ['BOOKED', 'DOCS_ISSUED', 'IN_TRANSIT', 'DELIVERED'].includes(t.status));
  const cleared = s.status !== 'SCREENING' && s.status !== 'CREATED' && !held;
  return [
    { title: 'Shipment created', sub: s.reference || '', state: 'done' },
    held
      ? { title: 'Compliance — ON HOLD', sub: s.compliance?.reason || 'Blocked by screening', state: 'hold' }
      : { title: 'Compliance cleared', sub: ov.screening ? `Duty ${(ov.screening.duty_rate * 100).toFixed(1)}% · landed ${money(ov.screening.landed_cost, s.currency)}` : 'screening…', state: cleared ? 'done' : 'pending' },
    { title: 'Carrier booked', sub: hasBooking ? `${ov.booking.carrier} (${ov.booking.mode})` : 'waiting…', state: hasBooking ? 'done' : (held ? 'pending' : 'pending') },
    { title: 'Trade documents issued', sub: hasDocs ? `${ov.documents.length} documents` : 'waiting…', state: hasDocs ? 'done' : 'pending' },
    { title: 'In transit / tracking', sub: moving ? s.status : 'waiting…', state: moving ? 'done' : 'pending' },
  ];
}

function renderSaga(ov) {
  const steps = sagaModel(ov);
  $('#sagaSteps').classList.remove('empty');
  $('#sagaSteps').innerHTML = steps.map((st) => `
    <div class="saga-step ${st.state}">
      <div class="tick">${st.state === 'done' ? '✓' : st.state === 'hold' ? '!' : '○'}</div>
      <div><div class="s-title">${esc(st.title)}</div><div class="s-sub">${esc(st.sub)}</div></div>
    </div>`).join('');
}

let sagaTimer = null;
function watchSaga(id) {
  clearInterval(sagaTimer);
  let ticks = 0;
  const poll = async () => {
    ticks++;
    try {
      const ov = await api('/overview/' + id);
      renderSaga(ov);
      const done = ov.shipment?.status === 'ON_HOLD' ||
        (['IN_TRANSIT', 'DELIVERED'].includes(ov.shipment?.status)) ||
        ((ov.documents || []).length > 0 && (ov.booking && !ov.booking.error));
      if (done || ticks > 25) clearInterval(sagaTimer);
    } catch { /* keep trying */ }
  };
  poll();
  sagaTimer = setInterval(poll, 1500);
}

// ---- Shipments table (searchable + filterable ops console) ----------------
let SHIP_CACHE = [];
let shipFilter = 'ALL';
let shipQuery = '';

async function loadShipments() {
  try { SHIP_CACHE = await api('/shipments'); } catch { /* ignore */ }
  renderStatusFilters();
  renderShipTable();
}

function renderStatusFilters() {
  const counts = SHIP_CACHE.reduce((m, s) => { m[s.status] = (m[s.status] || 0) + 1; return m; }, {});
  const order = ['SCREENING', 'COMPLIANCE_CLEARED', 'BOOKED', 'DOCUMENTS_READY', 'IN_TRANSIT', 'DELIVERED', 'ON_HOLD'];
  const present = order.filter((s) => counts[s]);
  const chips = [`<button class="chip-f ${shipFilter === 'ALL' ? 'on' : ''}" data-f="ALL">All <i>${SHIP_CACHE.length}</i></button>`]
    .concat(present.map((s) => `<button class="chip-f ${shipFilter === s ? 'on' : ''}" data-f="${s}">${s.replace(/_/g, ' ')} <i>${counts[s]}</i></button>`));
  const host = $('#statusFilters');
  host.innerHTML = chips.join('');
  $$('#statusFilters .chip-f').forEach((b) => b.addEventListener('click', () => {
    shipFilter = b.dataset.f; renderStatusFilters(); renderShipTable();
  }));
}

function renderShipTable() {
  const q = shipQuery.trim().toLowerCase();
  const rows = SHIP_CACHE.filter((s) => {
    if (shipFilter !== 'ALL' && s.status !== shipFilter) return false;
    if (!q) return true;
    return [s.reference, s.origin, s.destination, s.description, s.mode, s.incoterm, s.shipper?.name, s.consignee?.name]
      .some((v) => String(v ?? '').toLowerCase().includes(q));
  });
  const tb = $('#shipTable tbody');
  if (!rows.length) {
    tb.innerHTML = `<tr><td colspan="8" class="muted">${SHIP_CACHE.length ? 'No shipments match this filter.' : 'No shipments yet. Create one from "Create Shipment".'}</td></tr>`;
    return;
  }
  tb.innerHTML = rows.map((s) => `
    <tr data-id="${s.id}">
      <td><b>${esc(s.reference)}</b></td>
      <td>${esc(s.origin)} → ${esc(s.destination)}</td>
      <td class="muted-cell">${esc(s.description || '—')}</td>
      <td>${esc(s.mode)}</td>
      <td>${esc(s.incoterm)}</td>
      <td>${money(s.goodsValue, s.currency)}</td>
      <td class="muted-cell">${when(s.createdAt).split(',')[0]}</td>
      <td><span class="st ${s.status}">${esc(s.status.replace(/_/g, ' '))}</span></td>
    </tr>`).join('');
  $$('#shipTable tbody tr').forEach((tr) => tr.addEventListener('click', () => openDrawer(tr.dataset.id)));
}

const shipSearchEl = $('#shipSearch');
if (shipSearchEl) shipSearchEl.addEventListener('input', (e) => { shipQuery = e.target.value; renderShipTable(); });

// ---- Analytics dashboard --------------------------------------------------
function bars(data, opts = {}) {
  // data: [{label, value, sub?}] -> horizontal bar rows
  const max = Math.max(1, ...data.map((d) => d.value));
  const fmt = opts.money ? (v) => money(v) : (v) => v.toLocaleString();
  if (!data.length) return '<p class="muted">No data yet.</p>';
  return data.map((d) => `
    <div class="bar-row">
      <div class="bar-label" title="${esc(d.label)}">${esc(d.label)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${(d.value / max * 100).toFixed(1)}%"></div></div>
      <div class="bar-val">${d.display != null ? esc(d.display) : fmt(d.value)}</div>
    </div>`).join('');
}

async function loadAnalytics() {
  let ships = [];
  try { ships = await api('/shipments'); } catch { /* ignore */ }

  // Fetch full overviews in parallel for duty / carrier / docs / LC depth.
  const overviews = await Promise.all(ships.map((s) =>
    api('/overview/' + s.id).catch(() => null)));
  const ovById = {};
  overviews.forEach((o) => { if (o && o.shipment) ovById[o.shipment.id] = o; });

  let tradeValue = 0, dutyTax = 0, totalLanded = 0, totalGoods = 0, docsTotal = 0, lcTotal = 0;
  const statusCount = {}, modeCount = {}, incoCount = {}, laneValue = {}, dutyByHs = {}, carrierCount = {};

  for (const s of ships) {
    tradeValue += s.goodsValue || 0;
    statusCount[s.status] = (statusCount[s.status] || 0) + 1;
    modeCount[s.mode] = (modeCount[s.mode] || 0) + 1;
    incoCount[s.incoterm] = (incoCount[s.incoterm] || 0) + 1;
    const lane = `${s.origin} → ${s.destination}`;
    laneValue[lane] = (laneValue[lane] || 0) + (s.goodsValue || 0);

    const ov = ovById[s.id];
    const comp = ov && ov.screening && ov.screening.breakdown;
    if (comp && comp.breakdown) {
      const b = comp.breakdown;
      const d = (b.duty || 0) + (b.importVat || 0);
      dutyTax += d;
      dutyByHs[comp.hsDescription || comp.hsCode] = (dutyByHs[comp.hsDescription || comp.hsCode] || 0) + d;
      if (comp.landedCost && s.goodsValue > 1000) { totalLanded += comp.landedCost; totalGoods += s.goodsValue; }
    }
    if (ov && Array.isArray(ov.documents)) docsTotal += ov.documents.length;
    if (ov && ov.letterOfCredit && !ov.letterOfCredit.error) lcTotal++;
    const bk = ov && ov.booking && !ov.booking.error ? ov.booking : null;
    if (bk && bk.carrier) carrierCount[bk.carrier] = (carrierCount[bk.carrier] || 0) + 1;
  }

  const delivered = statusCount['DELIVERED'] || 0;
  const held = statusCount['ON_HOLD'] || 0;
  const transit = (statusCount['IN_TRANSIT'] || 0) + (statusCount['BOOKED'] || 0) + (statusCount['DOCUMENTS_READY'] || 0);
  const lanes = Object.keys(laneValue).length;
  const upliftPct = totalGoods ? (((totalLanded / totalGoods) - 1) * 100).toFixed(1) + '%' : '—';

  const kpis = [
    { num: money(tradeValue), lbl: 'Trade value moved', cls: 'accent' },
    { num: money(dutyTax), lbl: 'Duty & tax collected', cls: 'ok' },
    { num: ships.length, lbl: 'Total shipments' },
    { num: delivered, lbl: 'Delivered', cls: 'ok' },
    { num: transit, lbl: 'In transit' },
    { num: held, lbl: 'On hold', cls: held ? 'warn' : '' },
    { num: docsTotal, lbl: 'Trade documents' },
    { num: lcTotal, lbl: 'Letters of Credit' },
    { num: lanes, lbl: 'Trade lanes' },
    { num: upliftPct, lbl: 'Avg landed-cost uplift' },
  ];
  $('#kpiBand').innerHTML = kpis.map((k) => `
    <div class="kpi"><div class="kpi-num ${k.cls || ''}">${esc(String(k.num))}</div><div class="kpi-lbl">${esc(k.lbl)}</div></div>`).join('');

  const STATUS_ORDER = ['SCREENING', 'COMPLIANCE_CLEARED', 'BOOKED', 'DOCUMENTS_READY', 'IN_TRANSIT', 'DELIVERED', 'ON_HOLD'];
  $('#chartStatus').innerHTML = bars(STATUS_ORDER.filter((s) => statusCount[s])
    .map((s) => ({ label: s.replace(/_/g, ' '), value: statusCount[s], display: String(statusCount[s]) })));

  $('#chartLane').innerHTML = bars(Object.entries(laneValue).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([label, value]) => ({ label, value })), { money: true });

  $('#chartDuty').innerHTML = bars(Object.entries(dutyByHs).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([label, value]) => ({ label, value })), { money: true });

  $('#chartCarrier').innerHTML = bars(Object.entries(carrierCount).sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, display: String(value) })));

  $('#chartInco').innerHTML = bars(Object.entries(incoCount).sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, display: String(value) })));

  renderModeDonut(modeCount);
}

function renderModeDonut(modeCount) {
  const palette = { OCEAN: '#0b1730', AIR: '#2563eb', ROAD: '#059669' };
  const entries = Object.entries(modeCount).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, e) => a + e[1], 0) || 1;
  let acc = 0;
  const stops = entries.map(([mode, n]) => {
    const start = acc / total * 100; acc += n; const end = acc / total * 100;
    return `${palette[mode] || '#94a3b8'} ${start.toFixed(1)}% ${end.toFixed(1)}%`;
  }).join(', ');
  const legend = entries.map(([mode, n]) => `
    <div class="d-leg"><span class="sw" style="background:${palette[mode] || '#94a3b8'}"></span>${esc(mode)} <b>${n}</b> <span class="muted">(${(n / total * 100).toFixed(0)}%)</span></div>`).join('');
  $('#chartMode').innerHTML = `
    <div class="donut" style="background:conic-gradient(${stops})"><div class="donut-hole"><b>${total}</b><span>ships</span></div></div>
    <div class="donut-legend">${legend}</div>`;
}

// ---- Shipment detail drawer ----------------------------------------------
function costBar(breakdown, currency) {
  const parts = [
    ['Goods', breakdown.goodsValue, '#0b1730'],
    ['Freight', breakdown.freight, '#2563eb'],
    ['Insurance', breakdown.insurance, '#94a3b8'],
    ['Duty', breakdown.duty, '#f59e0b'],
    ['Import VAT', breakdown.importVat, '#dc2626'],
    ['Brokerage', breakdown.brokerageFee, '#059669'],
  ].filter((p) => p[1] > 0);
  const total = parts.reduce((a, p) => a + p[1], 0) || 1;
  return `
    <div class="cost-bar">${parts.map((p) => `<div class="cost-seg" style="width:${(p[1] / total * 100).toFixed(2)}%;background:${p[2]}" title="${p[0]}"></div>`).join('')}</div>
    <div class="cost-legend">${parts.map((p) => `<span class="k"><span class="sw" style="background:${p[2]}"></span>${p[0]} — ${money(p[1], currency)}</span>`).join('')}</div>`;
}

async function openDrawer(id) {
  $('#drawer').classList.add('open');
  $('#drawerBackdrop').classList.add('open');
  $('#drawerBody').innerHTML = '<p class="muted">Loading…</p>';
  let ov;
  try { ov = await api('/overview/' + id); }
  catch { $('#drawerBody').innerHTML = '<p class="result-bad">Could not load shipment.</p>'; return; }

  const s = ov.shipment;
  const sc = ov.screening;
  const comp = sc?.breakdown; // full costing object stored as JSON
  const bk = ov.booking && !ov.booking.error ? ov.booking : null;
  const lc = ov.letterOfCredit && !ov.letterOfCredit.error ? ov.letterOfCredit : null;

  let compHtml = '<p class="muted">Awaiting compliance screening…</p>';
  if (s.status === 'ON_HOLD') {
    compHtml = `<div class="result-bad">ON HOLD — ${esc(s.compliance?.reason || 'blocked by screening')}</div>`;
  } else if (comp && comp.breakdown) {
    const b = comp.breakdown;
    compHtml = `
      <div class="kv"><span>HS ${esc(comp.hsCode)} — ${esc(comp.hsDescription)}</span></div>
      <div class="kv"><span>Duty rate</span><b>${(comp.dutyRate * 100).toFixed(1)}%</b></div>
      <div class="kv"><span>Import VAT rate</span><b>${(comp.vatRate * 100).toFixed(0)}%</b></div>
      <div class="kv"><span>Customs value (CIF)</span><b>${money(b.customsValue, s.currency)}</b></div>
      ${costBar(b, s.currency)}
      <div class="landed-total">${money(comp.landedCost, s.currency)} <span style="font-size:13px;color:var(--muted)">total landed cost</span></div>`;
  }

  let bookHtml = '<p class="muted">Not booked yet.</p>';
  if (bk) {
    const route = typeof bk.route === 'string' ? JSON.parse(bk.route) : bk.route;
    bookHtml = `
      <div class="kv"><span>Carrier</span><b>${esc(bk.carrier)} · ${esc(bk.service_level || bk.serviceLevel || '')}</b></div>
      <div class="kv"><span>ETD → ETA</span><b>${when(bk.etd).split(',')[0]} → ${when(bk.eta).split(',')[0]}</b></div>
      <div class="kv"><span>Freight</span><b>${money(bk.freight_cost ?? bk.freightCost, s.currency)}</b></div>
      <div class="legs" style="margin-top:12px">${(route?.legs || []).map((l) => `
        <div class="leg"><span class="leg-mode">${esc(l.mode)} · ${esc(l.type)}</span><br>${esc(l.from)} → ${esc(l.to)}${l.carrier ? ' · ' + esc(l.carrier) : ''}</div>`).join('')}</div>`;
  }

  const docs = ov.documents || [];
  const docHtml = docs.length
    ? docs.map((d) => `<span class="doc-pill" data-doc='${esc(JSON.stringify(d.payload))}'>▤ ${esc(d.type.replace(/_/g, ' '))} · ${esc(d.doc_number)}</span>`).join('')
    : '<p class="muted">Documents generate automatically once booked.</p>';

  const tl = ov.tracking || [];
  const tlHtml = tl.length ? tl.map((t, i) => `
    <div class="tl">
      <div class="tl-col"><div class="tl-dot"></div>${i < tl.length - 1 ? '<div class="tl-line"></div>' : ''}</div>
      <div class="tl-body"><div class="t">${esc(t.status.replace(/_/g, ' '))}</div>
        <div class="s">${esc(t.description || '')}${t.location ? ' · ' + esc(t.location) : ''} · ${when(t.event_time)}</div></div>
    </div>`).join('') : '<p class="muted">No tracking events yet.</p>';

  const lcHtml = lc ? `
    <div class="kv"><span>LC Number</span><b>${esc(lc.lc_number)}</b></div>
    <div class="kv"><span>Amount</span><b>${money(lc.amount, lc.currency)}</b></div>
    <div class="kv"><span>Issuing bank</span><b>${esc(lc.issuing_bank)}</b></div>
    <div class="kv"><span>Status</span><b>${esc(lc.status)}</b></div>`
    : `<p class="muted">No Letter of Credit issued.</p>`;

  $('#drawerBody').innerHTML = `
    <button class="close" onclick="closeDrawer()">✕</button>
    <h2>${esc(s.reference)}</h2>
    <div class="muted">${esc(s.origin)} → ${esc(s.destination)} · ${esc(s.mode)} · ${esc(s.incoterm)}
      · <span class="st ${s.status}">${esc(s.status.replace(/_/g, ' '))}</span></div>

    <h3>Compliance &amp; Landed Cost</h3>${compHtml}
    <h3>Booking &amp; Route</h3>${bookHtml}
    <h3>Trade Documents</h3>${docHtml}
    <h3>Trade Finance</h3>${lcHtml}
    <div class="row-actions">
      ${!lc ? `<button class="btn-ghost" onclick="issueLC('${s.id}')">Issue Letter of Credit</button>` : ''}
      <button class="btn-ghost" onclick="advance('${s.id}','${esc(s.reference)}')">Add Tracking Checkpoint</button>
    </div>
    <h3>Track &amp; Trace</h3><div class="timeline">${tlHtml}</div>`;

  $$('.doc-pill').forEach((p) => p.addEventListener('click', () => {
    const body = $('#drawerBody');
    const existing = $('#docJson');
    if (existing) existing.remove();
    const pre = document.createElement('pre');
    pre.className = 'json'; pre.id = 'docJson';
    pre.textContent = JSON.stringify(JSON.parse(p.dataset.doc), null, 2);
    p.after(pre);
  }));
}
function closeDrawer() { $('#drawer').classList.remove('open'); $('#drawerBackdrop').classList.remove('open'); }
$('#drawerBackdrop').addEventListener('click', closeDrawer);

async function issueLC(id) {
  try { await api('/finance/lc', { method: 'POST', body: JSON.stringify({ shipmentId: id }) }); openDrawer(id); }
  catch { alert('Could not issue LC'); }
}

// Advance tracking: pushes the next realistic milestone for this shipment.
const CHECKPOINTS = [
  { status: 'DEPARTED_ORIGIN', location: 'Origin port', description: 'Vessel/aircraft departed' },
  { status: 'IN_TRANSIT', location: 'Main leg', description: 'Cargo in transit' },
  { status: 'ARRIVED_DESTINATION', location: 'Destination port', description: 'Arrived at destination hub' },
  { status: 'DELIVERED', location: 'Consignee', description: 'Delivered to consignee' },
];
const advanceState = {};
async function advance(id, reference) {
  const n = advanceState[id] || 0;
  const cp = CHECKPOINTS[Math.min(n, CHECKPOINTS.length - 1)];
  advanceState[id] = n + 1;
  try {
    await api(`/tracking/${id}/checkpoint`, { method: 'POST', body: JSON.stringify({ ...cp, reference }) });
    openDrawer(id);
  } catch { alert('Could not add checkpoint'); }
}

// ---- Trade tools ----------------------------------------------------------
$('#lc_btn').addEventListener('click', async () => {
  const body = {
    goodsValue: +$('#lc_goods').value, freight: +$('#lc_freight').value, insurance: +$('#lc_ins').value,
    hsCode: $('#lc_hs').value, origin: $('#lc_origin').value, destination: $('#lc_dest').value, incoterm: $('#lc_inco').value,
  };
  try {
    const r = await api('/duty-calculator', { method: 'POST', body: JSON.stringify(body) });
    $('#lc_result').innerHTML = `
      <div class="kv"><span>HS ${esc(r.hsCode)} — ${esc(r.hsDescription)}</span></div>
      <div class="kv"><span>Duty rate / VAT</span><b>${(r.dutyRate * 100).toFixed(1)}% / ${(r.vatRate * 100).toFixed(0)}%</b></div>
      ${costBar(r.breakdown, 'USD')}
      <div class="landed-total">${money(r.landedCost)} <span style="font-size:13px;color:var(--muted)">landed cost · ${esc(r.incotermName)}</span></div>`;
  } catch { $('#lc_result').innerHTML = '<div class="result-bad">Calculation failed.</div>'; }
});

$('#sc_btn').addEventListener('click', async () => {
  const body = {
    shipper: { name: $('#sc_shipper').value }, consignee: { name: $('#sc_consignee').value },
    origin: $('#sc_origin').value, destination: $('#sc_dest').value,
  };
  try {
    const r = await api('/screen', { method: 'POST', body: JSON.stringify(body) });
    $('#sc_result').innerHTML = (r.blocked
      ? `<div class="result-bad">✖ BLOCKED — ${esc(r.reason)}</div>`
      : `<div class="result-ok">✓ CLEARED — no denied-party or sanctions match</div>`)
      + `<div class="chips">${r.checks.map((c) => `<div class="chip">${esc(c.role)}: ${c.deniedPartyMatch || c.sanctioned ? '⚠ hit' : 'ok'}</div>`).join('')}</div>`;
  } catch { $('#sc_result').innerHTML = '<div class="result-bad">Screening failed.</div>'; }
});

// ---- Event feed -----------------------------------------------------------
async function loadEvents() {
  let ev = [];
  try { ev = await api('/notifications?limit=60'); } catch { /* ignore */ }
  const feed = $('#eventFeed');
  if (!ev.length) { feed.innerHTML = '<p class="muted">No events yet.</p>'; return; }
  feed.innerHTML = ev.map((e) => `
    <div class="feed-item">
      <span class="ev">${esc(e.event_type)}</span>
      <span class="msg">${esc(e.message)}</span>
      <span class="tm">${when(e.created_at)}</span>
    </div>`).join('');
}

// ---- Portals: human-task desks + saga monitor -----------------------------
async function resolveTask(taskId, decision, actor) {
  let note = null;
  if (decision === 'REJECT') {
    note = prompt('Reason for rejection (optional):') || 'Rejected via portal';
  }
  try {
    await api(`/workflow/tasks/${taskId}/resolve`, {
      method: 'POST', body: JSON.stringify({ decision, note, actor }),
    });
  } catch { alert('Could not submit decision — is the workflow service up?'); return; }
  // Give the saga a moment to progress, then refresh everything.
  setTimeout(() => { loadCustomsDesk(); loadBankDesk(); refreshBadges(); }, 700);
  loadCustomsDesk(); loadBankDesk();
}
window.resolveTask = resolveTask;

async function loadCustomsDesk() {
  let tasks = [];
  try { tasks = await api('/workflow/tasks?role=CUSTOMS&status=OPEN'); } catch { /* ignore */ }
  const host = $('#customsTasks');
  if (!tasks.length) {
    host.innerHTML = `<div class="task-empty">✓ No shipments awaiting customs review. Create the "Compliance hold" example on <b>Create Shipment</b> to generate one.</div>`;
    return;
  }
  host.innerHTML = tasks.map((t) => {
    const d = t.detail || {};
    return `<div class="task-card hold">
      <div class="task-main">
        <div class="task-top"><span class="task-ref">${esc(t.reference)}</span><span class="task-type">REVIEW HOLD</span></div>
        <div class="task-reason">${esc(d.reason || 'Compliance hold')}</div>
        <div class="task-meta">Raised ${when(t.created_at)}</div>
      </div>
      <div class="task-actions">
        <button class="btn-ok" onclick="resolveTask('${t.id}','CLEAR','customs officer')">✓ Clear &amp; resume</button>
        <button class="btn-danger" onclick="resolveTask('${t.id}','REJECT','customs officer')">✕ Reject (cancel)</button>
      </div>
    </div>`;
  }).join('');
}

async function loadBankDesk() {
  let tasks = [];
  try { tasks = await api('/workflow/tasks?role=BANK&status=OPEN'); } catch { /* ignore */ }
  const host = $('#bankTasks');
  if (!tasks.length) {
    host.innerHTML = `<div class="task-empty">✓ No Letters of Credit awaiting approval. Open any shipment and click <b>Issue Letter of Credit</b> to generate one.</div>`;
    return;
  }
  host.innerHTML = tasks.map((t) => {
    const lc = (t.detail || {}).lc || {};
    return `<div class="task-card bank">
      <div class="task-main">
        <div class="task-top"><span class="task-ref">${esc(t.reference)}</span><span class="task-type">LC APPROVAL</span></div>
        <div class="task-reason">${esc(lc.lcNumber || 'Letter of Credit')} · ${money(lc.amount, lc.currency)}</div>
        <div class="task-meta">Applied ${when(t.created_at)} · governed by UCP 600</div>
      </div>
      <div class="task-actions">
        <button class="btn-ok" onclick="resolveTask('${t.id}','APPROVE','issuing bank')">✓ Approve LC</button>
        <button class="btn-danger" onclick="resolveTask('${t.id}','REJECT','issuing bank')">✕ Reject</button>
      </div>
    </div>`;
  }).join('');
}

const SAGA_STEPS = [
  ['created', 'Created'], ['screening', 'Compliance'], ['booking', 'Booking'],
  ['documentation', 'Documents'], ['finance', 'Finance'], ['tracking', 'Tracking'],
];
function stepClass(v) {
  if (!v) return 'idle';
  if (['DONE', 'CLEARED', 'ACTIVE', 'DELIVERED'].includes(v)) return 'done';
  if (['HELD', 'REJECTED'].includes(v)) return 'bad';
  return 'run'; // RUNNING / PENDING / IN_TRANSIT
}
async function loadSagaBoard() {
  let sagas = [];
  try { sagas = await api('/workflow/sagas'); } catch { /* ignore */ }
  $('#sagaLegend').innerHTML = `
    <span><i class="sl done"></i>done / cleared</span>
    <span><i class="sl run"></i>running / waiting</span>
    <span><i class="sl bad"></i>held / rejected</span>
    <span><i class="sl idle"></i>not started</span>`;
  const board = $('#sagaBoard');
  if (!sagas.length) { board.innerHTML = '<p class="muted">No sagas yet.</p>'; return; }
  const stateBadge = (s) => `<span class="saga-state ${s.toLowerCase()}">${esc(s)}</span>`;
  board.innerHTML = sagas.map((sg) => {
    const steps = sg.steps || {};
    const row = SAGA_STEPS.map(([k, label], i) => {
      const cls = stepClass(steps[k]);
      return `<div class="sstep ${cls}" title="${label}: ${esc(steps[k] || '—')}">
        <div class="sdot"></div><span>${label}</span></div>${i < SAGA_STEPS.length - 1 ? '<div class="sline ' + cls + '"></div>' : ''}`;
    }).join('');
    return `<div class="saga-row" data-id="${sg.shipment_id}">
      <div class="saga-head"><b>${esc(sg.reference || '')}</b> ${stateBadge(sg.state)}
        <span class="muted">${esc(sg.origin || '')} → ${esc(sg.destination || '')}</span></div>
      <div class="saga-track">${row}</div>
    </div>`;
  }).join('');
  $$('#sagaBoard .saga-row').forEach((r) => r.addEventListener('click', () => openDrawer(r.dataset.id)));
}

// Live portal badges (open-task counts) in the sidebar.
async function refreshBadges() {
  let stats = null;
  try { stats = await api('/workflow/stats'); } catch { return; }
  const c = (stats.openByRole && stats.openByRole.CUSTOMS) || 0;
  const b = (stats.openByRole && stats.openByRole.BANK) || 0;
  const setBadge = (el, n) => { if (!el) return; el.textContent = n ? n : ''; el.style.display = n ? 'inline-flex' : 'none'; };
  setBadge($('#badgeCustoms'), c);
  setBadge($('#badgeBank'), b);
}

// ---- Supply-chain KPI Control Tower ---------------------------------------
function haversine(a, b) {
  if (!a || !b) return null;
  const R = 6371, rad = (d) => d * Math.PI / 180;
  const dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]);
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const CO2_FACTOR = { OCEAN: 8, AIR: 500, ROAD: 62, RAIL: 22 }; // g per tonne-km

function barsPct(data) { // data:[{label,value(0-100)}]
  if (!data.length) return '<p class="muted">No data yet.</p>';
  return data.map((d) => `
    <div class="bar-row"><div class="bar-label" title="${esc(d.label)}">${esc(d.label)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(2, d.value).toFixed(0)}%"></div></div>
      <div class="bar-val">${d.display != null ? esc(d.display) : d.value.toFixed(0) + '%'}</div></div>`).join('');
}

async function loadControlTower() {
  let ships = [];
  try { ships = await api('/shipments'); } catch { /* ignore */ }
  const ovs = await Promise.all(ships.map((s) => api('/overview/' + s.id).catch(() => null)));
  const ovById = {}; ovs.forEach((o) => { if (o && o.shipment) ovById[o.shipment.id] = o; });

  let tradeValue = 0, costToServeSum = 0, costToServeN = 0, co2kg = 0, leadSum = 0, leadN = 0, transitValue = 0;
  let delivered = 0, held = 0, perfect = 0, terminal = 0, lcPending = 0;
  const laneOn = {}, co2Mode = {}, costByHs = {}, statusCount = {};
  for (const s of ships) {
    tradeValue += s.goodsValue || 0;
    statusCount[s.status] = (statusCount[s.status] || 0) + 1;
    if (['IN_TRANSIT', 'BOOKED', 'DOCUMENTS_READY'].includes(s.status)) transitValue += s.goodsValue || 0;
    const lane = `${s.origin} → ${s.destination}`;
    const ov = ovById[s.id] || {};
    // CO2 by distance + mode
    const o = geocode(s.origin), d = geocode(s.destination), dist = haversine(o, d);
    const tonnes = (s.weightKg ? s.weightKg / 1000 : 20) || 20;
    if (dist) { const g = dist * tonnes * (CO2_FACTOR[s.mode] || 60); co2kg += g / 1000; co2Mode[s.mode] = (co2Mode[s.mode] || 0) + g / 1e6; }
    // lead time from booking etd->eta
    const bk = ov.booking && !ov.booking.error ? ov.booking : null;
    if (bk && (bk.etd || bk.etd) && bk.eta) { const days = (new Date(bk.eta) - new Date(bk.etd)) / 86400000; if (days > 0 && days < 120) { leadSum += days; leadN++; } }
    // cost-to-serve
    const comp = ov.screening && ov.screening.breakdown;
    if (comp && comp.breakdown && s.goodsValue > 1000) {
      const b = comp.breakdown;
      const serve = (b.freight || 0) + (b.insurance || 0) + (b.duty || 0) + (b.importVat || 0) + (b.brokerageFee || 0);
      costToServeSum += serve / s.goodsValue * 100; costToServeN++;
      const hs = comp.hsDescription || comp.hsCode || 'Other';
      costByHs[hs] = costByHs[hs] || { s: 0, n: 0 }; costByHs[hs].s += serve / s.goodsValue * 100; costByHs[hs].n++;
    }
    // OTIF / perfect order
    if (s.status === 'DELIVERED' || s.status === 'ON_HOLD') {
      terminal++;
      laneOn[lane] = laneOn[lane] || { ok: 0, tot: 0 };
      laneOn[lane].tot++;
      if (s.status === 'DELIVERED') { delivered++; laneOn[lane].ok++; if ((ov.documents || []).length >= 3) perfect++; }
      if (s.status === 'ON_HOLD') held++;
    }
    if (ov.letterOfCredit && !ov.letterOfCredit.error && /PENDING/i.test(ov.letterOfCredit.status || '')) lcPending++;
  }
  const otif = terminal ? (delivered / terminal * 100) : 0;
  const perfectRate = terminal ? (perfect / terminal * 100) : 0;
  const avgLead = leadN ? (leadSum / leadN) : 0;
  const costToServe = costToServeN ? (costToServeSum / costToServeN) : 0;
  const c2c = avgLead ? Math.round(avgLead + 30) : 0; // model: transit + 30d financing
  const exceptions = held + lcPending;

  const kpis = [
    { num: otif.toFixed(0) + '%', lbl: 'OTIF (on-time in-full)', cls: otif >= 80 ? 'ok' : 'warn' },
    { num: perfectRate.toFixed(0) + '%', lbl: 'Perfect order rate', cls: 'accent' },
    { num: avgLead ? avgLead.toFixed(1) + 'd' : '—', lbl: 'Avg order cycle time' },
    { num: c2c ? c2c + 'd' : '—', lbl: 'Cash-to-cash (model)' },
    { num: costToServe ? costToServe.toFixed(1) + '%' : '—', lbl: 'Cost-to-serve' },
    { num: co2kg >= 1000 ? (co2kg / 1000).toFixed(1) + 't' : Math.round(co2kg) + 'kg', lbl: 'CO₂ footprint', cls: 'ok' },
    { num: money(transitValue), lbl: 'In-transit value at risk' },
    { num: money(tradeValue), lbl: 'Trade value managed', cls: 'accent' },
    { num: ships.length, lbl: 'Orders' },
    { num: exceptions, lbl: 'Open exceptions', cls: exceptions ? 'warn' : '' },
  ];
  $('#towerKpis').innerHTML = kpis.map((k) => `<div class="kpi"><div class="kpi-num ${k.cls || ''}">${esc(String(k.num))}</div><div class="kpi-lbl">${esc(k.lbl)}</div></div>`).join('');

  // SCOR strip
  const scor = [
    ['PLAN', 'Demand &amp; order intake, lane planning', 'Order Management · Control Tower'],
    ['SOURCE', 'Customs clearance, duty &amp; landed cost, trade finance', 'Customs &amp; Cost · Trade Finance'],
    ['MAKE', 'Consolidation &amp; trade documentation', 'Documentation'],
    ['DELIVER', 'Multimodal routing &amp; track-and-trace', 'Transportation · Visibility'],
    ['RETURN', 'Exception handling, holds &amp; reversals', 'Customs Desk · Control Tower'],
  ];
  $('#scorStrip').innerHTML = scor.map(([k, d, m]) => `<div class="scor-card"><div class="scor-k">${k}</div><div class="scor-d">${d}</div><div class="scor-m">${m}</div></div>`).join('<div class="scor-sep">›</div>');

  $('#towerOtif').innerHTML = barsPct(Object.entries(laneOn).filter(([, v]) => v.tot).sort((a, b) => b[1].tot - a[1].tot).slice(0, 6)
    .map(([label, v]) => ({ label, value: v.ok / v.tot * 100 })));
  $('#towerCost').innerHTML = barsPct(Object.entries(costByHs).map(([label, v]) => ({ label, value: v.s / v.n }))
    .sort((a, b) => b.value - a.value).slice(0, 6).map((d) => ({ ...d, display: d.value.toFixed(1) + '%' })));
  $('#towerCo2').innerHTML = barsPct(Object.entries(co2Mode).sort((a, b) => b[1] - a[1])
    .map(([label, v]) => ({ label, value: v, display: v.toFixed(1) + ' t' })).map((d, _, arr) => ({ ...d, value: d.value / Math.max(...arr.map((x) => x.value)) * 100, display: d.display })));
  const SORDER = ['SCREENING', 'COMPLIANCE_CLEARED', 'BOOKED', 'DOCUMENTS_READY', 'IN_TRANSIT', 'DELIVERED', 'ON_HOLD'];
  const smax = Math.max(1, ...Object.values(statusCount));
  $('#towerStatus').innerHTML = barsPct(SORDER.filter((s) => statusCount[s]).map((s) => ({ label: s.replace(/_/g, ' '), value: statusCount[s] / smax * 100, display: String(statusCount[s]) })));

  // open exceptions
  let tasks = [];
  try { tasks = await api('/workflow/tasks?status=OPEN'); } catch { /* ignore */ }
  const host = $('#towerExceptions');
  if (!tasks.length) { host.innerHTML = `<div class="task-empty">✓ No open exceptions — the supply chain is running clean.</div>`; return; }
  host.innerHTML = tasks.map((t) => {
    const cust = t.role === 'CUSTOMS';
    const d = t.detail || {};
    const sub = cust ? (d.reason || 'Compliance hold') : ((d.lc && d.lc.lcNumber) || 'Letter of Credit');
    return `<div class="task-card ${cust ? 'hold' : 'bank'}" data-id="${t.shipment_id}">
      <div class="task-main"><div class="task-top"><span class="task-ref">${esc(t.reference)}</span>
        <span class="task-type">${cust ? 'CUSTOMS EXCEPTION' : 'FINANCE — LC APPROVAL'}</span></div>
        <div class="task-reason">${esc(sub)}</div>
        <div class="task-meta">Raised ${when(t.created_at)} · route to ${cust ? 'Customs Desk' : 'Trade Finance'}</div></div>
      <div class="task-actions"><button class="btn-ghost" onclick="openDrawer('${t.shipment_id}')">Open order →</button></div>
    </div>`;
  }).join('');
  $$('#towerExceptions .task-card').forEach((c) => c.addEventListener('click', (e) => { if (!e.target.closest('button')) openDrawer(c.dataset.id); }));
}

// ---- Multimodal Route Optimizer -------------------------------------------
const OPT_MODES = {
  OCEAN: { cost: 0.016, speed: 520, co2: 8, rel: 0.86 },
  RAIL: { cost: 0.05, speed: 720, co2: 22, rel: 0.90 },
  ROAD: { cost: 0.13, speed: 820, co2: 62, rel: 0.88 },
  AIR: { cost: 0.95, speed: 5200, co2: 500, rel: 0.95 },
};
function optLeg(mode, km) { const mm = OPT_MODES[mode]; return { mode, km, cost: km * mm.cost, days: km / mm.speed, co2: km * mm.co2 / 1000, rel: mm.rel }; }
function optRoute(name, desc, legs, handlingDays, tonnes) {
  const km = legs.reduce((a, l) => a + l.km, 0);
  const cost = legs.reduce((a, l) => a + l.cost * tonnes, 0) + legs.length * 140; // handling fees
  const days = legs.reduce((a, l) => a + l.days, 0) + handlingDays;
  const co2 = legs.reduce((a, l) => a + l.co2 * tonnes, 0);
  const rel = legs.reduce((a, l) => a * l.rel, 1) * 100;
  return { name, desc, legs, km, cost, days, co2, rel };
}
function buildRoutes(main, tonnes) {
  const R = [];
  R.push(optRoute('All-water (Ocean)', 'Road → Ocean → Road', [optLeg('ROAD', 140), optLeg('OCEAN', main), optLeg('ROAD', 140)], 3, tonnes));
  R.push(optRoute('Ocean + Rail inland', 'Road → Ocean → Rail → Road', [optLeg('ROAD', 90), optLeg('OCEAN', main * 0.82), optLeg('RAIL', main * 0.18), optLeg('ROAD', 70)], 3, tonnes));
  R.push(optRoute('Rail land-bridge', 'Road → Rail → Road', [optLeg('ROAD', 120), optLeg('RAIL', main), optLeg('ROAD', 120)], 2, tonnes));
  R.push(optRoute('Sea-Air hybrid', 'Road → Ocean → Air → Road', [optLeg('ROAD', 90), optLeg('OCEAN', main * 0.5), optLeg('AIR', main * 0.5), optLeg('ROAD', 90)], 2, tonnes));
  R.push(optRoute('Air express', 'Road → Air → Road', [optLeg('ROAD', 90), optLeg('AIR', main), optLeg('ROAD', 90)], 1, tonnes));
  return R;
}
function scoreRoutes(routes, w) {
  const tot = w.cost + w.time + w.co2 + w.rel || 1;
  const W = { cost: w.cost / tot, time: w.time / tot, co2: w.co2 / tot, rel: w.rel / tot };
  const rng = (key) => { const vs = routes.map((r) => r[key]); return [Math.min(...vs), Math.max(...vs)]; };
  const [cmin, cmax] = rng('cost'), [tmin, tmax] = rng('days'), [gmin, gmax] = rng('co2'), [rmin, rmax] = rng('rel');
  const nLow = (v, mn, mx) => mx === mn ? 1 : (mx - v) / (mx - mn);   // lower better
  const nHigh = (v, mn, mx) => mx === mn ? 1 : (v - mn) / (mx - mn); // higher better
  routes.forEach((r) => {
    r.sCost = nLow(r.cost, cmin, cmax); r.sTime = nLow(r.days, tmin, tmax);
    r.sCo2 = nLow(r.co2, gmin, gmax); r.sRel = nHigh(r.rel, rmin, rmax);
    r.score = (W.cost * r.sCost + W.time * r.sTime + W.co2 * r.sCo2 + W.rel * r.sRel) * 100;
  });
  // Pareto flag (not dominated on all 4 of cost,time,co2 low & rel high)
  routes.forEach((r) => {
    r.pareto = !routes.some((o) => o !== r && o.cost <= r.cost && o.days <= r.days && o.co2 <= r.co2 && o.rel >= r.rel &&
      (o.cost < r.cost || o.days < r.days || o.co2 < r.co2 || o.rel > r.rel));
  });
  return routes.sort((a, b) => b.score - a.score);
}
let _optInit = false;
function initOptimizer() {
  if (_optInit) return; _optInit = true;
  const sync = () => {
    ['Cost', 'Time', 'Co2', 'Rel'].forEach((k) => { const el = $('#w' + k); if (el) $('#w' + k + 'V').textContent = el.value + '%'; });
  };
  ['wCost', 'wTime', 'wCo2', 'wRel'].forEach((id) => { const el = $('#' + id); if (el) el.addEventListener('input', sync); });
  const btn = $('#opt_btn'); if (btn) btn.addEventListener('click', runOptimizer);
  sync();
}
function runOptimizer() {
  const o = geocode($('#opt_origin').value), d = geocode($('#opt_dest').value);
  const main = haversine(o, d) || 9000;
  const tonnes = Math.max(0.1, +$('#opt_tons').value || 20);
  const w = { cost: +$('#wCost').value, time: +$('#wTime').value, co2: +$('#wCo2').value, rel: +$('#wRel').value };
  const routes = scoreRoutes(buildRoutes(main, tonnes), w);
  const mx = { cost: Math.max(...routes.map((r) => r.cost)), days: Math.max(...routes.map((r) => r.days)), co2: Math.max(...routes.map((r) => r.co2)) };
  const metric = (label, val, disp, frac, good) => `
    <div class="om"><div class="om-top"><span>${label}</span><b>${disp}</b></div>
      <div class="om-track"><div class="om-fill ${good || ''}" style="width:${Math.max(3, frac * 100).toFixed(0)}%"></div></div></div>`;
  $('#opt_result').classList.remove('card');
  $('#opt_result').innerHTML = `<div class="opt-head muted">${routes.length} multimodal options over ~${Math.round(main).toLocaleString()} km · ${tonnes} t · ranked by your priorities</div>` +
    routes.map((r, i) => `
    <div class="route-card ${i === 0 ? 'best' : ''}">
      <div class="route-main">
        <div class="route-h">
          <span class="route-name">${esc(r.name)}</span>
          ${i === 0 ? '<span class="route-badge">★ RECOMMENDED</span>' : ''}
          ${r.pareto && i !== 0 ? '<span class="route-pareto">Pareto-optimal</span>' : ''}
        </div>
        <div class="route-desc">${esc(r.desc)}</div>
        <div class="route-metrics">
          ${metric('Cost', r.cost, money(r.cost), 1 - r.cost / mx.cost + 0.08, r.cost === Math.min(...routes.map((x) => x.cost)) ? 'g' : '')}
          ${metric('Transit', r.days, r.days.toFixed(1) + ' d', 1 - r.days / mx.days + 0.08, '')}
          ${metric('CO₂', r.co2, (r.co2 / 1000).toFixed(1) + ' t', 1 - r.co2 / mx.co2 + 0.08, r.co2 === Math.min(...routes.map((x) => x.co2)) ? 'g' : '')}
          ${metric('Reliability', r.rel, r.rel.toFixed(0) + '%', r.rel / 100, 'g')}
        </div>
      </div>
      <div class="route-score"><div class="rs-num">${r.score.toFixed(0)}</div><div class="rs-lbl">match score</div></div>
    </div>`).join('');
}

// ---- Supply-chain planning modules -----------------------------------------
// Global Sourcing · Inventory Planner · Bullwhip Simulator · Supplier Risk ·
// Tariff & FX Shock. All maths runs on visible formulas + editable inputs; duty
// and VAT rates come live from the Compliance service; freight reuses the Route
// Optimizer cost model; mode lead times reuse the Crisis Room assumptions.
const SCM_CONT = { US: 'NA', MX: 'NA', CA: 'NA', DE: 'EU', NL: 'EU', FR: 'EU', GB: 'EU', IT: 'EU', ES: 'EU', BE: 'EU', PL: 'EU', RU: 'EU', CN: 'AS', VN: 'AS', IN: 'AS', JP: 'AS', KR: 'AS', SG: 'AS', AE: 'AS', BR: 'SA', AU: 'OC' };
const SCM_XY = { monterrey: [25.69, -100.32], veracruz: [19.17, -96.13] };
const SCM_NAME = { CN: 'China', VN: 'Vietnam', IN: 'India', MX: 'Mexico', JP: 'Japan', DE: 'Germany', US: 'USA', BR: 'Brazil', FR: 'France', RU: 'Russia', GB: 'UK', KR: 'Korea', NL: 'Netherlands' };
const scmCC = (l) => { const t = String(l || '').trim().split(/\s+/)[0]; return /^[A-Z]{2}$/.test(t) ? t : null; };
const scmGeo = (l) => SCM_XY[fcrCity(l).toLowerCase()] || geocode(l);
const scmName = (cc) => SCM_NAME[cc] || cc;
const money2 = (n) => (n == null || isNaN(n) ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n));
const scmPct = (v, d = 1) => (v * 100).toFixed(d) + '%';

// Minimal SVG line chart: series = [{name, color, data:[y...], dash}]
function svgLines(series, opts = {}) {
  const W = 920, H = opts.h || 260, P = { l: 54, r: 14, t: 12, b: 28 };
  const n = Math.max(...series.map((s) => s.data.length));
  const all = series.flatMap((s) => s.data).filter((v) => isFinite(v));
  const mn = opts.min != null ? opts.min : Math.min(0, ...all);
  const mx = (Math.max(...all) - mn) * 1.08 + mn || 1;
  const x = (i) => P.l + (W - P.l - P.r) * i / Math.max(1, n - 1);
  const y = (v) => P.t + (H - P.t - P.b) * (1 - (v - mn) / ((mx - mn) || 1));
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = mn + (mx - mn) * k / 4;
    g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="sg-grid"/><text x="${P.l - 6}" y="${y(v) + 4}" class="sg-lbl" text-anchor="end">${Math.round(v).toLocaleString()}</text>`;
  }
  const step = Math.max(1, Math.ceil(n / 12));
  for (let i = 0; i < n; i += step) g += `<text x="${x(i)}" y="${H - 8}" class="sg-lbl" text-anchor="middle">${opts.xlab ? opts.xlab(i) : i}</text>`;
  const paths = series.map((s) => `<polyline fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} points="${s.data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="scm-svg">${g}${paths}</svg>
    <div class="scm-legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

// ---------- Module 4: Supplier Risk Scorecard ----------
const RISK = {
  factors: [
    { k: 'geo', name: 'Geopolitical / trade policy', w: 25 },
    { k: 'fx', name: 'Currency volatility', w: 15 },
    { k: 'port', name: 'Port & logistics performance', w: 20 },
    { k: 'dis', name: 'Natural-disaster exposure', w: 15 },
    { k: 'single', name: 'Single-source dependency', w: 15 },
    { k: 'live', name: 'Customs hold rate (live)', w: 10, live: true },
  ],
  countries: ['CN', 'VN', 'IN', 'MX'],
  r: {
    CN: { geo: 4, fx: 2, port: 3, dis: 3, single: 4 },
    VN: { geo: 2, fx: 3, port: 3, dis: 4, single: 3 },
    IN: { geo: 2, fx: 3, port: 3, dis: 3, single: 2 },
    MX: { geo: 2, fx: 3, port: 2, dis: 2, single: 2 },
  },
  live: {}, loaded: false,
};
async function riskLoadLive() {
  let ships = [];
  try { ships = await api('/shipments'); } catch { return; }
  const by = {};
  ships.forEach((s) => {
    const cc = scmCC(s.origin); if (!cc) return;
    by[cc] = by[cc] || { n: 0, held: 0 };
    by[cc].n++;
    if (s.status === 'ON_HOLD' || s.status === 'CANCELLED' || (s.compliance && /HOLD|REJECT/.test(s.compliance.result || ''))) by[cc].held++;
  });
  RISK.live = {};
  Object.entries(by).forEach(([cc, v]) => { const rate = v.held / v.n; RISK.live[cc] = { n: v.n, held: v.held, rate, rating: Math.round((1 + 4 * Math.min(1, rate / 0.4)) * 10) / 10 }; });
  RISK.loaded = true;
}
function riskRating(cc, f) {
  if (f.live) return RISK.live[cc] ? RISK.live[cc].rating : 3;
  return (RISK.r[cc] && RISK.r[cc][f.k]) || 3;
}
function riskScores() {
  const tw = RISK.factors.reduce((a, f) => a + +f.w, 0) || 1;
  const out = {};
  RISK.countries.forEach((cc) => {
    let s = 0, top = null;
    RISK.factors.forEach((f) => { const c = +f.w * (riskRating(cc, f) - 1) / 4; s += c; if (!top || c > top.c) top = { c, name: f.name }; });
    const score = s / tw * 100;
    out[cc] = { score, level: score < 35 ? 'Low' : score < 60 ? 'Medium' : 'High', top: top && top.c > 0 ? top.name : '—' };
  });
  return out;
}
const riskColor = (r) => ['#d1fae5', '#ecfccb', '#fef3c7', '#fed7aa', '#fecaca'][Math.max(0, Math.min(4, Math.round(r) - 1))];
function riskRender() {
  const S = riskScores();
  $('#risk_table').innerHTML = `<thead><tr><th>Risk factor</th><th>Weight</th>${RISK.countries.map((cc) => `<th>${scmName(cc)}</th>`).join('')}</tr></thead>
    <tbody>${RISK.factors.map((f, i) => `<tr><th>${esc(f.name)}${f.live ? ' <span class="scm-live">LIVE</span>' : ''}</th>
      <td><input type="number" class="fa-in rk-w" data-i="${i}" value="${f.w}" min="0" step="5" /></td>
      ${RISK.countries.map((cc) => {
        const r = riskRating(cc, f);
        if (f.live) { const L = RISK.live[cc]; return `<td class="rk-cell rk-live" style="background:${riskColor(r)}" title="${L ? `${L.held} of ${L.n} orders held/rejected` : 'no orders from this country yet — neutral 3'}">${r}<small>${L ? scmPct(L.rate, 0) + ` of ${L.n}` : 'no data'}</small></td>`; }
        return `<td class="rk-cell" style="background:${riskColor(r)}" data-cc="${cc}" data-k="${f.k}" title="Click to change (1 = low risk, 5 = high)">${r}</td>`;
      }).join('')}</tr>`).join('')}
      <tr class="rk-total"><th>Weighted risk score (0–100)</th><td></td>${RISK.countries.map((cc) => `<td><b>${S[cc].score.toFixed(0)}</b><span class="rk-lvl ${S[cc].level.toLowerCase()}">${S[cc].level}</span></td>`).join('')}</tr></tbody>`;
  const ranked = [...RISK.countries].sort((a, b) => S[a].score - S[b].score);
  $('#risk_rank').innerHTML = ranked.map((cc, i) => `<div class="rk-card ${S[cc].level.toLowerCase()}"><div class="rk-pos">#${i + 1}</div><div class="rk-name">${scmName(cc)}</div>
    <div class="rk-score">${S[cc].score.toFixed(0)}<span>/100</span></div><div class="rk-l">${S[cc].level} risk</div><div class="rk-drv">Biggest driver: ${esc(S[cc].top)}</div></div>`).join('');
  $$('#risk_table .rk-cell[data-k]').forEach((td) => td.addEventListener('click', () => {
    const { cc, k } = td.dataset; RISK.r[cc][k] = (RISK.r[cc][k] % 5) + 1; riskRender();
  }));
  $$('#risk_table .rk-w').forEach((el) => el.addEventListener('change', () => { RISK.factors[+el.dataset.i].w = Math.max(0, +el.value || 0); riskRender(); }));
}
async function riskInit() { await riskLoadLive(); riskRender(); }

// ---------- Module 1: Global Sourcing Decision ----------
const SRC = {
  ready: false, dutyCache: {},
  sup: [
    { cc: 'CN', port: 'CN Shanghai', price: 40, mode: 'OCEAN' },
    { cc: 'VN', port: 'VN Haiphong', price: 45, mode: 'OCEAN' },
    { cc: 'IN', port: 'IN Chennai', price: 44, mode: 'OCEAN' },
    { cc: 'MX', port: 'MX Monterrey', price: 50, mode: 'ROAD' },
  ],
};
function scmFreight(mode, from, to, tonnes) {
  const dist = haversine(scmGeo(from), scmGeo(to));
  if (!dist) return { feasible: false, reason: 'location not in gazetteer' };
  const ca = SCM_CONT[scmCC(from)], cb = SCM_CONT[scmCC(to)];
  const eurasia = (ca === 'AS' && cb === 'EU') || (ca === 'EU' && cb === 'AS');
  if (mode === 'ROAD' && ca !== cb) return { feasible: false, reason: 'no road link on this lane' };
  if (mode === 'RAIL' && ca !== cb && !eurasia) return { feasible: false, reason: 'no rail link on this lane' };
  let r;
  if (mode === 'OCEAN') r = optRoute('Sea', '', [optLeg('ROAD', 140), optLeg('OCEAN', dist), optLeg('ROAD', 140)], 3, tonnes);
  else if (mode === 'AIR') r = optRoute('Air', '', [optLeg('ROAD', 90), optLeg('AIR', dist), optLeg('ROAD', 90)], 1, tonnes);
  else if (mode === 'RAIL') r = optRoute('Rail', '', [optLeg('ROAD', 120), optLeg('RAIL', dist), optLeg('ROAD', 120)], 2, tonnes);
  else r = optRoute('Road', '', [optLeg('ROAD', dist * 1.2)], 1, tonnes);
  return { feasible: true, dist, cost: r.cost, days: r.days, co2: r.co2 };
}
async function scmDutyRates(hs, origin, dest) {
  const key = `${hs}|${origin}|${dest}`;
  if (!SRC.dutyCache[key]) {
    SRC.dutyCache[key] = api('/duty-calculator', { method: 'POST', body: JSON.stringify({ goodsValue: 10000, freight: 0, insurance: 0, hsCode: hs, origin, destination: dest }) })
      .catch(() => { delete SRC.dutyCache[key]; throw new Error('duty'); });
  }
  const r = await SRC.dutyCache[key];
  return { dutyRate: r.dutyRate, vatRate: r.vatRate };
}
function srcParams() {
  return {
    hs: $('#src_hs').value || '8708.29', dest: $('#src_dest').value, qty: Math.max(1, +$('#src_qty').value || 1),
    wt: Math.max(0.01, +$('#src_wt').value || 1), n: Math.max(1, Math.round(+$('#src_n').value || 1)),
    carry: (+$('#src_carry').value || 0) / 100, prem: (+$('#src_prem').value || 0) / 100,
  };
}
// shock = { tariff: {cc: pct}, fx: {cc: pct} }
async function srcCompute(shock) {
  const p = srcParams(), risk = riskScores();
  const lot = p.qty / p.n, tonnes = lot * p.wt / 1000;
  const rows = await Promise.all(SRC.sup.map(async (s) => {
    const tar = (shock && shock.tariff[s.cc]) || 0, fx = (shock && shock.fx[s.cc]) || 0;
    const price = s.price * (1 + fx / 100);
    const fr = scmFreight(s.mode, s.port, p.dest, tonnes);
    if (!fr.feasible) return { ...s, price, feasible: false, reason: fr.reason };
    let rates;
    try { rates = await scmDutyRates(p.hs, s.port, p.dest); } catch { return { ...s, price, feasible: false, reason: 'Compliance service unavailable' }; }
    const dutyRate = Math.max(0, rates.dutyRate + tar / 100);
    const goods = price * lot, ins = goods * 0.003;
    const customs = goods + fr.cost + ins;
    const duty = customs * dutyRate, vat = (customs + duty) * rates.vatRate, brok = Math.max(45, customs * 0.003);
    const c = { purchase: goods * p.n, freight: fr.cost * p.n, duty: duty * p.n, vat: vat * p.n, other: (ins + brok) * p.n };
    c.transit = c.purchase * p.carry * fr.days / 365;
    const rs = risk[s.cc] ? risk[s.cc].score : 50;
    c.risk = c.purchase * p.prem * rs / 100;
    const landed = c.purchase + c.freight + c.duty + c.vat + c.other + c.transit;
    return { ...s, price, feasible: true, fr, dutyRate, vatRate: rates.vatRate, c, landed, adj: landed + c.risk, unit: (landed + c.risk) / p.qty, rs, level: risk[s.cc] ? risk[s.cc].level : '—', co2: fr.co2 * p.n };
  }));
  const ok = rows.filter((r) => r.feasible);
  const best = ok.length ? ok.reduce((a, b) => (b.adj < a.adj ? b : a)) : null;
  const cheapest = ok.length ? ok.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  return { p, rows, best, cheapest };
}
function srcSupTable() {
  $('#src_sup').innerHTML = `<tr><th>Country</th><th>Ship from</th><th>Unit price (USD)</th><th>Mode</th></tr>` + SRC.sup.map((s, i) => `<tr>
    <td><b>${scmName(s.cc)}</b></td><td>${esc(fcrCity(s.port))}</td>
    <td><input type="number" class="fa-in src-price" data-i="${i}" value="${s.price}" min="0" step="0.5" /></td>
    <td><select class="src-mode" data-i="${i}">${['OCEAN', 'RAIL', 'ROAD', 'AIR'].map((m) => `<option value="${m}" ${s.mode === m ? 'selected' : ''}>${m === 'OCEAN' ? 'Sea' : m[0] + m.slice(1).toLowerCase()}</option>`).join('')}</select></td></tr>`).join('');
  $$('#src_sup .src-price').forEach((el) => el.addEventListener('change', () => { SRC.sup[+el.dataset.i].price = Math.max(0, +el.value || 0); srcRun(); }));
  $$('#src_sup .src-mode').forEach((el) => el.addEventListener('change', () => { SRC.sup[+el.dataset.i].mode = el.value; srcRun(); }));
}
async function srcRun() {
  $('#src_out').innerHTML = '<p class="muted">Calculating with the Compliance duty engine…</p>';
  const R = await srcCompute(null);
  const { p, rows, best, cheapest } = R;
  if (!best) { $('#src_out').innerHTML = '<div class="result-bad">No feasible supplier on this lane — change the modes.</div>'; return; }
  const ok = rows.filter((r) => r.feasible);
  const COMP = [['purchase', 'Purchase', '#1e3a8a'], ['freight', 'Freight', '#0891b2'], ['duty', 'Duty', '#2563eb'], ['vat', 'Import VAT', '#93c5fd'], ['other', 'Insurance + brokerage', '#94a3b8'], ['transit', 'In-transit inventory', '#059669'], ['risk', 'Risk premium', '#dc2626']];
  const maxAdj = Math.max(...ok.map((r) => r.adj));
  const cell = (r, v) => `<td class="${best === r ? 'rc' : ''}">${v}</td>`;
  const line = (lbl, fn) => `<tr><th>${lbl}</th>${rows.map((r) => (r.feasible ? cell(r, fn(r)) : `<td class="muted-cell">—</td>`)).join('')}</tr>`;
  const savings = cheapest !== best ? cheapest.adj - best.adj : null;
  $('#src_out').innerHTML = `
    <div class="section-title">Result</div>
    <div class="fcr-rec"><div class="rec-k">★ Sourcing recommendation</div>
      <div class="rec-h">Source from <b>${scmName(best.cc)}</b> — risk-adjusted landed cost <b>${money2(best.unit)}/unit</b> (${money(best.adj)} per year for ${p.qty.toLocaleString()} units to ${esc(fcrCity(p.dest))}).
      ${cheapest !== best ? `Note that <b>${scmName(cheapest.cc)}</b> has the lowest unit price (${money2(cheapest.price)}) but costs ${money(savings)} more per year once freight, duty, inventory and risk are counted — the classic <i>total landed cost</i> lesson.` : `It also has the lowest unit price, and stays cheapest after freight, duty, inventory and risk.`}</div>
      <ul class="rec-why">${ok.filter((r) => r !== best).map((r) => `<li><b>${scmName(r.cc)}</b>: ${money(r.adj - best.adj)}/yr more (${money2(r.unit)}/unit).</li>`).join('')}
      ${rows.filter((r) => !r.feasible).map((r) => `<li><b>${scmName(r.cc)}</b>: excluded — ${esc(r.reason)}.</li>`).join('')}</ul></div>
    <div class="card scm-gap"><div class="fcr-tbl-wrap"><table class="fcr-tbl">
      <thead><tr><th>Annual figures</th>${rows.map((r) => `<th class="${best === r ? 'rc' : ''}">${scmName(r.cc)}${best === r ? ' ★' : ''}</th>`).join('')}</tr></thead><tbody>
      ${line('Route', (r) => `${r.mode === 'OCEAN' ? 'Sea' : r.mode[0] + r.mode.slice(1).toLowerCase()} · ${Math.round(r.fr.dist).toLocaleString()} km`)}
      ${line('Lead time', (r) => `${r.fr.days.toFixed(1)} days`)}
      ${line('Purchase cost', (r) => money(r.c.purchase))}
      ${line('Freight', (r) => money(r.c.freight))}
      ${line('Duty (rate)', (r) => `${money(r.c.duty)} <small>${scmPct(r.dutyRate)}</small>`)}
      ${line('Import VAT (rate)', (r) => `${money(r.c.vat)} <small>${scmPct(r.vatRate, 0)}</small>`)}
      ${line('Insurance + brokerage', (r) => money(r.c.other))}
      ${line('In-transit inventory', (r) => money(r.c.transit))}
      ${line('Total landed cost', (r) => `<b>${money(r.landed)}</b>`)}
      ${line('Risk score → premium', (r) => `${r.rs.toFixed(0)} (${r.level}) → ${money(r.c.risk)}`)}
      ${line('Risk-adjusted landed cost', (r) => `<b>${money(r.adj)}</b>`)}
      ${line('Per unit', (r) => `<b>${money2(r.unit)}</b>`)}
      ${line('Transport CO₂ / yr', (r) => fcrCo2(r.co2))}
      </tbody></table></div></div>
    <div class="card scm-gap"><div class="scm-h">Landed-cost build-up per country</div>
      ${ok.map((r) => `<div class="src-bar-row"><div class="src-bar-l">${scmName(r.cc)}${best === r ? ' ★' : ''}</div><div class="src-bar" style="width:${(r.adj / maxAdj * 100).toFixed(1)}%">
        ${COMP.map(([k, , col]) => `<i style="width:${(r.c[k] / r.adj * 100).toFixed(2)}%;background:${col}" title="${k}: ${money(r.c[k])}"></i>`).join('')}</div><div class="src-bar-v">${money(r.adj)}</div></div>`).join('')}
      <div class="scm-legend">${COMP.map(([, n, col]) => `<span><i style="background:${col}"></i>${n}</span>`).join('')}</div></div>`;
}
async function srcSetup() {
  if (!SRC.ready) {
    SRC.ready = true;
    try {
      const hs = HS_CACHE && HS_CACHE.length ? HS_CACHE : await api('/reference/hs-codes');
      $('#src_hs').innerHTML = hs.map((h) => `<option value="${h.code}" ${h.code === '8708.29' ? 'selected' : ''}>${h.code} — ${esc(h.description)}</option>`).join('');
    } catch { $('#src_hs').innerHTML = '<option value="8708.29">8708.29 — Motor vehicle body parts</option>'; }
    srcSupTable();
    ['src_hs', 'src_dest', 'src_qty', 'src_wt', 'src_n', 'src_carry', 'src_prem'].forEach((id) => $('#' + id).addEventListener('change', srcRun));
    $('#src_btn').addEventListener('click', srcRun);
  }
  if (!RISK.loaded) await riskLoadLive();
}
// Opening the view sets it up once and re-runs the comparison with fresh risk data.
async function srcInit() { await srcSetup(); await riskLoadLive(); srcRun(); }

// ---------- Module 2: Inventory Planner ----------
const INV_Z = { '0.90': 1.2816, '0.95': 1.6449, '0.975': 1.96, '0.99': 2.3263, '0.995': 2.5758 };
const INV_SLT = { sea: 3, multi: 2, air: 0.5 }; // assumed lead-time std. dev. (days) per mode
let _invReady = false;
function invParams() {
  const g = (id) => +$('#' + id).value;
  return { d: Math.max(0.01, g('inv_d')), sd: Math.max(0, g('inv_sd')), lt: Math.max(0.1, g('inv_lt')), slt: Math.max(0, g('inv_slt')),
    sl: $('#inv_sl').value, S: Math.max(0, g('inv_s')), c: Math.max(0.01, g('inv_c')), h: Math.max(0.01, g('inv_h')), w: Math.max(0, g('inv_w')) };
}
function invCalc(p) {
  const D = p.d * 365, H = p.c * p.h / 100, z = INV_Z[p.sl] || 1.6449;
  const Q = Math.sqrt(2 * D * p.S / H);
  const SS = z * Math.sqrt(p.lt * p.sd ** 2 + p.d ** 2 * p.slt ** 2);
  const ROP = p.d * p.lt + SS, pipe = p.d * p.lt;
  const ordCost = D / Q * p.S, cycHold = Q / 2 * H, ssHold = SS * H, pipeHold = pipe * H;
  return { D, H, z, Q, SS, ROP, pipe, ordCost, cycHold, ssHold, pipeHold, total: ordCost + cycHold + ssHold, orders: D / Q };
}
function invModeLT(key) { // door-to-door days from the Crisis Room reference-lane assumptions
  const A = FCR.A; return A.legs[key].reduce((a, l) => a + +l.days, 0) + +A.handling[key].days;
}
function invModePerKg(key) {
  const A = FCR.A; return A.legs[key].reduce((a, l) => a + +l.rate, 0) + +A.handling[key].cost / FCR_DEMO.weightKg;
}
function invRender() {
  const p = invParams(), r = invCalc(p);
  const k = (v, l, s) => `<div class="oc-k"><div class="oc-v">${v}</div><div class="oc-l">${l}</div>${s ? `<div class="oc-s">${s}</div>` : ''}</div>`;
  const u = (v) => Math.round(v).toLocaleString();
  $('#inv_kpis').innerHTML = `<div class="oc-grid">
    ${k(u(r.Q), 'EOQ (units / order)', `√(2 × ${u(r.D)} × ${p.S} ÷ ${r.H.toFixed(2)})`)}
    ${k(u(r.SS), 'Safety stock (units)', `z = ${r.z} at ${(+p.sl * 100).toFixed(1)}% service`)}
    ${k(u(r.ROP), 'Reorder point (units)', `${p.d} × ${p.lt} + ${u(r.SS)}`)}
    ${k(r.orders.toFixed(1), 'Orders per year', `every ${(365 / r.orders).toFixed(0)} days`)}
    ${k(money(r.ordCost + r.cycHold), 'Ordering + cycle holding / yr', `${money(r.ordCost)} + ${money(r.cycHold)}`)}
    ${k(money(r.ssHold + r.pipeHold), 'Safety + pipeline holding / yr', `${money(r.ssHold)} + ${money(r.pipeHold)}`)}</div>`;
  // saw-tooth simulation (deterministic demand at the mean)
  const days = Math.max(60, Math.min(400, Math.ceil(3.2 * r.Q / p.d + p.lt)));
  let onHand = r.Q + r.SS; const pipeline = []; const lvl = [];
  for (let t = 0; t <= days; t++) {
    pipeline.filter((o) => o.at === t).forEach((o) => { onHand += o.q; });
    lvl.push(Math.max(0, onHand));
    const position = onHand + pipeline.filter((o) => o.at > t).reduce((a, o) => a + o.q, 0);
    if (position <= r.ROP) pipeline.push({ at: t + Math.round(p.lt), q: r.Q });
    onHand -= p.d;
  }
  $('#inv_chart').innerHTML = svgLines([
    { name: 'On-hand stock', color: '#2563eb', data: lvl, width: 2.5 },
    { name: 'Reorder point', color: '#0891b2', data: lvl.map(() => r.ROP), dash: '6 5', width: 1.5 },
    { name: 'Safety stock', color: '#dc2626', data: lvl.map(() => r.SS), dash: '3 4', width: 1.5 },
  ], { xlab: (i) => `d${i}` });
  // Mode trade-off
  const modes = [['sea', 'Sea freight'], ['multi', 'Multimodal (sea+rail+road)'], ['air', 'Air freight']].map(([key, name]) => {
    const lt = invModeLT(key), slt = INV_SLT[key];
    const m = invCalc({ ...p, lt, slt });
    const freight = m.D * p.w * invModePerKg(key);
    return { key, name, lt, slt, m, freight, total: m.ordCost + m.cycHold + m.ssHold + m.pipeHold + freight };
  });
  const best = modes.reduce((a, b) => (b.total < a.total ? b : a));
  const row = (lbl, fn, hl) => `<tr><th>${lbl}</th>${modes.map((m) => `<td class="${m === best ? 'rc' : ''}">${fn(m)}</td>`).join('')}</tr>`;
  $('#inv_modes').innerHTML = `<div class="fcr-tbl-wrap"><table class="fcr-tbl"><thead><tr><th>Per year</th>${modes.map((m) => `<th class="${m === best ? 'rc' : ''}">${m.name}${m === best ? ' ★' : ''}</th>`).join('')}</tr></thead><tbody>
    ${row('Lead time (σ)', (m) => `${m.lt.toFixed(1)} d (±${m.slt} d)`)}
    ${row('Safety stock', (m) => `${u(m.m.SS)} units`)}
    ${row('Pipeline (in-transit) stock', (m) => `${u(m.m.pipe)} units`)}
    ${row('Ordering + cycle holding', (m) => money(m.m.ordCost + m.m.cycHold))}
    ${row('Safety-stock holding', (m) => money(m.m.ssHold))}
    ${row('Pipeline holding', (m) => money(m.m.pipeHold))}
    ${row('Freight', (m) => money(m.freight))}
    ${row('Total logistics + inventory cost', (m) => `<b>${money(m.total)}</b>`)}
    </tbody></table></div>
    <p class="hint">${best.name} is cheapest overall at this unit cost (${money(p.c)}). Faster modes cut safety and pipeline stock, but freight per kg is higher — air only pays off for high-value, light goods. Try a unit cost of $5,000 to see the answer change. Freight per kg and lead times come from the Freight Crisis Room assumptions (σ of lead time is an illustrative assumption).</p>`;
}
function invInit() {
  if (!_invReady) {
    _invReady = true;
    ['inv_d', 'inv_sd', 'inv_lt', 'inv_slt', 'inv_sl', 'inv_s', 'inv_c', 'inv_h', 'inv_w'].forEach((id) => $('#' + id).addEventListener('input', invRender));
  }
  invRender();
}

// ---------- Module 3: Bullwhip Simulator ----------
const BW = { seed: 7, ready: false };
const BW_TIERS = [['Retailer', '#2563eb'], ['Wholesaler', '#0891b2'], ['Distributor', '#7c3aed'], ['Factory', '#dc2626']];
function bwRand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bwDemand(pat, T, seed) {
  const rnd = bwRand(seed), D = [];
  for (let t = 0; t < T; t++) {
    const noise = (rnd() + rnd() + rnd() - 1.5) * 10; // ~N(0, ~5)
    let base = 100;
    if (pat === 'step' && t >= 10) base = 120;
    if (pat === 'season') base = 100 + 25 * Math.sin(2 * Math.PI * t / 26);
    D.push(Math.max(0, base + noise));
  }
  return D;
}
function bwSim(D, L, n, share) {
  const T = D.length, avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const fc = (src, t) => avg(src.slice(Math.max(0, t - n + 1), t + 1));
  const tiers = []; let incoming = D;
  for (let i = 0; i < 4; i++) {
    const src = share ? D : incoming, q = [];
    for (let t = 0; t < T; t++) {
      const dF = t === 0 ? 0 : fc(src, t) - fc(src, t - 1);
      q.push(Math.max(0, incoming[t] + (L + 1) * dF));
    }
    tiers.push(q); incoming = q;
  }
  return tiers;
}
const bwVar = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length; };
function bwRender() {
  const pat = $('#bw_pat').value, T = Math.max(20, Math.min(104, +$('#bw_T').value || 52));
  const L = Math.max(0, Math.round(+$('#bw_L').value || 0)), n = Math.max(1, Math.round(+$('#bw_n').value || 1)), share = $('#bw_share').checked;
  const D = bwDemand(pat, T, BW.seed);
  const dec = bwSim(D, L, n, false), cen = bwSim(D, L, n, true);
  const cur = share ? cen : dec;
  $('#bw_title').textContent = `Orders placed by each tier — ${share ? 'WITH information sharing' : 'WITHOUT information sharing (each tier sees only its own incoming orders)'}`;
  $('#bw_chart').innerHTML = svgLines([{ name: 'Customer demand', color: '#0b1730', data: D, width: 3 }, ...cur.map((q, i) => ({ name: BW_TIERS[i][0], color: BW_TIERS[i][1], data: q }))], { xlab: (i) => `W${i + 1}`, min: 0 });
  const w0 = Math.min(T - 2, n + 1), vD = bwVar(D.slice(w0)) || 1;
  const stage = 1 + 2 * (L + 1) / n + 2 * (L + 1) ** 2 / n ** 2;
  const rows = BW_TIERS.map(([name], i) => {
    const k = i + 1, Lk = k * (L + 1);
    return { name, dec: bwVar(dec[i].slice(w0)) / vD, cen: bwVar(cen[i].slice(w0)) / vD, tDec: stage ** k, tCen: 1 + 2 * Lk / n + 2 * Lk ** 2 / n ** 2, peak: Math.max(...cur[i]), low: Math.min(...cur[i]) };
  });
  const f = rows[3];
  $('#bw_table').innerHTML = `<div class="fcr-tbl-wrap"><table class="fcr-tbl"><thead><tr><th>Tier</th><th>Bullwhip ratio — no sharing</th><th>Bullwhip ratio — with sharing</th><th>Theory bound — no sharing</th><th>Theory bound — sharing</th><th>Order range (${share ? 'sharing' : 'no sharing'})</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th>${r.name}</th><td class="${share ? '' : 'rc'}"><b>${r.dec.toFixed(2)}×</b></td><td class="${share ? 'rc' : ''}"><b>${r.cen.toFixed(2)}×</b></td><td>≥ ${r.tDec.toFixed(2)}×</td><td>≥ ${r.tCen.toFixed(2)}×</td><td>${Math.round(r.low)} – ${Math.round(r.peak)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="fcr-rec scm-gap"><div class="rec-k">∿ What this shows</div><div class="rec-h">Customer demand varies only a little, but the <b>factory's orders vary ${f.dec.toFixed(1)}× as much</b> without information sharing. Sharing point-of-sale demand cuts that to <b>${f.cen.toFixed(1)}×</b> — a ${Math.max(0, (1 - f.cen / f.dec) * 100).toFixed(0)}% reduction. Shorter lead times (L) and longer forecast windows (n) also dampen the bullwhip — try them.</div>
    <div class="rec-rule">Simulated ratios use weeks ${w0 + 1}–${T} (after forecast warm-up). Theory bounds assume i.i.d. demand, so a trend (step/season) can push simulated ratios above or below them.</div></div>`;
}
function bwInit() {
  if (!BW.ready) {
    BW.ready = true;
    ['bw_pat', 'bw_T', 'bw_L', 'bw_n', 'bw_share'].forEach((id) => $('#' + id).addEventListener('change', bwRender));
    $('#bw_seed').addEventListener('click', () => { BW.seed = Math.floor(Math.random() * 1e9); bwRender(); });
  }
  bwRender();
}

// ---------- Module 5: Tariff & FX Shock ----------
const SHOCK = { ready: false, rows: [], base: {} };
function shockInputs() {
  $('#shock_in').innerHTML = `<tr><th>Country</th><th>Tariff change (percentage points)</th><th>Currency change vs USD (%)</th><th>Live orders from here</th></tr>` +
    SHOCK.rows.map((r, i) => `<tr><td><b>${scmName(r.cc)}</b> <span class="muted">${r.cc}</span></td>
      <td><input type="number" class="fa-in sh-t" data-i="${i}" value="${r.tariff}" step="1" /></td>
      <td><input type="number" class="fa-in sh-f" data-i="${i}" value="${r.fx}" step="1" /></td><td>${r.n}</td></tr>`).join('');
  $$('#shock_in .sh-t').forEach((el) => el.addEventListener('change', () => { SHOCK.rows[+el.dataset.i].tariff = +el.value || 0; }));
  $$('#shock_in .sh-f').forEach((el) => el.addEventListener('change', () => { SHOCK.rows[+el.dataset.i].fx = +el.value || 0; }));
}
async function shockRun() {
  const out = $('#shock_out');
  const shock = { tariff: {}, fx: {} };
  SHOCK.rows.forEach((r) => { if (r.tariff) shock.tariff[r.cc] = r.tariff; if (r.fx) shock.fx[r.cc] = r.fx; });
  const hit = new Set([...Object.keys(shock.tariff), ...Object.keys(shock.fx)]);
  if (!hit.size) { out.innerHTML = '<p class="muted scm-gap">Enter a tariff or currency change above, then apply.</p>'; return; }
  out.innerHTML = '<p class="muted scm-gap">Re-pricing affected orders with the Compliance duty engine…</p>';
  const orders = SHOCK.orders.filter((s) => s.status !== 'CANCELLED' && s.goodsValue > 1000 && hit.has(scmCC(s.origin)));
  const res = await Promise.all(orders.map(async (s) => {
    if (!SHOCK.base[s.id]) {
      SHOCK.base[s.id] = api('/duty-calculator', { method: 'POST', body: JSON.stringify({ goodsValue: s.goodsValue, freight: s.freight || 0, insurance: s.insurance || 0, hsCode: s.hsCode, origin: s.origin, destination: s.destination, incoterm: s.incoterm }) })
        .catch(() => { delete SHOCK.base[s.id]; return null; });
    }
    const b = await SHOCK.base[s.id]; if (!b) return null;
    const cc = scmCC(s.origin), goods = s.goodsValue * (1 + (shock.fx[cc] || 0) / 100);
    const dutyRate = Math.max(0, b.dutyRate + (shock.tariff[cc] || 0) / 100);
    const customs = goods + (s.freight || 0) + (s.insurance || 0);
    const duty = customs * dutyRate, vat = (customs + duty) * b.vatRate, brok = Math.max(45, customs * 0.003);
    const after = customs + duty + vat + brok;
    return { s, cc, before: b.landedCost, after, delta: after - b.landedCost, dBefore: b.dutyRate, dAfter: dutyRate };
  }));
  const R = res.filter(Boolean).sort((a, b) => b.delta - a.delta);
  const tb = R.reduce((a, r) => a + r.before, 0), ta = R.reduce((a, r) => a + r.after, 0);
  await srcSetup();
  const [S0, S1] = await Promise.all([srcCompute(null), srcCompute(shock)]);
  const switchRec = S0.best && S1.best && S0.best.cc !== S1.best.cc;
  const desc = [...hit].map((cc) => `${scmName(cc)}: ${shock.tariff[cc] ? `${shock.tariff[cc] > 0 ? '+' : ''}${shock.tariff[cc]} pp tariff` : ''}${shock.tariff[cc] && shock.fx[cc] ? ', ' : ''}${shock.fx[cc] ? `${shock.fx[cc] > 0 ? '+' : ''}${shock.fx[cc]}% currency` : ''}`).join(' · ');
  const k = (v, l, cls) => `<div class="kpi"><div class="kpi-num ${cls || ''}">${v}</div><div class="kpi-lbl">${l}</div></div>`;
  out.innerHTML = `
    <div class="section-title">Impact on live orders — ${esc(desc)}</div>
    <div class="kpi-band scm-kpi5">${k(R.length, 'Affected live orders')}${k(money(tb), 'Landed cost before')}${k(money(ta), 'Landed cost after')}
      ${k((ta - tb >= 0 ? '+' : '−') + money(Math.abs(ta - tb)), 'Cost impact', ta > tb ? 'warn' : 'ok')}${k(tb ? `${((ta - tb) / tb * 100).toFixed(1)}%` : '—', 'Change')}</div>
    ${R.length ? `<div class="card scm-gap"><div class="fcr-tbl-wrap"><table class="fcr-tbl"><thead><tr><th>Order</th><th>Lane</th><th>Cargo</th><th>Duty rate</th><th>Landed before</th><th>Landed after</th><th>Impact</th></tr></thead><tbody>
      ${R.slice(0, 15).map((r) => `<tr><th><a class="ai-link" onclick="openDrawer('${r.s.id}')">${esc(r.s.reference)}</a></th><td>${esc(r.s.origin)} → ${esc(r.s.destination)}</td><td>${esc(r.s.description || '')}</td>
        <td>${scmPct(r.dBefore)} → <b>${scmPct(r.dAfter)}</b></td><td>${money(r.before)}</td><td>${money(r.after)}</td><td class="${r.delta > 0 ? 'neg' : 'pos'}"><b>${r.delta >= 0 ? '+' : '−'}${money(Math.abs(r.delta))}</b></td></tr>`).join('')}
      </tbody></table></div>${R.length > 15 ? `<p class="hint">Showing the 15 most affected of ${R.length} orders.</p>` : ''}</div>` : '<p class="muted scm-gap">No live orders come from the shocked countries.</p>'}
    <div class="section-title">Sourcing decision under the shock</div>
    <div class="fcr-rec"><div class="rec-k">${switchRec ? '⇅ Recommendation: switch supplier' : '✓ Recommendation: keep current supplier'}</div>
      <div class="rec-h">${S0.best && S1.best ? (switchRec
        ? `Before the shock, <b>${scmName(S0.best.cc)}</b> was the best source (${money2(S0.best.unit)}/unit). After it, <b>${scmName(S1.best.cc)}</b> is cheaper at ${money2(S1.best.unit)}/unit — switching saves <b>${money(S1.rows.find((r) => r.cc === S0.best.cc).adj - S1.best.adj)}</b> per year on the Global Sourcing scenario.`
        : `<b>${scmName(S1.best.cc)}</b> stays the best source (${money2(S0.best.unit)} → ${money2(S1.best.unit)}/unit). The shock is absorbed without switching.`) : 'Sourcing comparison unavailable.'}</div>
      <ul class="rec-why">${S1.rows.filter((r) => r.feasible).map((r) => { const b = S0.rows.find((x) => x.cc === r.cc); return `<li><b>${scmName(r.cc)}</b>: ${money2(b.unit)} → ${money2(r.unit)}/unit</li>`; }).join('')}</ul>
      <div class="rec-rule">Uses the product, destination and suppliers set on the Global Sourcing page (${esc($('#src_hs').selectedOptions[0] ? $('#src_hs').selectedOptions[0].text : '')} → ${esc($('#src_dest').value)}).</div></div>`;
}
async function shockInit() {
  if (!SHOCK.ready) {
    SHOCK.ready = true;
    $('#shock_btn').addEventListener('click', shockRun);
    $('#shock_preset').addEventListener('click', () => { SHOCK.rows.forEach((r) => { r.tariff = r.cc === 'CN' ? 25 : 0; r.fx = 0; }); shockInputs(); shockRun(); });
  }
  try { SHOCK.orders = await api('/shipments'); } catch { SHOCK.orders = []; }
  const count = {}; SHOCK.orders.forEach((s) => { const cc = scmCC(s.origin); if (cc) count[cc] = (count[cc] || 0) + 1; });
  const ccs = [...new Set(['CN', 'VN', 'IN', 'MX', ...Object.keys(count)])];
  const prev = Object.fromEntries(SHOCK.rows.map((r) => [r.cc, r]));
  SHOCK.rows = ccs.map((cc) => ({ cc, tariff: prev[cc] ? prev[cc].tariff : 0, fx: prev[cc] ? prev[cc].fx : 0, n: count[cc] || 0 }));
  shockInputs();
}

// ---- Freight Crisis Room ---------------------------------------------------
// Interactive disruption & decision simulator. Every number is computed from the
// editable, clearly-labelled ILLUSTRATIVE assumptions in FCR.A — nothing here is
// a live carrier quote. Reuses: the Booking service's carrier catalogue
// (/api/carriers, same cheapest-carrier rule), existing orders (/api/shipments),
// the map gazetteer + haversine distance, the Control Tower CO2 factors, and the
// Tracking service checkpoint API for logging a decision to a real order.
const FCR_KEYS = ['sea', 'air', 'multi', 'reroute'];
const FCR_NAMES = { sea: 'Sea freight', air: 'Air freight', multi: 'Multimodal transport', reroute: 'Alternative-port rerouting' };
const FCR_SHORT = { sea: 'Sea', air: 'Air', multi: 'Multimodal', reroute: 'Rerouting' };
const FCR_TAG = {
  sea: 'Lowest freight rate · longest transit', air: 'Fastest · highest cost',
  multi: 'Sea + rail + road · balanced', reroute: 'Avoids the congested port · extra handling',
};
const FCR_MODE_KEY = { OCEAN: 'sea', AIR: 'air', RAIL: 'multi', ROAD: 'multi' };
const FCR_DEMO = {
  source: 'demo', ref: 'FR-2026-001', origin: 'CN Shanghai', destination: 'DE Hamburg',
  cargo: 'Automotive components', value: 100000, weightKg: 10000, deadline: 20, budget: 7000, mode: 'OCEAN', status: null,
};
// Illustrative assumptions for the reference lane (Shanghai → Hamburg). Leg cost
// = rate (USD/kg) × shipment weight. Main legs are scaled by great-circle
// distance when an order on a different lane is loaded.
const FCR_DEFAULTS = {
  crisis: {
    congestion: { delay: 5, charge: 350, spill: 1 },
    customs: { delay: 3, charge: 200 },
    fuel: { pct: 15 },
    urgent: { deadline: 15 },
  },
  legs: {
    sea: [{ mode: 'ROAD', km: 60, days: 1, rate: 0.01 }, { mode: 'OCEAN', km: 19500, days: 16, rate: 0.50, main: true }, { mode: 'ROAD', km: 30, days: 1, rate: 0.01 }],
    air: [{ mode: 'ROAD', km: 60, days: 1, rate: 0.02 }, { mode: 'AIR', km: 8900, days: 2, rate: 3.60, main: true }, { mode: 'ROAD', km: 490, days: 1, rate: 0.05 }],
    multi: [{ mode: 'OCEAN', km: 600, days: 2, rate: 0.04 }, { mode: 'RAIL', km: 11000, days: 11, rate: 0.55, main: true }, { mode: 'ROAD', km: 400, days: 1, rate: 0.035 }],
    reroute: [{ mode: 'ROAD', km: 60, days: 1, rate: 0.01 }, { mode: 'OCEAN', km: 19200, days: 16, rate: 0.50, main: true }, { mode: 'ROAD', km: 470, days: 1, rate: 0.065 }],
    // Lanes without an Asia–Europe rail land-bridge: sea to a gateway port, then inland rail + road.
    multiSea: [{ mode: 'OCEAN', km: 19200, days: 15, rate: 0.48, main: true }, { mode: 'RAIL', km: 600, days: 1.5, rate: 0.06 }, { mode: 'ROAD', km: 80, days: 0.5, rate: 0.015 }],
  },
  handling: { sea: { cost: 450, days: 0 }, air: { cost: 600, days: 1 }, multi: { cost: 450, days: 1 }, reroute: { cost: 800, days: 1 }, multiSea: { cost: 550, days: 1 } },
  econ: { carry: 20, penalty: 1 },
  weights: { cost: 50, time: 30, co2: 20 },
};
const FCR_CRISES = {
  congestion: { icon: '⛴', title: 'Port congestion', desc: 'The destination port is congested — vessels are queuing at anchor and berth windows are slipping.' },
  customs: { icon: '⚑', title: 'Customs hold', desc: 'A documentation mismatch between the invoice and packing list delays customs clearance.' },
  fuel: { icon: '⛽', title: 'Fuel price surge', desc: 'Bunker and jet-fuel prices spike; carriers pass a fuel surcharge through on every freight leg.' },
  urgent: { icon: '⏱', title: 'Urgent delivery', desc: "The customer's production line needs the parts earlier than originally planned." },
};
const FCR_ALT_PORT = {
  hamburg: 'Rotterdam', rotterdam: 'Antwerp', antwerp: 'Rotterdam', bremerhaven: 'Hamburg', felixstowe: 'London Gateway',
  london: 'Felixstowe', 'le havre': 'Antwerp', marseille: 'Genoa', 'new york': 'Baltimore', 'los angeles': 'Oakland',
  'long beach': 'Oakland', houston: 'New Orleans', santos: 'Rio de Janeiro', singapore: 'Port Klang', 'jebel ali': 'Khalifa Port',
  dubai: 'Khalifa Port', 'nhava sheva': 'Mundra', mumbai: 'Mundra', chennai: 'Kattupalli', sydney: 'Melbourne',
  tokyo: 'Yokohama', yokohama: 'Tokyo', busan: 'Gwangyang', shanghai: 'Ningbo', ningbo: 'Shanghai', shenzhen: 'Hong Kong', qingdao: 'Tianjin',
};

const FCR = {
  ready: false, orders: [], carriers: null, tariff: false,
  A: JSON.parse(JSON.stringify(FCR_DEFAULTS)),
  ship: { ...FCR_DEMO }, crisis: null, choice: null, customsResolved: false, log: [], logged: {},
};

const fcrCity = (label) => {
  const p = String(label || '').trim().split(/\s+/);
  const c = /^[A-Z]{2}$/.test(p[0]) ? p.slice(1).join(' ') : String(label || '');
  return c.replace(/\b\w/g, (m) => m.toUpperCase()) || '—';
};
const fcrDays = (d) => (Math.abs(d - Math.round(d)) < 0.05 ? String(Math.round(d)) : d.toFixed(1));
const fcrDate = (d) => new Date(Date.now() + Math.ceil(d) * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fcrCo2 = (kg) => (kg >= 1000 ? (kg / 1000).toFixed(1) + ' t' : Math.round(kg) + ' kg');
const fcrCheapest = (mode) => (FCR.carriers && FCR.carriers[mode] ? [...FCR.carriers[mode]].sort((a, b) => a.ratePerKg - b.ratePerKg)[0] : null);

// Lane context: distance factor vs the reference lane + human-readable leg labels.
function fcrLane() {
  const S = FCR.ship;
  const o = fcrCity(S.origin), d = fcrCity(S.destination);
  const isRef = o.toLowerCase() === 'shanghai' && d.toLowerCase() === 'hamburg';
  const ref = haversine(PORTS.shanghai, PORTS.hamburg);
  const dist = haversine(geocode(S.origin), geocode(S.destination));
  const f = isRef || !dist ? 1 : Math.min(2.2, Math.max(0.15, dist / ref));
  const alt = FCR_ALT_PORT[d.toLowerCase()] || `alternate ${d}-region port`;
  // Rail land-bridge only exists between East Asia and Europe.
  const cc = (l) => { const t = String(l || '').trim().split(/\s+/)[0]; return /^[A-Z]{2}$/.test(t) ? t : null; };
  const ASIA = ['CN', 'VN', 'KZ', 'MN'], EUROPE = ['DE', 'NL', 'BE', 'FR', 'IT', 'ES', 'PL', 'CZ', 'HU', 'AT', 'GB', 'RU'];
  const oc = cc(S.origin), dc = cc(S.destination);
  const landBridge = isRef || (ASIA.includes(oc) && EUROPE.includes(dc)) || (EUROPE.includes(oc) && ASIA.includes(dc));
  const labels = isRef ? {
    sea: ['Factory → Shanghai (Yangshan) port', 'Shanghai → Hamburg via Suez', 'Hamburg port → consignee'],
    air: ['Factory → Shanghai Pudong (PVG)', 'PVG → Frankfurt (FRA)', 'FRA → Hamburg consignee'],
    multi: ['Shanghai → Lianyungang (coastal feeder)', 'Lianyungang → Duisburg (China–Europe rail)', 'Duisburg → Hamburg consignee'],
    reroute: ['Factory → Shanghai port', 'Shanghai → Rotterdam via Suez', 'Rotterdam → Hamburg (road)'],
  } : {
    sea: [`Shipper → ${o} port`, `${o} → ${d} (main sea leg)`, `${d} port → consignee`],
    air: [`Shipper → ${o} airport`, `${o} → ${d}-region airport`, `Airport → ${d} consignee`],
    multi: landBridge
      ? [`${o} → rail-connected feeder port`, `China–Europe rail land-bridge`, `Rail terminal → ${d} consignee`]
      : [`${o} → ${alt} gateway (sea)`, `${alt} → ${d} inland rail`, `Rail terminal → consignee`],
    reroute: [`Shipper → ${o} port`, `${o} → ${alt} (alternative port)`, `${alt} → ${d} (road)`],
  };
  return { o, d, alt: isRef ? 'Rotterdam' : alt, isRef, f, dist, labels, landBridge };
}
const fcrLegKey = (key, lane) => (key === 'multi' && !lane.landBridge ? 'multiSea' : key);

// Core model: cost, time, CO2 and consequences for each response option.
function fcrCompute() {
  const S = FCR.ship, A = FCR.A, cr = FCR.crisis, lane = fcrLane();
  const W = Math.max(1, +S.weightKg || 1), tonnes = W / 1000, value = Math.max(0, +S.value || 0);
  const deadline = cr === 'urgent' ? +A.crisis.urgent.deadline : +S.deadline;
  const rows = FCR_KEYS.map((key) => {
    let tariffNote = null, handlingExtra = 0;
    const lk = fcrLegKey(key, lane);
    const legs = A.legs[lk].map((l, i) => {
      let km = +l.km, days = +l.days, rate = +l.rate;
      if (l.main) {
        km *= lane.f; days *= lane.f; rate *= lane.f;
        const c = FCR.tariff && (l.mode === 'OCEAN' || l.mode === 'AIR') ? fcrCheapest(l.mode) : null;
        if (c) { rate = c.ratePerKg; days = c.transitDays; handlingExtra = 150; tariffNote = `${c.name} · ${c.serviceLevel} — Booking-service tariff $${c.ratePerKg}/kg, ${c.transitDays} d`; }
      }
      return { mode: l.mode, label: lane.labels[key][i], km, days, rate, cost: rate * W, co2: km * tonnes * (CO2_FACTOR[l.mode] || 60) / 1000 };
    });
    const freight = legs.reduce((a, l) => a + l.cost, 0);
    const handling = +A.handling[lk].cost + handlingExtra;
    const baseCost = freight + handling;
    const baseDays = legs.reduce((a, l) => a + l.days, 0) + +A.handling[lk].days;
    const extras = []; // [label, cost, days]
    if (cr === 'fuel') extras.push([`Fuel surcharge +${A.crisis.fuel.pct}% on freight`, freight * A.crisis.fuel.pct / 100, 0]);
    if (cr === 'congestion') {
      if (key === 'sea') extras.push([`Congestion at ${lane.d}: storage + queue`, +A.crisis.congestion.charge, +A.crisis.congestion.delay]);
      if ((key === 'reroute' || lk === 'multiSea') && +A.crisis.congestion.spill) extras.push([`Spill-over congestion at ${lane.alt}`, 0, +A.crisis.congestion.spill]);
    }
    if (cr === 'customs') extras.push(['Customs hold: document correction & handling', +A.crisis.customs.charge, +A.crisis.customs.delay]);
    const addCost = extras.reduce((a, e) => a + e[1], 0);
    const addDays = extras.reduce((a, e) => a + e[2], 0);
    const total = baseCost + addCost, transit = baseDays + addDays;
    const late = Math.max(0, transit - deadline);
    const carrying = value * (A.econ.carry / 100) * transit / 365;
    const penalty = Math.max(0, Math.ceil(late - 1e-9)) * value * (A.econ.penalty / 100);
    const co2 = legs.reduce((a, l) => a + l.co2, 0);
    return {
      key, legs, freight, handling, baseCost, baseDays, extras, addCost, addDays, total, transit, co2,
      meets: transit <= deadline + 1e-9, inBudget: total <= +S.budget + 1e-9, late, slack: deadline - transit,
      carrying, penalty, logistics: total + carrying + penalty, tariffNote,
    };
  });
  // Weighted min-max score (higher = better) on total cost, transit time and CO2.
  const w = A.weights, wt = (+w.cost + +w.time + +w.co2) || 1;
  const rng = (k) => [Math.min(...rows.map((r) => r[k])), Math.max(...rows.map((r) => r[k]))];
  const norm = (v, [mn, mx]) => (mx === mn ? 1 : (mx - v) / (mx - mn));
  const rc = rng('total'), rt = rng('transit'), rg = rng('co2');
  rows.forEach((r) => {
    r.sCost = norm(r.total, rc); r.sTime = norm(r.transit, rt); r.sCo2 = norm(r.co2, rg);
    r.score = (w.cost * r.sCost + w.time * r.sTime + w.co2 * r.sCo2) / wt * 100;
  });
  // Recommendation: best score among options meeting BOTH deadline and budget;
  // if none does, the least total logistics cost (incl. late penalty).
  const feasible = rows.filter((r) => r.meets && r.inBudget);
  let rec, rule;
  if (feasible.length) { rec = feasible.reduce((a, b) => (b.score > a.score ? b : a)); rule = 'feasible'; }
  else { rec = rows.reduce((a, b) => (b.logistics < a.logistics ? b : a)); rule = 'fallback'; }
  const current = FCR_MODE_KEY[(S.mode || 'OCEAN').toUpperCase()] || 'sea';
  return { rows, by: Object.fromEntries(rows.map((r) => [r.key, r])), deadline, rec, rule, feasible, lane, current };
}

// Baseline plan: current mode with no disruption.
function fcrBaseline() {
  const saved = FCR.crisis; FCR.crisis = null;
  const m = fcrCompute(); FCR.crisis = saved;
  return m.by[m.current];
}

function fcrShipStatus() {
  const cr = FCR.crisis;
  if (cr === 'customs') return FCR.customsResolved ? ['RELEASED — DOCUMENTS CORRECTED', 'ok'] : ['CUSTOMS HOLD', 'bad'];
  if (cr === 'congestion') return ['DELAYED — PORT CONGESTION', 'warn'];
  if (cr === 'fuel') return ['IN TRANSIT — COST ALERT', 'warn'];
  if (cr === 'urgent') return ['EXPEDITE REQUESTED', 'warn'];
  return [FCR.ship.status ? FCR.ship.status.replace(/_/g, ' ') : 'ON PLAN', 'ok'];
}

function fcrRenderManifest() {
  const S = FCR.ship, base = fcrBaseline(), lane = fcrLane();
  const [st, cls] = fcrShipStatus();
  const curName = FCR_NAMES[FCR_MODE_KEY[(S.mode || 'OCEAN').toUpperCase()] || 'sea'];
  const row = (k, v) => `<div class="fm-row"><span>${k}</span><b>${v}</b></div>`;
  $('#fcr_manifest').innerHTML = `
    <div class="fm-top"><div><div class="fm-id">${esc(S.ref)}</div><div class="fm-lane">${esc(lane.o)} → ${esc(lane.d)}</div></div>
      <span class="fm-status ${cls}">${esc(st)}</span></div>
    ${row('Cargo', esc(S.cargo))}
    ${row('Cargo value', money(S.value))}
    ${row('Shipment weight', `${(+S.weightKg).toLocaleString()} kg`)}
    ${row('Delivery deadline', `${esc(S.deadline)} days${FCR.crisis === 'urgent' ? ` → <span class="fm-red">${FCR.A.crisis.urgent.deadline} days</span>` : ''}`)}
    ${row('Max transport budget', money(S.budget))}
    ${row('Current transport mode', esc(curName))}
    <div class="fm-plan ${base.meets && base.inBudget ? 'ok' : 'bad'}">Original plan (no disruption): <b>${esc(curName)}</b> · ${fcrDays(base.transit)} days · ${money(base.total)} —
      ${base.meets && base.inBudget ? 'on time and within budget' : `${base.meets ? '' : 'misses the deadline'}${!base.meets && !base.inBudget ? ' and ' : ''}${base.inBudget ? '' : 'over budget'}`}</div>
    ${FCR.crisis === 'customs' && !FCR.customsResolved ? `<button class="btn-ghost fm-resolve" id="fcr_resolve">✓ Resolve hold — submit corrected documents</button>
      <div class="fm-note">Cargo cannot move until the hold is released. The ${FCR.A.crisis.customs.delay}-day delay and $${FCR.A.crisis.customs.charge} handling charge still apply.</div>` : ''}
    ${lane.isRef ? '' : `<div class="fm-note">Lane scaled from the Shanghai → Hamburg reference by great-circle distance (×${lane.f.toFixed(2)}${lane.dist ? `, ~${Math.round(lane.dist).toLocaleString()} km` : ''}). ${lane.landBridge ? 'Multimodal uses the China–Europe rail land-bridge.' : 'No Asia–Europe rail land-bridge on this lane, so multimodal = sea to a gateway port + inland rail + road.'}</div>`}`;
  const btn = $('#fcr_resolve');
  if (btn) btn.addEventListener('click', () => { FCR.customsResolved = true; fcrRender(); });
}

function fcrRenderCrises() {
  const C = FCR.A.crisis;
  const fx = {
    congestion: [`+${C.congestion.delay} days delay`, `+$${C.congestion.charge} port storage`],
    customs: [`+${C.customs.delay} days delay`, `+$${C.customs.charge} handling`, 'Status → Customs Hold'],
    fuel: [`+${C.fuel.pct}% transport cost`],
    urgent: [`Deadline ${FCR.ship.deadline} → ${C.urgent.deadline} days`],
  };
  $('#fcr_crises').innerHTML = Object.entries(FCR_CRISES).map(([k, c], i) => `
    <button class="fcr-crisis ${FCR.crisis === k ? 'on' : ''}" data-k="${k}">
      <div class="fc-top"><span class="fc-num">CRISIS ${i + 1}</span><span class="fc-icon">${c.icon}</span></div>
      <div class="fc-title">${c.title}</div>
      <div class="fc-desc">${c.desc}</div>
      <div class="fc-fx">${fx[k].map((e) => `<span>${esc(e)}</span>`).join('')}</div>
      <div class="fc-foot">${FCR.crisis === k ? '● APPLIED' : 'Apply this disruption ▸'}</div>
    </button>`).join('');
  $$('#fcr_crises .fcr-crisis').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (FCR.crisis !== k) { FCR.crisis = k; FCR.choice = null; FCR.customsResolved = false; }
    fcrRender();
    $('#fcr_after').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

function fcrRenderOptions(M) {
  const S = FCR.ship;
  const modeChip = (m) => `<span class="leg-m m-${m.toLowerCase()}">${m === 'OCEAN' ? 'SEA' : m}</span>`;
  $('#fcr_opts').innerHTML = M.rows.map((r) => {
    const carrier = r.key === 'air' ? fcrCheapest('AIR') : r.key === 'multi' ? null : fcrCheapest('OCEAN');
    const carrierLine = r.tariffNote ? r.tariffNote
      : r.key === 'multi' ? 'Rail operator & feeder: planning assumption (not in Booking catalogue)'
      : carrier ? `Carrier pool from Booking service: ${(FCR.carriers[r.key === 'air' ? 'AIR' : 'OCEAN'] || []).map((c) => c.name).join(', ')} · priced at planning rate` : 'Priced at planning rate';
    return `
    <div class="fcr-opt ${FCR.choice === r.key ? 'chosen' : ''} ${M.rec.key === r.key ? 'rec' : ''}">
      <div class="fo-badges">${M.current === r.key ? '<span class="fo-b cur">CURRENT PLAN</span>' : ''}${M.rec.key === r.key ? '<span class="fo-b rec">★ RECOMMENDED</span>' : ''}${FCR.choice === r.key ? '<span class="fo-b you">YOUR DECISION</span>' : ''}</div>
      <div class="fo-name">${FCR_NAMES[r.key]}</div>
      <div class="fo-tag">${FCR_TAG[r.key]}</div>
      <div class="fo-legs">${r.legs.map((l) => `<div class="fo-leg">${modeChip(l.mode)}<span>${esc(l.label)}</span><i>${fcrDays(l.days)}d</i></div>`).join('')}</div>
      <div class="fo-carrier">${esc(carrierLine)}</div>
      <div class="fo-m"><span>Transport cost</span><b>${money(r.baseCost)}</b></div>
      <div class="fo-m"><span>Transit time</span><b>${fcrDays(r.baseDays)} days</b></div>
      <div class="fo-m"><span>Disruption cost</span><b class="${r.addCost ? 'neg' : ''}">${r.addCost ? '+' + money(r.addCost) : '$0'}${r.addDays ? ` · +${fcrDays(r.addDays)}d` : ''}</b></div>
      <div class="fo-m tot"><span>Total estimated cost</span><b>${money(r.total)}</b></div>
      <div class="fo-m"><span>Est. delivery</span><b>Day ${Math.ceil(r.transit - 1e-9)} · ${fcrDate(r.transit)}</b></div>
      <div class="fo-m"><span>Deadline (${M.deadline} d)</span><b class="${r.meets ? 'pos' : 'neg'}">${r.meets ? `✓ Met (${fcrDays(r.slack)}d spare)` : `✗ Late by ${fcrDays(r.late)}d`}</b></div>
      <div class="fo-m"><span>Budget (${money(S.budget)})</span><b class="${r.inBudget ? 'pos' : 'neg'}">${r.inBudget ? '✓ Within' : `✗ Over by ${money(r.total - S.budget)}`}</b></div>
      <div class="fo-m"><span>Est. CO₂</span><b>${fcrCo2(r.co2)}</b></div>
      <button class="btn-primary fo-choose" data-k="${r.key}">${FCR.choice === r.key ? '✓ Chosen response' : 'Choose this response'}</button>
    </div>`;
  }).join('');
  $$('#fcr_opts .fo-choose').forEach((b) => b.addEventListener('click', () => fcrChoose(b.dataset.k)));
}

function fcrRenderTable(M) {
  const S = FCR.ship;
  const best = (k, hi = false) => { const vs = M.rows.map((r) => r[k]); return hi ? Math.max(...vs) : Math.min(...vs); };
  const cell = (r, html, isBest) => `<td class="${M.rec.key === r.key ? 'rc' : ''} ${isBest ? 'best' : ''}">${html}</td>`;
  const line = (label, fn, key, hi) => `<tr><th>${label}</th>${M.rows.map((r) => cell(r, fn(r), key != null && Math.abs(r[key] - best(key, hi)) < 1e-6)).join('')}</tr>`;
  $('#fcr_table').innerHTML = `
    <thead><tr><th>Parameter</th>${M.rows.map((r) => `<th class="${M.rec.key === r.key ? 'rc' : ''}">${FCR_SHORT[r.key]}${M.rec.key === r.key ? ' ★' : ''}</th>`).join('')}</tr></thead>
    <tbody>
      ${line('Estimated transport cost', (r) => money(r.baseCost), 'baseCost')}
      ${line('Additional (disruption) cost', (r) => (r.addCost ? '+' + money(r.addCost) : '$0'), 'addCost')}
      ${line('Total estimated cost', (r) => `<b>${money(r.total)}</b>`, 'total')}
      ${line('Transit time', (r) => `${fcrDays(r.transit)} days`, 'transit')}
      ${line('Deadline status', (r) => (r.meets ? `<span class="pos">✓ Met</span>` : `<span class="neg">✗ ${fcrDays(r.late)}d late</span>`))}
      ${line('Budget status', (r) => (r.inBudget ? `<span class="pos">✓ Within</span>` : `<span class="neg">✗ +${money(r.total - S.budget)}</span>`))}
      ${line('Estimated CO₂', (r) => fcrCo2(r.co2), 'co2')}
      ${line('In-transit inventory cost', (r) => money(r.carrying), 'carrying')}
      ${line('Late-delivery penalty', (r) => (r.penalty ? `<span class="neg">${money(r.penalty)}</span>` : '$0'), 'penalty')}
      ${line('Total logistics cost', (r) => `<b>${money(r.logistics)}</b>`, 'logistics')}
      ${line('Weighted score (0–100)', (r) => `<span class="fcr-score">${r.score.toFixed(0)}</span>`, 'score', true)}
    </tbody>`;
  // Recommendation narrative generated from the actual decision rule.
  const r = M.rec, w = FCR.A.weights, wt = (+w.cost + +w.time + +w.co2) || 1;
  const pct = (v) => Math.round(v / wt * 100);
  const others = M.rows.filter((x) => x.key !== r.key).map((x) => {
    const why = [];
    if (!x.meets) why.push(`misses the deadline by ${fcrDays(x.late)}d`);
    if (!x.inBudget) why.push(`is ${money(x.total - S.budget)} over budget`);
    if (!why.length) why.push(`scores ${x.score.toFixed(0)} vs ${r.score.toFixed(0)}`);
    return `<li><b>${FCR_SHORT[x.key]}</b> ${why.join(' and ')}.</li>`;
  }).join('');
  const head = M.rule === 'feasible'
    ? `<b>${FCR_NAMES[r.key]}</b> is recommended. ${M.feasible.length === 1 ? 'It is the only option' : `It is one of ${M.feasible.length} options`} meeting both the ${M.deadline}-day deadline and the ${money(S.budget)} budget, and has the highest weighted score (${r.score.toFixed(0)}/100) at your priorities — cost ${pct(w.cost)}% · time ${pct(w.time)}% · CO₂ ${pct(w.co2)}%.`
    : `<b>No option meets both the deadline and the budget.</b> OptiFreight falls back to the lowest <i>total logistics cost</i> (transport + disruption + in-transit inventory + late penalty): <b>${FCR_NAMES[r.key]}</b> at ${money(r.logistics)}. ${r.inBudget ? '' : `This needs budget approval of ${money(r.total - S.budget)} above the limit.`}`;
  $('#fcr_rec').innerHTML = `<div class="rec-k">★ Optimization result</div><div class="rec-h">${head}</div><ul class="rec-why">${others}</ul>
    <div class="rec-rule">Decision rule: (1) keep options that meet the deadline <i>and</i> the budget; (2) among them pick the highest weighted score, where each criterion is min-max normalised across the four options; (3) if none qualifies, pick the lowest total logistics cost.</div>`;
}

function fcrChoose(key) {
  FCR.choice = key;
  const M = fcrCompute(), r = M.by[key];
  FCR.log.unshift({
    t: new Date(), ref: FCR.ship.ref, crisis: FCR_CRISES[FCR.crisis].title, choice: FCR_SHORT[key], rec: FCR_SHORT[M.rec.key],
    total: r.total, transit: r.transit, deadline: M.deadline, ok: r.meets && r.inBudget, optimal: key === M.rec.key,
  });
  FCR.log = FCR.log.slice(0, 12);
  fcrRender();
  $('#fcr_outcome').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function fcrRenderOutcome(M) {
  const host = $('#fcr_outcome');
  if (!FCR.choice) { host.innerHTML = '<p class="muted">Choose one of the four responses above to see the financial and operational consequences of your decision.</p>'; return; }
  const S = FCR.ship, r = M.by[FCR.choice], rec = M.rec, base = fcrBaseline();
  const optimal = r.key === rec.key;
  const verdict = optimal ? ['OPTIMAL DECISION', 'ok', 'Your choice matches the optimizer’s recommendation.']
    : r.meets && r.inBudget ? ['ACCEPTABLE DECISION', 'warn', `Meets both constraints, but ${r.logistics > rec.logistics ? `costs ${money(r.logistics - rec.logistics)} more in total logistics cost` : `scores lower (${r.score.toFixed(0)} vs ${rec.score.toFixed(0)})`} than ${FCR_SHORT[rec.key]}.`]
    : ['CONSTRAINT BREACH', 'bad', [!r.meets ? `Delivery is ${fcrDays(r.late)} days late` : '', !r.inBudget ? `${r.meets ? 'The' : 'the'} budget is exceeded by ${money(r.total - S.budget)}` : ''].filter(Boolean).join(' and ') + '.'];
  const d = (v, good) => `<span class="${good ? 'pos' : 'neg'}">${v}</span>`;
  const k = (lbl, val, sub) => `<div class="oc-k"><div class="oc-v">${val}</div><div class="oc-l">${lbl}</div>${sub ? `<div class="oc-s">${sub}</div>` : ''}</div>`;
  const onHold = FCR.crisis === 'customs' && !FCR.customsResolved;
  const canLog = S.source === 'order' && ['BOOKED', 'DOCUMENTS_READY', 'IN_TRANSIT'].includes(S.status);
  const logKey = `${S.id}|${FCR.crisis}|${r.key}`;
  host.innerHTML = `
    <div class="oc-head"><span class="oc-verdict ${verdict[1]}">${verdict[0]}</span><span class="oc-why">${esc(verdict[2])}</span></div>
    <div class="oc-title">You chose <b>${FCR_NAMES[r.key]}</b> in response to <b>${FCR_CRISES[FCR.crisis].title.toLowerCase()}</b>.</div>
    <div class="oc-grid">
      ${k('Total transport spend', money(r.total), d(r.inBudget ? `${money(S.budget - r.total)} under budget` : `${money(r.total - S.budget)} over budget`, r.inBudget))}
      ${k('Delivery', `Day ${Math.ceil(r.transit - 1e-9)}`, d(r.meets ? `${fcrDays(r.slack)} days before the ${M.deadline}-day deadline` : `${fcrDays(r.late)} days after the ${M.deadline}-day deadline`, r.meets))}
      ${k('Late-delivery penalty', money(r.penalty), r.penalty ? d(`${FCR.A.econ.penalty}% of cargo value × ${Math.ceil(r.late - 1e-9)} day(s)`, false) : d('none — on time', true))}
      ${k('In-transit inventory cost', money(r.carrying), `${FCR.A.econ.carry}%/yr × ${money(S.value)} × ${fcrDays(r.transit)}d`)}
      ${k('Total logistics cost', money(r.logistics), d(`${r.logistics >= base.logistics ? '+' : '−'}${money(Math.abs(r.logistics - base.logistics))} vs original plan`, r.logistics <= base.logistics))}
      ${k('CO₂ emissions', fcrCo2(r.co2), Math.abs(r.co2 - base.co2) < 1 ? d('same as original plan', true) : d(`${r.co2 >= base.co2 ? '+' : '−'}${fcrCo2(Math.abs(r.co2 - base.co2))} vs original plan`, r.co2 <= base.co2))}
    </div>
    ${optimal ? '' : `<div class="oc-cmp">Optimizer recommendation: <b>${FCR_NAMES[rec.key]}</b> — ${money(rec.total)}, ${fcrDays(rec.transit)} days, ${fcrCo2(rec.co2)} CO₂. <button class="btn-ghost" id="fcr_takeRec">Switch to recommendation</button></div>`}
    ${onHold ? '<div class="oc-warn">⚑ Shipment is still on CUSTOMS HOLD — resolve it in the scenario panel (section A) before the cargo can move.</div>' : ''}
    ${canLog ? `<div class="oc-log">${FCR.logged[logKey] ? `✓ Logged to ${esc(S.ref)}'s tracking timeline. <button class="btn-ghost" onclick="openDrawer('${S.id}')">Open order →</button>`
      : `<button class="btn-ghost" id="fcr_logBtn" ${onHold ? 'disabled title="Resolve the customs hold first"' : ''}>⇢ Log this decision to ${esc(S.ref)}'s tracking timeline</button> <span class="muted">Posts a real checkpoint via the Tracking service.</span>`}</div>`
      : S.source === 'order' ? `<div class="oc-note muted">Logging to the tracking timeline is available for booked / in-transit orders (this order is ${esc((S.status || '').replace(/_/g, ' ').toLowerCase())}).</div>` : ''}`;
  const tr = $('#fcr_takeRec'); if (tr) tr.addEventListener('click', () => fcrChoose(rec.key));
  const lb = $('#fcr_logBtn');
  if (lb) lb.addEventListener('click', async () => {
    lb.disabled = true; lb.textContent = 'Logging…';
    try {
      await api(`/tracking/${S.id}/checkpoint`, { method: 'POST', body: JSON.stringify({
        status: 'DISRUPTION_RESPONSE', reference: S.ref, location: FCR_CRISES[FCR.crisis].title,
        description: `Crisis Room decision: ${FCR_NAMES[r.key]} — est. ${fcrDays(r.transit)} d, ${money(r.total)} (illustrative estimate)`,
      }) });
      FCR.logged[logKey] = true; fcrRenderOutcome(fcrCompute());
    } catch { lb.disabled = false; lb.textContent = 'Could not log — retry'; }
  });
}

function fcrRenderLog() {
  $('#fcr_log').innerHTML = FCR.log.length ? `<table class="fcr-logt"><thead><tr><th>Time</th><th>Shipment</th><th>Disruption</th><th>Your response</th><th>Recommended</th><th>Total cost</th><th>Transit / deadline</th><th>Result</th></tr></thead><tbody>
    ${FCR.log.map((e) => `<tr><td>${e.t.toLocaleTimeString()}</td><td>${esc(e.ref)}</td><td>${esc(e.crisis)}</td><td><b>${e.choice}</b></td><td>${e.rec}</td><td>${money(e.total)}</td>
      <td>${fcrDays(e.transit)}d / ${e.deadline}d</td><td>${e.optimal ? '<span class="pos">Optimal</span>' : e.ok ? '<span class="wrn">Acceptable</span>' : '<span class="neg">Breach</span>'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">No decisions yet.</p>';
}

function fcrRenderAssumptions() {
  const A = FCR.A, C = A.crisis, lane = fcrLane();
  const num = (path, v, step = 1) => `<input type="number" class="fa-in" data-p="${path}" value="${v}" step="${step}" min="0" />`;
  const legRows = FCR_KEYS.map((key) => fcrLegKey(key, lane)).map((k) => A.legs[k].map((l, i) => `<tr><td>${i === 0 ? `<b>${k === 'multiSea' ? 'Multimodal (sea + inland rail)' : FCR_SHORT[k]}</b>` : ''}</td><td>${l.mode === 'OCEAN' ? 'SEA' : l.mode}${l.main ? ' (main)' : ''}</td>
    <td>${num(`legs.${k}.${i}.rate`, l.rate, 0.005)}</td><td>${num(`legs.${k}.${i}.days`, l.days, 0.5)}</td><td>${num(`legs.${k}.${i}.km`, l.km, 10)}</td>
    <td>${i === 0 ? num(`handling.${k}.cost`, A.handling[k].cost, 10) : ''}</td><td>${i === 0 ? num(`handling.${k}.days`, A.handling[k].days, 0.5) : ''}</td></tr>`).join('')).join('');
  const hasCat = !!(FCR.carriers && FCR.carriers.OCEAN);
  $('#fcr_assumeBody').innerHTML = `
    <div class="fa-grid">
      <div><div class="fa-h">Disruption effects</div>
        <table class="fa-t"><tr><td>Port congestion — delay (days)</td><td>${num('crisis.congestion.delay', C.congestion.delay)}</td></tr>
          <tr><td>Port congestion — storage charge (USD)</td><td>${num('crisis.congestion.charge', C.congestion.charge, 10)}</td></tr>
          <tr><td>Rerouting — spill-over delay at alt. port (days)</td><td>${num('crisis.congestion.spill', C.congestion.spill, 0.5)}</td></tr>
          <tr><td>Customs hold — delay (days)</td><td>${num('crisis.customs.delay', C.customs.delay)}</td></tr>
          <tr><td>Customs hold — handling charge (USD)</td><td>${num('crisis.customs.charge', C.customs.charge, 10)}</td></tr>
          <tr><td>Fuel surge — freight increase (%)</td><td>${num('crisis.fuel.pct', C.fuel.pct)}</td></tr>
          <tr><td>Urgent delivery — new deadline (days)</td><td>${num('crisis.urgent.deadline', C.urgent.deadline)}</td></tr></table></div>
      <div><div class="fa-h">Economics &amp; emissions</div>
        <table class="fa-t"><tr><td>Inventory carrying rate (% of value / yr)</td><td>${num('econ.carry', A.econ.carry)}</td></tr>
          <tr><td>Late-delivery penalty (% of value / day)</td><td>${num('econ.penalty', A.econ.penalty, 0.1)}</td></tr>
          <tr><td>CO₂ factors (g per tonne-km)</td><td class="muted">Sea ${CO2_FACTOR.OCEAN} · Rail ${CO2_FACTOR.RAIL} · Road ${CO2_FACTOR.ROAD} · Air ${CO2_FACTOR.AIR}<br/>shared with the KPI Control Tower</td></tr></table>
        <label class="fa-tariff"><input type="checkbox" id="fcr_tariff" ${FCR.tariff ? 'checked' : ''} ${hasCat ? '' : 'disabled'} />
          Price the main sea / air legs with the <b>Booking service's carrier tariff</b> (cheapest carrier per mode, same rule the Booking service uses; +$150 booking handling)
          ${hasCat ? '' : '<span class="neg"> — catalogue unavailable</span>'}</label></div>
    </div>
    <div class="fa-h">Route legs — reference lane Shanghai → Hamburg <span class="muted">(leg cost = rate × shipment weight)</span></div>
    <div class="fcr-tbl-wrap"><table class="fa-legs"><thead><tr><th>Option</th><th>Leg</th><th>Rate (USD/kg)</th><th>Days</th><th>Km</th><th>Handling (USD)</th><th>Handling (days)</th></tr></thead><tbody>${legRows}</tbody></table></div>
    <div class="fa-foot"><button class="btn-ghost" id="fcr_defaults">↺ Restore default assumptions</button>
      <span class="muted">Defaults are illustrative values chosen for a classroom simulation, not market quotes.</span></div>`;
  $$('#fcr_assumeBody .fa-in').forEach((el) => el.addEventListener('change', () => {
    const parts = el.dataset.p.split('.'); let o = FCR.A;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    const v = parseFloat(el.value); o[parts[parts.length - 1]] = isNaN(v) || v < 0 ? 0 : v;
    fcrRender(false);
  }));
  const t = $('#fcr_tariff'); if (t) t.addEventListener('change', () => { FCR.tariff = t.checked; fcrRender(false); });
  $('#fcr_defaults').addEventListener('click', () => { FCR.A = JSON.parse(JSON.stringify(FCR_DEFAULTS)); FCR.tariff = false; fcrSyncWeights(); fcrRender(); });
}

function fcrSyncWeights() {
  const w = FCR.A.weights;
  [['Cost', 'cost'], ['Time', 'time'], ['Co2', 'co2']].forEach(([id, k]) => { $('#fcr_w' + id).value = w[k]; $('#fcr_w' + id + 'V').textContent = w[k] + '%'; });
}

function fcrSyncInputs() {
  const S = FCR.ship;
  $('#fcr_deadline').value = S.deadline; $('#fcr_budget').value = S.budget;
  $('#fcr_value').value = S.value; $('#fcr_weight').value = S.weightKg;
  $('#fcr_srcNote').innerHTML = S.source === 'demo'
    ? 'Demonstration shipment with illustrative values. Edit any field — every result recalculates instantly.'
    : 'Cargo, value, weight, lane and mode loaded from the Order Management service (live order record). The order record has no deadline or budget, so they default to the original plan + 2 days and + 20% — edit them freely.';
}

function fcrRender(full = true) {
  fcrRenderManifest();
  fcrRenderCrises();
  const on = !!FCR.crisis;
  $('#fcr_after').classList.toggle('fcr-locked', !on);
  $('#fcr_placeholder').style.display = on ? 'none' : '';
  if (on) {
    const M = fcrCompute();
    fcrRenderOptions(M); fcrRenderTable(M); fcrRenderOutcome(M);
  }
  fcrRenderLog();
  if (full) fcrRenderAssumptions();
}

async function initCrisisRoom() {
  if (!FCR.ready) {
    FCR.ready = true;
    fcrSyncInputs(); fcrSyncWeights();
    [['fcr_deadline', 'deadline'], ['fcr_budget', 'budget'], ['fcr_value', 'value'], ['fcr_weight', 'weightKg']].forEach(([id, k]) => {
      $('#' + id).addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (!isNaN(v) && v > 0) { FCR.ship[k] = v; fcrRender(false); } });
    });
    [['Cost', 'cost'], ['Time', 'time'], ['Co2', 'co2']].forEach(([id, k]) => $('#fcr_w' + id).addEventListener('input', (e) => {
      FCR.A.weights[k] = +e.target.value; $('#fcr_w' + id + 'V').textContent = e.target.value + '%'; fcrRender(false);
    }));
    $('#fcr_reset').addEventListener('click', () => {
      FCR.crisis = null; FCR.choice = null; FCR.customsResolved = false;
      FCR.ship = FCR.ship.source === 'demo' ? { ...FCR_DEMO } : { ...FCR.ship, ...FCR.ship.orig };
      fcrSyncInputs(); fcrRender();
    });
    $('#fcr_source').addEventListener('change', (e) => {
      const v = e.target.value;
      if (v === 'demo') FCR.ship = { ...FCR_DEMO };
      else {
        const s = FCR.orders.find((x) => x.id === v); if (!s) return;
        FCR.ship = { source: 'order', id: s.id, ref: s.reference, origin: s.origin, destination: s.destination, cargo: s.description || '—',
          mode: s.mode, status: s.status, value: s.goodsValue || 0, weightKg: s.weightKg || 1000, deadline: 999, budget: 1e9 };
        FCR.crisis = null;
        // The order record has no deadline/budget fields: derive planning defaults
        // from the original plan (transit + 2 days buffer, cost + 20% headroom).
        const base = fcrBaseline();
        FCR.ship.deadline = Math.ceil(base.transit - 1e-9) + 2;
        FCR.ship.budget = Math.ceil(base.total * 1.2 / 100) * 100;
        FCR.ship.orig = { value: FCR.ship.value, weightKg: FCR.ship.weightKg, deadline: FCR.ship.deadline, budget: FCR.ship.budget };
      }
      FCR.crisis = null; FCR.choice = null; FCR.customsResolved = false;
      fcrSyncInputs(); fcrRender();
    });
    try { FCR.carriers = await api('/carriers'); } catch { FCR.carriers = null; }
  }
  // refresh the order list every visit (live data)
  try {
    FCR.orders = (await api('/shipments')) || [];
    const sel = $('#fcr_source'), cur = sel.value;
    sel.innerHTML = '<option value="demo">Demonstration shipment — FR-2026-001 (illustrative)</option>'
      + (FCR.orders.length ? `<optgroup label="Existing orders (live)">${FCR.orders.map((s) => `<option value="${s.id}">${esc(s.reference)} · ${esc(s.origin)} → ${esc(s.destination)} · ${esc(s.description || '')} · ${esc((s.status || '').replace(/_/g, ' '))}</option>`).join('')}</optgroup>` : '');
    sel.value = FCR.orders.some((s) => s.id === cur) ? cur : 'demo';
  } catch { /* orders unavailable: demo still works */ }
  fcrRender();
}

// ---- Ask OptiFreight (AI assistant) --------------------------------------------
// A natural-language assistant that answers from the platform's own live data
// (shipments, overviews, health, workflow) plus a knowledge base of the
// architecture. Runs fully in the browser — no external model or API key.
const AI = { ships: [], ovById: {}, health: [], stats: null, loaded: false, loading: null };

async function aiLoadContext(force = false) {
  if (AI.loaded && !force) return AI;
  if (AI.loading) return AI.loading;
  AI.loading = (async () => {
    try { AI.ships = await api('/shipments'); } catch { AI.ships = AI.ships || []; }
    const ovs = await Promise.all(AI.ships.map((s) => api('/overview/' + s.id).catch(() => null)));
    AI.ovById = {}; ovs.forEach((o) => { if (o && o.shipment) AI.ovById[o.shipment.id] = o; });
    try { const h = await api('/health/services'); AI.health = h.services || []; } catch { /* keep */ }
    try { AI.stats = await api('/workflow/stats'); } catch { /* keep */ }
    AI.loaded = true; AI.loading = null;
    return AI;
  })();
  return AI.loading;
}

function aiNum(n) { return `<span class="ai-num">${esc(String(n))}</span>`; }
function aiMoney(n) { return `<span class="ai-num">${money(n)}</span>`; }
function aiLink(id, text) { return `<a class="ai-link" onclick="showView('assistant');openDrawer('${id}')">${esc(text)}</a>`; }

function aiMetrics() {
  const m = { count: AI.ships.length, tradeValue: 0, dutyTax: 0, totalLanded: 0, totalGoods: 0,
    docs: 0, lc: 0, byStatus: {}, byMode: {}, lane: {}, carrier: {}, held: [], delivered: [], transit: [] };
  for (const s of AI.ships) {
    m.tradeValue += s.goodsValue || 0;
    m.byStatus[s.status] = (m.byStatus[s.status] || 0) + 1;
    m.byMode[s.mode] = (m.byMode[s.mode] || 0) + 1;
    const lane = `${s.origin} → ${s.destination}`;
    m.lane[lane] = (m.lane[lane] || 0) + (s.goodsValue || 0);
    if (s.status === 'ON_HOLD') m.held.push(s);
    else if (s.status === 'DELIVERED') m.delivered.push(s);
    else if (['IN_TRANSIT', 'BOOKED', 'DOCUMENTS_READY'].includes(s.status)) m.transit.push(s);
    const ov = AI.ovById[s.id];
    const comp = ov && ov.screening && ov.screening.breakdown;
    if (comp && comp.breakdown) {
      const b = comp.breakdown;
      m.dutyTax += (b.duty || 0) + (b.importVat || 0);
      if (comp.landedCost && s.goodsValue > 1000) { m.totalLanded += comp.landedCost; m.totalGoods += s.goodsValue; }
    }
    if (ov && Array.isArray(ov.documents)) m.docs += ov.documents.length;
    if (ov && ov.letterOfCredit && !ov.letterOfCredit.error) m.lc++;
    const bk = ov && ov.booking && !ov.booking.error ? ov.booking : null;
    if (bk && bk.carrier) m.carrier[bk.carrier] = (m.carrier[bk.carrier] || 0) + 1;
  }
  m.lanes = Object.keys(m.lane).length;
  return m;
}

function aiShipList(arr) {
  if (!arr.length) return '';
  const rows = arr.slice(0, 8).map((s) =>
    `<li><b>${esc(s.reference)}</b> · ${esc(s.origin)} → ${esc(s.destination)} · ${esc(s.description || 'cargo')} · ${money(s.goodsValue, s.currency)} ${aiLink(s.id, 'open')}</li>`).join('');
  return `<ul>${rows}</ul>${arr.length > 8 ? `<span class="muted">…and ${arr.length - 8} more</span>` : ''}`;
}

function aiShipDetail(s) {
  const ov = AI.ovById[s.id] || {};
  const sc = ov.screening && ov.screening.breakdown;
  let cost = '';
  if (s.status === 'ON_HOLD') cost = ` It is <b>ON HOLD</b> — ${esc(s.compliance?.reason || 'blocked by screening')}.`;
  else if (sc && sc.breakdown) cost = ` Landed cost ${aiMoney(sc.landedCost)} (duty ${(sc.dutyRate * 100).toFixed(1)}%, VAT ${(sc.vatRate * 100).toFixed(0)}%).`;
  const bk = ov.booking && !ov.booking.error ? ov.booking : null;
  const lc = ov.letterOfCredit && !ov.letterOfCredit.error ? ov.letterOfCredit : null;
  return `<b>${esc(s.reference)}</b> — ${esc(s.description || 'cargo')}, ${esc(s.origin)} → ${esc(s.destination)} by ${esc(s.mode)} (${esc(s.incoterm)}). ` +
    `Value ${aiMoney(s.goodsValue)}, status <b>${esc(s.status.replace(/_/g, ' '))}</b>.${cost}` +
    `${bk ? ` Carrier: ${esc(bk.carrier)}.` : ''}${lc ? ` LC ${esc(lc.lc_number)} (${esc(lc.status)}).` : ''} ${aiLink(s.id, 'open full detail →')}`;
}

// Architecture knowledge base. `safe:true` answers whenever the term appears;
// others answer only when the question is clearly a definition ("what is…").
const AI_CONCEPTS = [
  { k: ['supply chain management', 'global supply chain', 'gscm', 'what is scm'], safe: false, a: `<b>Global Supply Chain Management</b> is the end-to-end coordination of sourcing, production, trade compliance, transportation, finance and delivery across borders. OptiFreight is a GSCM <b>control tower</b> that plans, optimizes and executes international multimodal orders with live visibility and KPI control.` },
  { k: ['control tower'], safe: true, a: `A <b>control tower</b> is a single command centre with end-to-end supply-chain visibility — it surfaces live KPIs (OTIF, cost-to-serve, CO₂) and routes exceptions (customs holds, LC approvals) to the right desk. OptiFreight's Overview + KPI Control Tower views are exactly this.` },
  { k: ['scor'], safe: true, a: `<b>SCOR</b> (Supply Chain Operations Reference) breaks a supply chain into <b>Plan · Source · Make · Deliver · Return</b>. OptiFreight maps to all five: Plan (order intake), Source (customs + finance), Make (documentation), Deliver (routing + tracking), Return (exception handling).` },
  { k: ['otif', 'on-time in-full', 'on time in full', 'perfect order'], safe: true, a: `<b>OTIF</b> (On-Time In-Full) and the <b>Perfect Order Rate</b> are the headline service KPIs — the share of orders delivered on time, complete and without exception. The KPI Control Tower computes both live across every order.` },
  { k: ['multimodal', 'route optim', 'optimis', 'optimiz', 'transport mode', 'modal shift'], safe: true, a: `<b>Multimodal route optimization</b> is OptiFreight's core: for any lane it generates alternatives (ocean, ocean+rail, rail land-bridge, sea-air, air) and scores each on <b>cost, transit time, CO₂ and reliability</b>, then recommends the optimal route for your priorities. Open the <b>Route Optimizer</b>.` },
  { k: ['bullwhip'], safe: true, a: `The <b>bullwhip effect</b> is how small demand swings amplify upstream in a supply chain. OptiFreight fights it with end-to-end visibility — every tier sees the same live order and status instead of guessing from the tier next to it.` },
  { k: ['lead time', 'cycle time', 'order cycle'], safe: true, a: `<b>Order cycle / lead time</b> is how long an order takes from placement to delivery. OptiFreight tracks it per order (booking ETD→ETA plus handling) and reports the average in the KPI Control Tower — the key driver of inventory and cash.` },
  { k: ['cash-to-cash', 'cash to cash', 'c2c', 'working capital'], safe: true, a: `<b>Cash-to-cash cycle time</b> is the days between paying suppliers and getting paid by customers. OptiFreight models it from transit time plus trade-finance settlement (the Letter of Credit), so you can see the working-capital impact of a routing choice.` },
  { k: ['cost-to-serve', 'cost to serve', 'landed cost'], safe: true, a: `<b>Cost-to-serve / landed cost</b> is the true total cost of delivering an order: goods + freight + insurance + duty + import VAT + brokerage. OptiFreight computes it on a CIF basis per order and tracks cost-to-serve % in the Control Tower.` },
  { k: ['resilience', 'risk', 'disruption'], safe: true, a: `<b>Supply-chain resilience</b> is the ability to absorb disruption. OptiFreight builds it in: a customs hold raises an exception instead of silently failing, the Route Optimizer offers alternative modes when a lane is risky, and reliability is scored on every route.` },
  { k: ['carbon', 'co2', 'co₂', 'emission', 'sustainab', 'green'], safe: true, a: `OptiFreight estimates <b>CO₂</b> per order from distance, mode and weight, and reports the footprint by mode in the Control Tower. The Route Optimizer lets you weight CO₂ in the decision — the basis for a <b>modal shift</b> to lower-carbon transport.` },
  { k: ['letter of credit', 'letters of credit', 'ucp 600', 'ucp600', 'trade finance'], safe: false, a: `A <b>Letter of Credit (LC)</b> is a bank's guarantee to pay the seller once shipping terms are met (UCP 600). It's the supply chain's cash-flow lever — OptiFreight raises an LC, routes it to the Trade Finance desk for approval, and factors it into cash-to-cash.` },
  { k: ['incoterm'], safe: true, a: `<b>Incoterms 2020</b> (FOB, CIF, DDP, …) define who pays freight and insurance and where risk passes between buyer and seller. OptiFreight uses the Incoterm to set the customs valuation basis when it computes landed cost.` },
  { k: ['hs code', 'harmonized', 'harmonised', 'hs classification'], safe: true, a: `An <b>HS code</b> (Harmonized System) classifies a product for customs and sets its duty rate. OptiFreight looks up the HS code to compute duty and import VAT for every order.` },
  { k: ['denied party', 'sanction', 'screening', 'compliance'], safe: true, a: `<b>Denied-party / sanctions screening</b> checks both trading parties against watch-lists and sanctioned countries — a core trade-compliance control. A match puts the order <b>ON HOLD</b> as an exception on the Customs Desk.` },
  { k: ['bill of lading', 'b/l', 'commercial invoice', 'certificate of origin', 'packing list', 'trade document'], safe: true, a: `OptiFreight auto-generates the standard <b>trade documents</b> once an order is booked: Bill of Lading, Commercial Invoice, Certificate of Origin and Packing List — the paperwork that moves goods and releases payment.` },
  { k: ['visibility', 'track and trace', 'track-and-trace', 'tracking'], safe: true, a: `<b>End-to-end visibility</b> (track-and-trace) means every order's live status is known at all times. OptiFreight records milestones per order and shows the whole network on the Network Map and Order Pipeline.` },
];

function aiAnswer(raw) {
  const q = raw.toLowerCase().trim();
  const m = aiMetrics();
  const has = (...k) => k.some((w) => q.includes(w));
  const isDef = /(what is|what's|whats|what are|explain|define|how does|how do|tell me about|meaning of|what do you mean)/.test(q);

  if (!q) return { html: `Ask me anything about the platform.` };
  if (/^(hi|hey|hello|yo|hiya|sup|namaste)\b/.test(q) || q === 'help' || has('what can you do', 'what can i ask'))
    return { html: `I'm the OptiFreight assistant. I can answer about <b>orders</b> (counts, values, a specific reference), <b>live supply-chain KPIs</b> (OTIF, trade value, cost-to-serve, CO₂, lanes), <b>multimodal route optimization</b>, and GSCM concepts (SCOR, bullwhip, lead time, cash-to-cash, resilience…). Try a suggestion below.` };

  // project overview
  if (has('what is optifreight', 'what is this project', 'about the project', 'about optifreight', 'tell me about optifreight', 'what is the project', 'what does optifreight', 'describe the project', 'describe optifreight'))
    return { html: `<b>OptiFreight</b> is a <b>Global Supply Chain Management control tower</b> for international multimodal trade. It plans, screens &amp; clears customs, <b>optimizes the multimodal route</b> (cost / time / CO₂ / reliability), finances and delivers every order end-to-end — with live KPIs (OTIF, cost-to-serve, cash-to-cash, CO₂), exception handling on the Customs and Trade Finance desks, and full network visibility.`, cite: 'OptiFreight overview' };

  // list / which functions
  if (has('function', 'functions', 'module', 'modules', 'service', 'services', 'capabilit') && has('list', 'what are', 'which', 'name the', 'how many', 'all the'))
    return { html: `OptiFreight integrates ${aiNum(8)} supply-chain functions:<ul>${Object.entries(SERVICE_META).map(([k, v]) => `<li><b>${v.label}</b> — ${v.role}</li>`).join('')}</ul>`, cite: 'source: control tower' };

  // service health
  if (has('healthy', 'health', ' up', 'are up', 'running', 'are the services', 'services down', 'is everything up', 'all up')) {
    const up = AI.health.filter((s) => s.status === 'UP').length;
    const tot = Object.keys(SERVICE_META).length;
    const down = AI.health.filter((s) => s.status !== 'UP').map((s) => s.service);
    return { html: `${aiNum(up + '/' + tot)} services are healthy right now.${down.length ? ` Down: <b>${esc(down.join(', '))}</b>.` : ' All services are up ✅'}`, cite: 'source: /api/health/services' };
  }

  // a specific service ("what does compliance do")
  for (const [key, meta] of Object.entries(SERVICE_META)) {
    if (q.includes(key) && has('what does', 'what is', 'role', 'responsib', 'handle', 'do', 'does', 'for')) {
      const extra = AI_CONCEPTS.find((c) => key === 'finance' ? c.k.includes('letter of credit') : null);
      return { html: `The <b>${key}</b> service (port :${meta.port}) — ${meta.role}.${extra ? ' ' + extra.a : ''}`, cite: 'source: service registry' };
    }
  }

  // specific shipment by reference
  const refMatch = raw.match(/opf[-\s]?\d{3,4}[-\s]?\d+/i);
  if (refMatch) {
    const norm = (x) => String(x).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const key = norm(refMatch[0]);
    const s = AI.ships.find((x) => norm(x.reference) === key) || AI.ships.find((x) => norm(x.reference).includes(key.replace(/^OPF/, '')));
    if (s) return { html: aiShipDetail(s) };
    return { html: `I couldn't find a shipment matching <b>${esc(refMatch[0])}</b>. It may not be loaded yet.` };
  }

  // ----- live metrics -----
  if (has('trade value', 'value moved', 'total value', 'total trade', 'how much value', 'worth of goods', 'goods value'))
    return { html: `The platform has moved ${aiMoney(m.tradeValue)} of trade value across ${aiNum(m.count)} shipments.`, cite: 'source: /api/shipments' };

  if (has('duty', 'tax', 'tariff', 'customs collected') && (has('how much', 'total', 'collected', 'sum', 'raised', 'revenue') || !isDef))
    return { html: `${aiMoney(m.dutyTax)} in duty &amp; import tax has been computed across all cleared shipments.`, cite: 'source: compliance service' };

  if (has('on hold', 'held', 'hold', 'blocked', 'stuck', 'flagged')) {
    if (!m.held.length) return { html: `Nothing is on hold right now — every shipment cleared compliance ✅` };
    const ask = has('which', 'show', 'list', 'what ship', 'what are', 'name');
    return { html: `${aiNum(m.held.length)} shipment${m.held.length > 1 ? 's are' : ' is'} on hold.${ask || m.held.length <= 5 ? aiShipList(m.held) : ' Ask “which shipments are on hold?” to list them.'}`, cite: 'source: /api/shipments' };
  }

  if (has('delivered')) {
    const ask = has('which', 'show', 'list', 'what');
    return { html: `${aiNum(m.delivered.length)} shipment${m.delivered.length === 1 ? ' has' : 's have'} been delivered.${ask ? aiShipList(m.delivered) : ''}`, cite: 'source: /api/shipments' };
  }

  if (has('in transit', 'transit', 'moving', 'en route', 'on the way', 'shipping now')) {
    const ask = has('which', 'show', 'list', 'what');
    return { html: `${aiNum(m.transit.length)} shipment${m.transit.length === 1 ? ' is' : 's are'} in transit (booked, documents ready or sailing).${ask ? aiShipList(m.transit) : ''}`, cite: 'source: /api/shipments' };
  }

  if (has('letter of credit', 'letters of credit', ' lc', 'lc ', 'credit') && (has('how many', 'number', 'count', 'issued', 'pending', 'active', 'total') || !isDef))
    return { html: `${aiNum(m.lc)} Letter${m.lc === 1 ? '' : 's'} of Credit ${m.lc === 1 ? 'has' : 'have'} been raised. Open the <b>Trade Finance</b> portal to approve or reject the pending ones.`, cite: 'source: finance service' };

  if (has('document', 'documents', 'docs', 'bill of lading', 'invoice', 'paperwork') && (has('how many', 'number', 'count', 'total', 'generated') || !isDef))
    return { html: `${aiNum(m.docs)} trade documents (Bills of Lading, invoices, CoO, packing lists) have been generated across all shipments.`, cite: 'source: documentation service' };

  if (has('lane', 'lanes', 'route', 'routes', 'corridor')) {
    const top = Object.entries(m.lane).sort((a, b) => b[1] - a[1])[0];
    if (has('top', 'busiest', 'biggest', 'highest', 'most') && top)
      return { html: `The top trade lane by value is <b>${esc(top[0])}</b> at ${aiMoney(top[1])}.`, cite: 'source: /api/shipments' };
    return { html: `The platform is running ${aiNum(m.lanes)} distinct trade lanes.${top ? ` The biggest by value is <b>${esc(top[0])}</b> (${money(top[1])}).` : ''}`, cite: 'source: /api/shipments' };
  }

  if (has('highest', 'biggest', 'largest', 'most expensive', 'max value', 'top shipment', 'priciest', 'most valuable')) {
    const top = [...AI.ships].sort((a, b) => (b.goodsValue || 0) - (a.goodsValue || 0))[0];
    if (!top) return { html: `There are no shipments yet.` };
    return { html: `The highest-value shipment is ${aiShipDetail(top)}` };
  }

  if (has('mode', 'ocean', 'air ', 'by sea', 'transport split', 'how do they ship')) {
    const parts = Object.entries(m.byMode).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<b>${esc(k)}</b> ${v}`).join(', ');
    return { html: `Transport mode split: ${parts || '—'}.`, cite: 'source: /api/shipments' };
  }

  if (has('customs', 'awaiting customs', 'customs queue', 'customs desk')) {
    const n = (AI.stats && AI.stats.openByRole && AI.stats.openByRole.CUSTOMS) || m.held.length;
    return { html: `${aiNum(n)} task${n === 1 ? '' : 's'} ${n === 1 ? 'is' : 'are'} waiting on the <b>Customs Desk</b>.${m.held.length ? aiShipList(m.held) : ''}`, cite: 'source: workflow service' };
  }
  if (has('approval', 'approvals', 'pending lc', 'awaiting approval', 'bank queue', 'bank desk')) {
    const n = (AI.stats && AI.stats.openByRole && AI.stats.openByRole.BANK) || 0;
    return { html: `${aiNum(n)} Letter${n === 1 ? '' : 's'} of Credit ${n === 1 ? 'is' : 'are'} awaiting the bank's approval on the <b>Trade Finance</b> desk.`, cite: 'source: workflow service' };
  }

  // generic "how many shipments"
  if (has('shipment', 'shipments', 'consignment', 'consignments') && has('how many', 'number of', 'count', 'total', 'do we have', 'are there'))
    return { html: `There ${m.count === 1 ? 'is' : 'are'} ${aiNum(m.count)} shipment${m.count === 1 ? '' : 's'} in the platform — ${aiNum(m.delivered.length)} delivered, ${aiNum(m.transit.length)} in transit, ${aiNum(m.held.length)} on hold.`, cite: 'source: /api/shipments' };

  // ----- architecture concepts -----
  let best = null, bestScore = 0;
  for (const c of AI_CONCEPTS) {
    const score = c.k.reduce((n, kw) => n + (q.includes(kw) ? kw.length : 0), 0);
    if (score > bestScore && (c.safe || isDef)) { bestScore = score; best = c; }
  }
  if (best) return { html: best.a, cite: 'OptiFreight knowledge base' };

  // ----- fuzzy shipment search -----
  const words = q.split(/\s+/).filter((w) => w.length > 2 && !['the', 'how', 'many', 'what', 'show', 'list', 'are', 'and', 'for', 'about', 'with'].includes(w));
  if (words.length) {
    const hits = AI.ships.filter((s) => {
      const hay = [s.reference, s.origin, s.destination, s.description, s.shipper?.name, s.consignee?.name, s.mode, s.incoterm].join(' ').toLowerCase();
      return words.some((w) => hay.includes(w));
    });
    if (hits.length) return { html: `I found ${aiNum(hits.length)} shipment${hits.length > 1 ? 's' : ''} matching that:${aiShipList(hits)}` };
  }

  return { html: `I'm not sure about that one. I answer best on <b>orders</b>, <b>supply-chain KPIs</b>, <b>route optimization</b>, and GSCM concepts. Try: “how many orders are on hold?”, “what's the total trade value?”, or “explain multimodal route optimization”.` };
}

// ---- assistant chat UI ----
function aiScroll() { const c = $('#aiChat'); if (c) c.scrollTop = c.scrollHeight; }
function aiPush(role, html) {
  const c = $('#aiChat'); if (!c) return;
  const el = document.createElement('div');
  el.className = 'ai-msg ' + role;
  el.innerHTML = `<div class="ai-avatar">${role === 'bot' ? '✦' : 'You'}</div><div class="ai-bubble">${html}</div>`;
  c.appendChild(el); aiScroll();
  return el;
}
function aiTyping() {
  const c = $('#aiChat'); if (!c) return null;
  const el = document.createElement('div');
  el.className = 'ai-msg bot';
  el.innerHTML = `<div class="ai-avatar">✦</div><div class="ai-bubble ai-typing"><span></span><span></span><span></span></div>`;
  c.appendChild(el); aiScroll();
  return el;
}
function renderSuggest(list) {
  const host = $('#aiSuggest'); if (!host) return;
  host.innerHTML = list.map((t) => `<button type="button" class="ai-chip">${esc(t)}</button>`).join('');
  $$('#aiSuggest .ai-chip').forEach((b) => b.addEventListener('click', () => aiAsk(b.textContent)));
}
async function aiAsk(raw) {
  const q = String(raw || '').trim();
  if (!q) return;
  aiPush('user', esc(q));
  const input = $('#aiInput'); if (input) input.value = '';
  const typing = aiTyping();
  await aiLoadContext();
  const delay = 420 + Math.random() * 480;
  setTimeout(() => {
    let res;
    try { res = aiAnswer(q); } catch (e) { res = { html: 'Sorry — I hit an error answering that.' }; }
    if (typing) typing.remove();
    aiPush('bot', res.html + (res.cite ? `<span class="ai-cite">${esc(res.cite)}</span>` : ''));
  }, delay);
}
window.aiAsk = aiAsk;

let aiBooted = false;
async function loadAssistant() {
  if (!aiBooted) {
    aiBooted = true;
    aiPush('bot', `Hi! I'm the <b>OptiFreight assistant</b>. Ask me about any order, the live supply-chain KPIs, multimodal route optimization, or how the control tower works.`);
    renderSuggest([
      'How many orders are on hold?', "What's the total trade value?", 'What is OTIF?',
      'Explain multimodal route optimization', 'What is the SCOR model?', 'Highest-value order', 'What is cash-to-cash?',
    ]);
  }
  aiLoadContext(true);
  setTimeout(() => { const i = $('#aiInput'); if (i) i.focus(); }, 80);
}
const aiFormEl = $('#aiForm');
if (aiFormEl) aiFormEl.addEventListener('submit', (e) => { e.preventDefault(); aiAsk($('#aiInput').value); });

// ---- Boot -----------------------------------------------------------------
loadReference();
loadHealth();
refreshBadges();
setInterval(refreshBadges, 5000);
setInterval(() => { if ($('#view-overview').classList.contains('active')) loadHealth(); }, 6000);
setInterval(() => { if ($('#view-events').classList.contains('active')) loadEvents(); }, 4000);
// Retry reference load until services are up.
let refTries = 0;
const refTimer = setInterval(() => { if (HS_CACHE.length || refTries++ > 20) return clearInterval(refTimer); loadReference(); }, 3000);
