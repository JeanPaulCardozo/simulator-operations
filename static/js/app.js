/* ============================================================
   Simulator Operations — Frontend Application
   ============================================================ */

// ── State ───────────────────────────────────────────────────
let FORECAST = null;
let WORKERS = [];
let USERS = [];
let ASSIGNMENTS = [];
let CURRENT_WORKER = null;
let LISTA_DATA = [];
let SELECTED_WORKERS = new Set();
const CHARTS = {};
const COLORS = {
  blue: '#3b82f6', green: '#10b981', amber: '#f59e0b',
  red: '#ef4444', purple: '#8b5cf6', cyan: '#06b6d4',
  navy: '#0f172a', slate: '#64748b',
};

// ── Init ────────────────────────────────────────────────────
// AUTH REQUIRED — moved to end of file after checkAuth() is defined

function setToday() {
  const today = new Date().toISOString().split('T')[0];
  const hdrDate = document.getElementById('hdr-date');
  if (hdrDate) hdrDate.textContent = formatDate(today);
  ['ingreso-fecha', 'lista-fecha'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = today;
  });
  const start = document.getElementById('disp-start');
  const end = document.getElementById('disp-end');
  if (start) start.value = today.slice(0, 8) + '01';
  if (end) end.value = today;
}

// ── API helpers ─────────────────────────────────────────────
// Includes token in all requests
async function api(path) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch('/api' + path, { headers });
  if (res.status === 401) {
    logout();
    throw new Error('Sesión expirada');
  }
  if (!res.ok) throw new Error(`API Error: ${res.status}`);
  return res.json();
}

async function apiPost(path, body) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch('/api' + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    logout();
    throw new Error('Sesión expirada');
  }
  if (!res.ok) throw new Error(`API Error: ${res.status}`);
  return res.json();
}

async function apiPut(path, body) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch('/api' + path, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    logout();
    throw new Error('Sesión expirada');
  }
  if (!res.ok) throw new Error(`API Error: ${res.status}`);
  return res.json();
}

// ── Tab switching ───────────────────────────────────────────
function showTab(name) {
  if (name === 'ingreso' && CURRENT_USER?.role === 'viewer') return;
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('tab-' + name);
  if (panel) panel.classList.add('active');
  const btns = document.querySelectorAll('.tab-btn');
  btns.forEach(b => {
    if (b.textContent.toLowerCase().includes(name.slice(0, 4))) b.classList.add('active');
  });
  // Lazy-load tab-specific data
  if (name === 'ingreso') loadIngreso();
  if (name === 'lista') loadLista();
  if (name === 'pronostico') renderForecastTab();
  if (name === 'otros') updateSimulation();
  if (name === 'disponibilidad') populateWorkerDropdown();
  if (name === 'usuarios') loadUsers();
  if (name === 'workers') loadWorkersTable();
}

// ── Load Forecast ───────────────────────────────────────────
async function loadForecast() {
  try {
    FORECAST = await api('/forecast');
    renderMainChart();
    renderRanking();
  } catch (e) {
    console.error('Forecast load error:', e);
  }
}

// ── Load Workers ────────────────────────────────────────────
async function loadWorkers() {
  try {
    WORKERS = await api('/workers');
  } catch (e) {
    console.error('Workers load error:', e);
  }
}

// ── Load Day Data (KPIs, distribution, timeline) ────────────
async function loadDayData(fecha) {
  if (!fecha) return;
  try {
    const [kpiData, dist, timeline] = await Promise.all([
      api('/kpis?fecha=' + fecha),
      api('/distribution?fecha=' + fecha),
      api('/timeline?fecha=' + fecha),
    ]);
    renderKPIs(kpiData.kpis);
    renderAlerts(kpiData.alerts);
    renderPieChart(dist);
    renderTimeline(timeline);
  } catch (e) {
    console.error('Day data load error:', e);
  }
}

// ── Render KPIs ─────────────────────────────────────────────
function renderKPIs(k) {
  const grid = document.getElementById('kpi-grid');
  if (!k || !k.total_roster) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon">📊</div><p>Sin datos para esta fecha</p></div>';
    return;
  }
  grid.innerHTML = `
    ${kpiCard('Bodega', k.bodega, k.pct_bodega + '% del roster', 'kpi-blue')}
    ${kpiCard('PBS', k.pbs, k.pct_pbs + '% del roster', 'kpi-purple')}
    ${kpiCard('Aforo', k.aforo, k.pct_aforo + '% del roster', 'kpi-amber')}
    ${kpiCard('C. Tráfico', k.c_trafico, k.pct_c_trafico + '% del roster', 'kpi-green')}
    ${kpiCard('Sin Prog.', k.sin_prog, k.pct_sin_prog + '% del roster', 'kpi-slate')}
    ${kpiCard('Ausentes', k.ausentes, k.pct_ausentes + '% del roster', 'kpi-red')}
    ${kpiCard('Roster Total', k.total_roster, k.activos + ' activos', 'kpi-blue')}
    ${kpiCard('Ociosos', k.ociosos, k.pct_ociosos + '% de activos', 'kpi-amber')}
  `;
}

function kpiCard(label, value, sub, cls) {
  const colorMap = {
    'kpi-blue': 'bg-blue-50 border-blue-200 text-blue-800',
    'kpi-purple': 'bg-purple-50 border-purple-200 text-purple-800',
    'kpi-amber': 'bg-amber-50 border-amber-200 text-amber-800',
    'kpi-green': 'bg-green-50 border-green-200 text-green-800',
    'kpi-slate': 'bg-slate-50 border-slate-200 text-slate-800',
    'kpi-red': 'bg-red-50 border-red-200 text-red-800',
  };
  return `<div class="bg-white rounded-lg border p-4 shadow-sm ${colorMap[cls] || colorMap['kpi-slate']}">
    <div class="text-sm font-medium text-slate-600">${label}</div>
    <div class="text-2xl font-bold mt-1">${value}</div>
    <div class="text-xs text-slate-500 mt-1">${sub}</div>
  </div>`;
}

// ── Render Alerts ───────────────────────────────────────────
function renderAlerts(alerts) {
  const c = document.getElementById('alerts-container');
  if (!alerts || !alerts.length) { c.innerHTML = ''; return; }
  c.innerHTML = alerts.map(a =>
    `<div class="flex items-center p-3 rounded-lg text-sm ${a.type === 'warning' ? 'bg-amber-50 border border-amber-200 text-amber-800' :
      a.type === 'error' ? 'bg-red-50 border border-red-200 text-red-800' :
        'bg-blue-50 border border-blue-200 text-blue-800'
    }">
      <span class="mr-2">${a.icon}</span>
      <span>${a.msg}</span>
    </div>`
  ).join('');
}

// ── Main Chart (demand + PMS3) ──────────────────────────────
function renderMainChart() {
  if (!FORECAST || !FORECAST.dates) return;
  const ctx = document.getElementById('ch-main');
  if (!ctx) return;
  if (CHARTS.main) CHARTS.main.destroy();

  CHARTS.main = new Chart(ctx, {
    type: 'line',
    data: {
      labels: FORECAST.dates.map(d => d.slice(5)),
      datasets: [
        {
          label: 'Demanda Real',
          data: FORECAST.values,
          borderColor: COLORS.blue,
          backgroundColor: COLORS.blue + '20',
          fill: true,
          tension: 0.3,
          pointRadius: 2,
          borderWidth: 2,
        },
        {
          label: 'PMS(3)',
          data: FORECAST.pms3,
          borderColor: COLORS.green,
          borderDash: [5, 3],
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 1.5,
        },
      ],
    },
    options: chartOpts('Tarjadores en Bodega'),
  });
}

// ── Ranking ─────────────────────────────────────────────────
function renderRanking() {
  if (!FORECAST || !FORECAST.ranking) return;
  const c = document.getElementById('ranking-container');
  c.innerHTML = '<div class="space-y-2">' +
    FORECAST.ranking.map((r, i) =>
      `<div class="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200 shadow-sm">
        <div class="flex items-center">
          <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold text-sm mr-3">${i + 1}</span>
          <span class="font-medium">${r[0]}</span>
        </div>
        <span class="font-mono font-bold text-lg">${r[1].toFixed(1)}%</span>
      </div>`
    ).join('') + '</div>';
}

// ── Pie Chart ───────────────────────────────────────────────
function renderPieChart(dist) {
  const ctx = document.getElementById('ch-pie');
  if (!ctx) return;
  if (CHARTS.pie) CHARTS.pie.destroy();
  const labels = Object.keys(dist);
  const values = Object.values(dist);
  const colors = labels.map(l => {
    if (l === 'BODEGA') return COLORS.blue;
    if (l === 'PBS') return COLORS.purple;
    if (l === 'AFORO') return COLORS.amber;
    if (l === 'C. TRAFICO') return COLORS.green;
    if (l === 'N/A') return '#cbd5e1';
    return COLORS.slate;
  });

  CHARTS.pie = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: '#fff' }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { padding: 12, usePointStyle: true, font: { size: 11 } } },
      },
      cutout: '60%',
    },
  });
}

// ── Timeline ────────────────────────────────────────────────
function renderTimeline(items) {
  const c = document.getElementById('timeline-container');
  if (!items || !items.length) {
    c.innerHTML = '<div class="text-center py-8"><div class="text-4xl mb-2">⏰</div><p class="text-slate-500">Sin citaciones</p></div>';
    return;
  }
  c.innerHTML = items.slice(0, 20).map(t =>
    `<div class="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200 shadow-sm mb-2">
      <span class="font-mono text-sm font-medium">${t.hora || '—'}</span>
      <span class="font-bold text-sm">${t.codigo}</span>
      <span class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${t.bodega ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-800'
    }">${t.frente}</span>
      <span class="text-xs text-slate-500">${t.terminal}</span>
    </div>`
  ).join('');
}

// ── Forecast Tab ────────────────────────────────────────────
function renderForecastTab() {
  if (!FORECAST) return;
  renderForecast30Chart();
  renderModelsChart();
  renderMetrics();
}

function renderForecast30Chart() {
  const ctx = document.getElementById('ch-forecast');
  if (!ctx || !FORECAST.future_dates_30) return;
  if (CHARTS.forecast) CHARTS.forecast.destroy();

  const labels = FORECAST.future_dates_30.map(d => d.slice(5));
  CHARTS.forecast = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'PMS(3)', data: FORECAST.future_pms3_30, borderColor: COLORS.green, tension: 0.3, borderWidth: 2, pointRadius: 2 },
        { label: 'PMS(5)', data: FORECAST.future_pmp_30, borderColor: COLORS.amber, tension: 0.3, borderWidth: 2, pointRadius: 2 },
        { label: 'SE', data: FORECAST.future_se_30, borderColor: COLORS.purple, tension: 0.3, borderWidth: 2, pointRadius: 2 },
        { label: 'Holt', data: FORECAST.future_holt_30, borderColor: COLORS.red, tension: 0.3, borderWidth: 2, pointRadius: 2 },
        { label: 'Reg. Lineal', data: FORECAST.future_rl_30, borderColor: COLORS.cyan, tension: 0.3, borderWidth: 2, pointRadius: 2 },
      ],
    },
    options: chartOpts('Pronóstico a 30 Días'),
  });
}

function renderModelsChart() {
  const ctx = document.getElementById('ch-models');
  if (!ctx) return;
  if (CHARTS.models) CHARTS.models.destroy();

  CHARTS.models = new Chart(ctx, {
    type: 'line',
    data: {
      labels: FORECAST.dates.map(d => d.slice(5)),
      datasets: [
        { label: 'Real', data: FORECAST.values, borderColor: COLORS.blue, backgroundColor: COLORS.blue + '15', fill: true, tension: 0.3, borderWidth: 2, pointRadius: 1 },
        { label: 'PMS(3)', data: FORECAST.pms3, borderColor: COLORS.green, tension: 0.3, borderWidth: 1.5, pointRadius: 0, borderDash: [4, 2] },
        { label: 'PMS(5)', data: FORECAST.pms5, borderColor: COLORS.amber, tension: 0.3, borderWidth: 1.5, pointRadius: 0, borderDash: [4, 2] },
        { label: 'SE', data: FORECAST.se_opt, borderColor: COLORS.purple, tension: 0.3, borderWidth: 1.5, pointRadius: 0, borderDash: [4, 2] },
        { label: 'Holt', data: FORECAST.holt, borderColor: COLORS.red, tension: 0.3, borderWidth: 1.5, pointRadius: 0, borderDash: [4, 2] },
        { label: 'RL', data: FORECAST.rl, borderColor: COLORS.cyan, tension: 0.3, borderWidth: 1.5, pointRadius: 0, borderDash: [4, 2] },
      ],
    },
    options: chartOpts('Modelos vs Real'),
  });
}

function renderMetrics() {
  if (!FORECAST.metrics) return;
  const c = document.getElementById('metrics-container');
  const m = FORECAST.metrics;
  let html = '<div class="table-container"><table><thead><tr><th>Modelo</th><th>Score</th><th>Detalles</th></tr></thead><tbody>';
  html += metricRow('PMS(3)', m.pms3.score, `MAE: ${m.pms3.mae} | Sesgo: ${m.pms3.sesgo}`);
  html += metricRow('PMS(5)', m.pms5.score, '—');
  html += metricRow('SE(α=' + (m.se_opt.alpha || '—') + ')', m.se_opt.score, `α óptimo: ${m.se_opt.alpha}`);
  html += metricRow('Holt', m.holt.score, '—');
  html += metricRow('Reg. Lineal', m.rl.score, `a=${m.rl.a} b=${m.rl.b} R²=${m.rl.r2}`);
  html += '</tbody></table></div>';
  c.innerHTML = html;
}

function metricRow(name, score, detail) {
  return `<tr><td class="font-bold">${name}</td><td class="font-mono">${score}%</td><td class="text-muted text-xs">${detail}</td></tr>`;
}

// ── Simulation (Otros Frentes) ──────────────────────────────
function updateSimulation() {
  const pbs = parseInt(document.getElementById('sl-pbs').value);
  const aforo = parseInt(document.getElementById('sl-aforo').value);
  const trafico = parseInt(document.getElementById('sl-trafico').value);
  document.getElementById('sl-pbs-val').textContent = pbs;
  document.getElementById('sl-aforo-val').textContent = aforo;
  document.getElementById('sl-trafico-val').textContent = trafico;

  const avgActive = FORECAST ? Math.round(FORECAST.values.reduce((a, b) => a + b, 0) / FORECAST.values.length) : 18;
  const bodega = Math.max(0, avgActive - pbs - aforo - trafico);
  document.getElementById('sim-bodega-val').textContent = bodega;

  // Chart
  const ctx = document.getElementById('ch-sim');
  if (!ctx) return;
  if (CHARTS.sim) CHARTS.sim.destroy();

  CHARTS.sim = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Bodega', 'PBS', 'Aforo', 'C. Tráfico'],
      datasets: [{
        data: [bodega, pbs, aforo, trafico],
        backgroundColor: [COLORS.blue + 'cc', COLORS.purple + 'cc', COLORS.amber + 'cc', COLORS.green + 'cc'],
        borderRadius: 6,
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, grid: { color: '#f1f5f9' } }, x: { grid: { display: false } } },
    },
  });
}

// ── Ingreso Diario ──────────────────────────────────────────
async function loadIngreso() {
  const fecha = document.getElementById('ingreso-fecha').value;
  if (!fecha) return;
  const container = document.getElementById('worker-grid-container');
  container.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando...</div>';

  try {
    ASSIGNMENTS = await api('/assignments?fecha=' + fecha);
    const assignMap = {};
    ASSIGNMENTS.forEach(a => { assignMap[a.worker_id] = a; });

    container.innerHTML = WORKERS.map(w => {
      const a = assignMap[w.id];
      const isAssigned = a && a.estado === 'TRABAJANDO';
      const isSelected = SELECTED_WORKERS.has(w.id);
      return `<div class="bg-white rounded-lg border border-slate-200 p-4 shadow-sm cursor-pointer hover:shadow-md transition ${isAssigned ? 'ring-2 ring-green-200' : ''} ${isSelected ? 'ring-2 ring-blue-500 bg-blue-50' : ''}" onclick="toggleWorkerSelection(${w.id})" data-worker-id="${w.id}">
        <div class="flex items-start justify-between mb-2">
          <div>
            <span class="font-semibold text-base">${w.codigo}</span>
            <div class="text-sm text-slate-500 mt-1">${w.nombre || ''}</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-sm text-slate-500">#${w.n_lista}</span>
            ${isSelected ? '<span class="text-blue-600 font-bold">✓</span>' : ''}
          </div>
        </div>
        <div class="mb-2">${a ? statusBadge(a.estado) : '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">SIN REGISTRO</span>'}</div>
        ${a ? `<div class="text-xs text-slate-600">${a.terminal || ''} ${a.hora_citacion || ''} ${a.frente || ''}</div>` : ''}
        <div class="mt-3 flex gap-2">
          <button class="flex-1 px-3 py-1.5 bg-blue-500 text-white text-xs font-semibold rounded hover:bg-blue-600 transition" onclick="event.stopPropagation(); openModal(${w.id}, '${w.codigo}', ${w.n_lista},'${w.nombre}')">Editar</button>
        </div>
      </div>`;
    }).join('');
    updateSelectionCount();
    filterWorkers();
  } catch (e) {
    container.innerHTML = '<div class="alert alert-danger"><span class="alert-icon">❌</span>Error al cargar asignaciones</div>';
  }
}

function statusBadge(estado) {
  const map = {
    'TRABAJANDO': 'bg-green-100 text-green-800',
    'SIN_PROG': 'bg-slate-100 text-slate-800',
    'VACACIONES': 'bg-amber-100 text-amber-800',
    'INCAPACIDAD': 'bg-red-100 text-red-800',
    'DISCIPLINARIA': 'bg-red-100 text-red-800',
    'PERMISO': 'bg-amber-100 text-amber-800',
    'CITA_MED': 'bg-purple-100 text-purple-800',
    'CURSO': 'bg-blue-100 text-blue-800',
  };
  return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${map[estado] || 'bg-slate-100 text-slate-800'}">${estado}</span>`;
}

// ── Worker Selection ────────────────────────────────────────
function toggleWorkerSelection(workerId) {
  if (SELECTED_WORKERS.has(workerId)) {
    SELECTED_WORKERS.delete(workerId);
  } else {
    SELECTED_WORKERS.add(workerId);
  }
  updateWorkerCard(workerId);
  updateSelectionCount();
}

function updateWorkerCard(workerId) {
  const card = document.querySelector(`[data-worker-id="${workerId}"]`);
  if (!card) return;

  const isSelected = SELECTED_WORKERS.has(workerId);
  card.classList.toggle('ring-2', isSelected);
  card.classList.toggle('ring-blue-500', isSelected);
  card.classList.toggle('bg-blue-50', isSelected);

  const checkmark = card.querySelector('.text-blue-600');
  if (isSelected) {
    if (!checkmark) {
      const span = document.createElement('span');
      span.className = 'text-blue-600 font-bold';
      span.textContent = '✓';
      card.querySelector('.flex.items-center.justify-between .flex.items-center.gap-2').appendChild(span);
    }
  } else {
    if (checkmark) checkmark.remove();
  }
}

function updateSelectionCount() {
  const count = document.getElementById('selection-count');
  if (count) {
    count.textContent = `${SELECTED_WORKERS.size} seleccionados`;
  }
}

function clearSelection() {
  SELECTED_WORKERS.clear();
  document.querySelectorAll('[data-worker-id]').forEach(card => {
    card.classList.remove('ring-2', 'ring-blue-500', 'bg-blue-50');
    const checkmark = card.querySelector('.text-blue-600');
    if (checkmark) checkmark.remove();
  });
  updateSelectionCount();
}

async function assignSelected() {
  if (SELECTED_WORKERS.size === 0) {
    alert('Selecciona al menos un trabajador');
    return;
  }

  const fecha = document.getElementById('ingreso-fecha').value;
  const mes = document.getElementById('ingreso-mes').value;
  const frente = document.getElementById('bulk-frente').value;
  const terminal = document.getElementById('bulk-terminal').value;
  const hora = document.getElementById('bulk-hora').value;
  const frenteNormalizado = (frente || '').trim().toUpperCase();

  const assignments = Array.from(SELECTED_WORKERS).map(workerId => ({
    worker_id: workerId,
    fecha,
    mes,
    terminal: terminal || null,
    hora_citacion: hora || null,
    frente: frente || 'N/A',
    estado: 'TRABAJANDO',
    bodega: frenteNormalizado === 'BODEGA',
  }));

  try {
    for (const assignment of assignments) {
      await apiPost('/assignments', assignment);
    }
    clearSelection();
    await loadIngreso();
    alert(`${assignments.length} asignaciones guardadas`);
  } catch (e) {
    alert('Error al guardar asignaciones: ' + e.message);
  }
}

function filterWorkers() {
  const searchTerm = document.getElementById('worker-search').value.toLowerCase();
  const cards = document.querySelectorAll('[data-worker-id]');

  cards.forEach(card => {
    const workerId = parseInt(card.dataset.workerId);
    const worker = WORKERS.find(w => w.id === workerId);
    if (!worker) return;

    const matches = !searchTerm ||
      worker.codigo.toLowerCase().includes(searchTerm) ||
      worker.n_lista.toString().includes(searchTerm);

    card.style.display = matches ? 'block' : 'none';
  });
}

// ── Modal ───────────────────────────────────────────────────
function openModal(workerId, codigo, nLista, nombre) {
  CURRENT_WORKER = { id: workerId, codigo, n_lista: nLista };
  document.getElementById('modal-title').textContent = `Asignar: ${codigo} - ${nombre}`;

  // Pre-fill if existing
  const existing = ASSIGNMENTS.find(a => a.worker_id === workerId);
  if (existing) {
    document.getElementById('m-terminal').value = existing.terminal || '';
    document.getElementById('m-hora').value = existing.hora_citacion || '';
    document.getElementById('m-frente').value = existing.frente || 'N/A';
    document.getElementById('m-estado').value = existing.estado || 'SIN_PROG';
document.getElementById('m-bodega').checked =
  existing.bodega || (existing.frente || '').trim().toUpperCase() === 'BODEGA';  } else {
    document.getElementById('m-terminal').value = '';
    document.getElementById('m-hora').value = '';
    document.getElementById('m-frente').value = 'N/A';
    document.getElementById('m-estado').value = 'SIN_PROG';
    document.getElementById('m-bodega').checked = false;
  }

  document.getElementById('modal-assign').classList.remove('hidden');
  document.getElementById('modal-assign').classList.add('flex');
}

function closeModal() {
  document.getElementById('modal-assign').classList.add('hidden');
  document.getElementById('modal-assign').classList.remove('flex');
  CURRENT_WORKER = null;
}

async function saveAssignment() {
  if (!CURRENT_WORKER) return;

  const fecha = document.getElementById('ingreso-fecha').value;
  const mes = document.getElementById('ingreso-mes').value;
  const frente = document.getElementById('m-frente').value;

  const payload = {
    worker_id: CURRENT_WORKER.id,
    fecha,
    mes,
    terminal: document.getElementById('m-terminal').value,
    hora_citacion: document.getElementById('m-hora').value || null,
    frente,
    estado: document.getElementById('m-estado').value,
    bodega:
      document.getElementById('m-bodega').checked ||
      frente.trim().toUpperCase() === 'BODEGA',
  };

  try {
    await apiPost('/assignments', payload);
    closeModal();
    await loadIngreso();
  } catch (e) {
    alert('Error al guardar: ' + e.message);
  }
}

// Auto-set bodega checkbox when frente changes
document.getElementById('m-frente')?.addEventListener('change', function () {
  document.getElementById('m-bodega').checked = this.value === 'BODEGA';
});

// Auto-set estado when terminal changes
document.getElementById('m-terminal')?.addEventListener('change', function () {
  const val = this.value;
  const estadoSel = document.getElementById('m-estado');
  if (['NO PROG', 'DES PROG'].includes(val)) estadoSel.value = 'SIN_PROG';
  else if (val === 'VAC') estadoSel.value = 'VACACIONES';
  else if (val === 'INCP') estadoSel.value = 'INCAPACIDAD';
  else if (val === 'DISC') estadoSel.value = 'DISCIPLINARIA';
  else if (['PER REM', 'PER NO REM'].includes(val)) estadoSel.value = 'PERMISO';
  else if (val === 'CITA MED') estadoSel.value = 'CITA_MED';
  else if (val === 'CURSO REEFER') estadoSel.value = 'CURSO';
  else if (['CTC', 'SPC'].includes(val)) estadoSel.value = 'TRABAJANDO';
});

// ── Lista Diaria ────────────────────────────────────────────
async function loadLista() {
  const fecha = document.getElementById('lista-fecha').value;
  if (!fecha) return;
  try {
    LISTA_DATA = await api('/assignments?fecha=' + fecha);
    renderLista(LISTA_DATA);
  } catch (e) {
    document.getElementById('lista-body').innerHTML = '<tr><td colspan="8">Error al cargar</td></tr>';
  }
}

function renderLista(data) {
  const body = document.getElementById('lista-body');
  body.innerHTML = data.map(r =>
    `<tr>
      <td><strong>${r.n_lista}</strong></td>
      <td class="font-bold">${r.codigo}</td>
      <td>${r.nombre || '—'}</td>
      <td>${r.terminal || '—'}</td>
      <td class="font-mono">${r.hora_citacion || '—'}</td>
      <td>${frenteBadge(r.frente)}</td>
      <td>${statusBadge(r.estado)}</td>
      <td>${r.bodega ? '✅' : ''}</td>
    </tr>`
  ).join('');
  document.getElementById('lista-count').textContent = `${data.length} registros`;
}

function frenteBadge(frente) {
  const map = {
    'BODEGA': 'bg-blue-100 text-blue-800',
    'PBS': 'bg-purple-100 text-purple-800',
    'AFORO': 'bg-amber-100 text-amber-800',
    'C. TRAFICO': 'bg-green-100 text-green-800'
  };
  return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${map[frente] || 'bg-slate-100 text-slate-800'}">${frente}</span>`;
}

function filterLista() {
  const estadoFilter = document.getElementById('lista-filter').value;
  const searchTerm = document.getElementById('lista-search').value.toLowerCase();

  let filtered = LISTA_DATA;

  if (estadoFilter !== 'all') {
    filtered = filtered.filter(r => r.estado === estadoFilter);
  }

  if (searchTerm) {
    filtered = filtered.filter(r =>
      r.codigo.toLowerCase().includes(searchTerm) ||
      (r.nombre && r.nombre.toLowerCase().includes(searchTerm)) ||
      r.n_lista.toString().includes(searchTerm)
    );
  }

  renderLista(filtered);
}

function exportCSV() {
  if (!LISTA_DATA.length) return;
  const headers = ['N_Lista', 'Codigo', 'Nombre', 'Terminal', 'Hora', 'Frente', 'Estado', 'Bodega'];
  const rows = LISTA_DATA.map(r => [r.n_lista, r.codigo, r.nombre || '', r.terminal || '', r.hora_citacion || '', r.frente || '', r.estado, r.bodega ? 'SI' : 'NO']);
  const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
  downloadFile(csv, 'lista_' + document.getElementById('lista-fecha').value + '.csv', 'text/csv');
}

function exportJSON() {
  if (!LISTA_DATA.length) return;
  const json = JSON.stringify(LISTA_DATA, null, 2);
  downloadFile(json, 'lista_' + document.getElementById('lista-fecha').value + '.json', 'application/json');
}

// ── Disponibilidad ──────────────────────────────────────────

function parseLocalDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function populateWorkerDropdown() {
  const sel = document.getElementById('disp-worker');
  if (sel.children.length > 1) return;

  sel.innerHTML = '<option value="">— Seleccionar —</option>' +
    WORKERS.map(w => `<option value="${w.id}">${w.codigo} - ${w.nombre}</option>`).join('');

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  document.getElementById('disp-start').value = formatLocalDate(startOfMonth);
  document.getElementById('disp-end').value = formatLocalDate(endOfMonth);
}

async function loadDisponibilidad() {
  const workerId = document.getElementById('disp-worker').value;
  const start = document.getElementById('disp-start').value;
  const end = document.getElementById('disp-end').value;

  if (!workerId || !start || !end) return;

  const c = document.getElementById('disp-result');
  c.innerHTML = '<div class="loading"><div class="spinner"></div>Cargando...</div>';

  try {
    const assignments = await api(`/assignments?worker_id=${workerId}&start_date=${start}&end_date=${end}`);
    const worker = WORKERS.find(w => w.id == workerId);

    const calendarHTML = generateWorkerCalendar(
      worker,
      assignments,
      parseLocalDate(start),
      parseLocalDate(end)
    );

    c.innerHTML = calendarHTML;

  } catch (e) {
    console.error('Error loading disponibilidad:', e);
    c.innerHTML = '<div class="alert alert-danger"><span class="alert-icon">❌</span>Error al consultar disponibilidad</div>';
  }
}

// ── Calendar Generation ──────────────────────────────────────

function generateWorkerCalendar(worker, assignments, startDate, endDate) {
  const months = [];
  let current = new Date(startDate.getFullYear(), startDate.getMonth(), 1);

  const assignmentMap = {};

  assignments.forEach(a => {
    const dateKey = a.fecha;
    if (!assignmentMap[dateKey]) assignmentMap[dateKey] = [];
    assignmentMap[dateKey].push(a);
  });

  while (current <= endDate) {
    const monthStart = new Date(current.getFullYear(), current.getMonth(), 1);
    const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0);

    const displayStart = monthStart >= startDate ? monthStart : startDate;
    const displayEnd = monthEnd <= endDate ? monthEnd : endDate;

    months.push(generateMonthCalendar(worker, assignmentMap, displayStart, displayEnd, current));

    current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
  }
  const totalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;

  let bodegaDays = 0;
  let activoDays = 0;
  let ausenteDays = 0;

  Object.values(assignmentMap).forEach(dayAssignments => {
    const estados = dayAssignments.map(a => (a.estado || '').toUpperCase());

    const esBodega = dayAssignments.some(a =>
      a.bodega || (a.frente || '').toUpperCase() === 'BODEGA'
    );

    const esAusente = estados.some(e =>
      ['VACACIONES', 'INCAPACIDAD', 'DISCIPLINARIA', 'PERMISO', 'CITA_MED'].includes(e)
    );

    const esActivo = estados.some(e =>
      ['TRABAJANDO', 'CURSO'].includes(e)
    );

    if (esBodega) bodegaDays++;
    if (esActivo) activoDays++;
    if (esAusente) ausenteDays++;
  });
  const diasOcupados = activoDays + ausenteDays;
  const diasLibres = totalDays - diasOcupados;

  const disponibilidad = totalDays > 0
    ? Math.round((diasLibres / totalDays) * 100)
    : 0;

  const columns = months.length === 1 ? 1 : 2;

  return `
  <style>
    .calendar-grid {
      display: grid;
      grid-template-columns: repeat(${columns}, minmax(0, 1fr));
      gap: 1rem;
    }

    .month-calendar {
      width: 100%;
    }
    
    .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 0.75rem;
    justify-items: center;
  }

  .stat-card {
    height: 110px;
    min-width: 250px;
    padding: 0.5rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    overflow: hidden;
  }

  .stat-title {
    font-size: 0.65rem;
    font-weight: 600;
    margin-bottom: 0.2rem;
  }

  .stat-number {
    font-size: 1.1rem;
    font-weight: bold;
    line-height: 1.2;
  }

  .stat-label {
    font-size: 0.65rem;
    opacity: 0.7;
  }

    @media (max-width: 640px) {
      .calendar-grid {
        grid-template-columns: 1fr;
      }
    }
  </style>

  <div class="card mt-2">
    <div class="card-title">
      <span class="emoji">📅</span>
      Calendario de Disponibilidad - ${worker ? worker.codigo : 'Trabajador'}
    </div>

    <div class="calendar-grid">
      ${months.join('')}
    </div>

    <div class="calendar-legend">
      <span class="legend-item"><span class="legend-dot bodega"></span>Bodega</span>
      <span class="legend-item"><span class="legend-dot other"></span>Otro frente</span>
      <span class="legend-item"><span class="legend-dot vacaciones"></span>Vacaciones</span>
      <span class="legend-item"><span class="legend-dot incapacidad"></span>Incapacidad</span>
      <span class="legend-item"><span class="legend-dot sin-prog"></span>Sin Prog.</span>
    </div>

    <div class="stats-grid mt-4">
      <div class="stat-card">
        <div class="stat-title">BODEGA</div>
        <div class="stat-number">${bodegaDays}</div>
        <div class="stat-label">días</div>
      </div>

      <div class="stat-card">
        <div class="stat-title">ACTIVO</div>
        <div class="stat-number">${activoDays}</div>
      </div>

      <div class="stat-card">
        <div class="stat-title">AUSENTE</div>
        <div class="stat-number">${ausenteDays}</div>
      </div>

      <div class="stat-card">
        <div class="stat-title">DISPONIB.</div>
        <div class="stat-number">${disponibilidad}%</div>
        <div class="stat-label">${diasLibres} días libres</div>
      </div>
    </div>
  </div>`;
}

function getCalendarDayStatus(assignments) {
  const estados = assignments.map(a => a.estado && a.estado.toUpperCase());
  const frente = assignments.find(a => a.frente && a.frente.toUpperCase() !== 'N/A');
  const bodega = assignments.some(a => a.bodega || (a.frente && a.frente.toUpperCase() === 'BODEGA'));

  if (estados.includes('INCAPACIDAD') || estados.includes('DISCIPLINARIA')) {
    return { type: 'incapacidad', label: 'Incapacidad', detail: 'Incapacidad / Disc.' };
  }

  if (estados.includes('VACACIONES')) {
    return { type: 'vacaciones', label: 'Vacaciones', detail: 'Vacaciones' };
  }

  if (estados.includes('PERMISO')) {
    return { type: 'vacaciones', label: 'Permiso', detail: 'Permiso' };
  }

  if (estados.includes('CITA_MED')) {
    return { type: 'other', label: 'Cita Médica', detail: 'Cita Médica' };
  }

  if (estados.includes('CURSO')) {
    return { type: 'other', label: 'Curso', detail: 'Curso' };
  }

  if (bodega) {
    return {
      type: 'bodega',
      label: 'Bodega',
      detail: frente ? `${frente.frente || 'Bodega'}` : 'Bodega'
    };
  }

  if (frente) {
    return { type: 'other', label: 'Otro frente', detail: frente.frente };
  }

  if (estados.includes('TRABAJANDO')) {
    return { type: 'other', label: 'Trabajando', detail: 'Otro frente' };
  }

  return { type: 'sin-prog', label: 'Sin Prog.', detail: '' };
}

function generateMonthCalendar(worker, assignmentMap, displayStart, displayEnd, monthDate) {
  const monthName = monthDate.toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric'
  });

  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const lastDay = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);

  const startDate = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;

  let html = `
    <div class="month-calendar">
      <div class="month-header">${monthName}</div>

      <div class="weekdays">
        <div>Lun</div>
        <div>Mar</div>
        <div>Mié</div>
        <div>Jue</div>
        <div>Vie</div>
        <div>Sáb</div>
        <div>Dom</div>
      </div>

      <div class="days">`;

  for (let i = 0; i < startDate; i++) {
    html += '<div class="day empty"></div>';
  }

  for (let day = 1; day <= lastDay.getDate(); day++) {
    const currentDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), day);
    const dateStr = formatLocalDate(currentDate);

    const isInRange = currentDate >= displayStart && currentDate <= displayEnd;
    const dayAssignments = assignmentMap[dateStr] || [];

    let dayClass = 'day';
    let dayContent = day.toString();
    let tooltip = dateStr;

    if (!isInRange) {
      dayClass += ' out-of-range';
      dayContent += '<br><small>Fuera de rango</small>';
    } else if (dayAssignments.length > 0) {
      const status = getCalendarDayStatus(dayAssignments);

      dayClass += ` ${status.type}`;
      dayContent += `<br><small>${status.label}</small>`;
      tooltip = `${dateStr} · ${status.label}${status.detail ? ' · ' + status.detail : ''}`;
    } else {
      dayClass += ' sin-prog';
      dayContent += '<br><small>Sin Prog.</small>';
    }

    html += `<div class="${dayClass}" title="${tooltip}">${dayContent}</div>`;
  }

  html += `
      </div>
    </div>`;

  return html;
}

// ── Utilities ───────────────────────────────────────────────
function chartOpts(title) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'bottom', labels: { padding: 12, usePointStyle: true, font: { size: 11 } } },
      title: { display: false },
      tooltip: {
        backgroundColor: '#0f172a',
        titleFont: { size: 12 },
        bodyFont: { size: 11 },
        padding: 10,
        cornerRadius: 8,
      },
    },
    scales: {
      y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 10 } } },
      x: { grid: { display: false }, ticks: { font: { size: 9 }, maxRotation: 45, autoSkip: true, maxTicksLimit: 20 } },
    },
  };
}

function formatDate(d) {
  if (!d) return '';
  const parts = d.split('-');
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${parts[2]} ${months[parseInt(parts[1]) - 1]} ${parts[0]}`;
}

function downloadFile(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Authentication ──────────────────────────────────────────
let CURRENT_USER = null;

async function checkAuth() {
  const token = localStorage.getItem('token');
  if (!token) return redirectToLogin();
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      CURRENT_USER = await res.json();
      updateUIForUser();
    } else {
      redirectToLogin();
    }
  } catch (e) {
    redirectToLogin();
  }
}

function redirectToLogin() {
  window.location.href = '/login';
}

function updateUIForUser() {
  if (!CURRENT_USER) return;
  const roleEl = document.getElementById('hdr-role');
  if (roleEl) roleEl.textContent = CURRENT_USER.role.toUpperCase();

  const ingresoTab = document.querySelector('[data-tab="ingreso"]');
  if (CURRENT_USER.role === 'viewer') {
    if (ingresoTab) ingresoTab.classList.add('hidden');
  } else {
    if (ingresoTab) ingresoTab.classList.remove('hidden');
  }

  if (CURRENT_USER.role === 'admin') {
    const usuariosTab = document.getElementById('tab-btn-usuarios');
    if (usuariosTab) usuariosTab.classList.remove('hidden');
    const workersTab = document.getElementById('tab-btn-workers');
    if (workersTab) workersTab.classList.remove('hidden');
  }
}

async function logout() {
  localStorage.removeItem('token');
  CURRENT_USER = null;
  redirectToLogin();
}

// ── User Management (Admin only) ────────────────────────────
async function loadUsers() {
  if (!CURRENT_USER || CURRENT_USER.role !== 'admin') return;
  try {
    const users = await api('/users');
    USERS = users;
    renderUsersTable(users);
  } catch (e) {
    console.error('Error loading users:', e);
  }
}

function renderUsersTable(users) {
  const tbody = document.getElementById('users-body');
  tbody.innerHTML = users.map(u => `
    <tr>
      <td class="px-4 py-2">${u.username}</td>
      <td class="px-4 py-2">${u.nombre || ''}</td>
      <td class="px-4 py-2"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-purple-100 text-purple-800' :
      u.role === 'editor' ? 'bg-blue-100 text-blue-800' :
        'bg-gray-100 text-gray-800'
    }">${u.role}</span></td>
      <td class="px-4 py-2"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${u.activo ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
    }">${u.activo ? 'Activo' : 'Inactivo'}</span></td>
      <td class="px-4 py-2">
        <button onclick="editUser(${u.id})" class="text-blue-600 hover:text-blue-800 mr-2">Editar</button>
        <button onclick="deleteUser(${u.id})" class="text-red-600 hover:text-red-800">Eliminar</button>
      </td>
    </tr>
  `).join('');
}

async function loadWorkersTable() {
  if (!CURRENT_USER || CURRENT_USER.role !== 'admin') return;
  try {
    const workers = await api('/workers');
    renderWorkersTable(workers);
  } catch (e) {
    console.error('Error loading workers:', e);
  }
}

function renderWorkersTable(workers) {
  const tbody = document.getElementById('workers-body');
  tbody.innerHTML = workers.map(w => `
    <tr>
      <td class="px-4 py-2">${w.codigo || ''}</td>
      <td class="px-4 py-2">${w.n_lista || ''}</td>
      <td class="px-4 py-2">${w.nombre || ''}</td>
      <td class="px-4 py-2"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${w.activo !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
    }">${w.activo !== false ? 'Activo' : 'Inactivo'}</span></td>
      <td class="px-4 py-2">
        <button onclick="editWorker(${w.id})" class="text-blue-600 hover:text-blue-800 mr-2">Editar</button>
        <button onclick="deleteWorker(${w.id})" class="text-red-600 hover:text-red-800">Eliminar</button>
      </td>
    </tr>
  `).join('');
}

async function createUser() {
  document.getElementById('modal-user-title').textContent = 'Nuevo Usuario';
  document.getElementById('mu-username').value = '';
  document.getElementById('mu-nombre').value = '';
  document.getElementById('mu-password').value = '';
  document.getElementById('mu-role').value = 'viewer';
  document.getElementById('modal-user').classList.remove('hidden');
  document.getElementById('modal-user').classList.add('flex');
}

async function editUser(userId) {
  const user = USERS.find(u => u.id === userId);
  if (!user) return;
  document.getElementById('modal-user-title').textContent = 'Editar Usuario';
  document.getElementById('mu-username').value = user.username;
  document.getElementById('mu-nombre').value = user.nombre || '';
  document.getElementById('mu-password').value = ''; // No pre-fill password
  document.getElementById('mu-role').value = user.role || 'viewer';
  document.getElementById('modal-user').dataset.userId = userId;
  document.getElementById('modal-user').classList.remove('hidden');
  document.getElementById('modal-user').classList.add('flex');
}

function closeUserModal() {
  document.getElementById('modal-user').classList.add('hidden');
  document.getElementById('modal-user').classList.remove('flex');
  delete document.getElementById('modal-user').dataset.userId;
}

async function saveUser() {
  const username = document.getElementById('mu-username').value.trim();
  const nombre = document.getElementById('mu-nombre').value.trim();
  const password = document.getElementById('mu-password').value;
  const role = document.getElementById('mu-role').value;
  const userId = document.getElementById('modal-user').dataset.userId;

  if (!username || !nombre || !role) {
    alert('Por favor completa todos los campos obligatorios');
    return;
  }

  if (!userId && !password) {
    alert('La contraseña es obligatoria para nuevos usuarios');
    return;
  }

  try {
    const payload = { username, nombre, role };
    if (password) payload.password = password;

    if (userId) {
      await apiPut(`/users/${userId}`, payload);
    } else {
      await apiPost('/users', payload);
    }
    closeUserModal();
    loadUsers();
  } catch (e) {
    alert('Error guardando usuario: ' + e.message);
  }
}

async function deleteUser(userId) {
  if (!confirm('¿Eliminar usuario?')) return;
  try {
    await fetch('/api/users/' + userId, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });
    loadUsers();
  } catch (e) {
    alert('Error eliminando usuario: ' + e.message);
  }
}

// ── Worker CRUD ────────────────────────────────────────────
async function createWorker() {
  document.getElementById('modal-worker-title').textContent = 'Nuevo Worker';
  document.getElementById('mw-codigo').value = '';
  document.getElementById('mw-n_lista').value = '';
  document.getElementById('mw-nombre').value = '';
  document.getElementById('mw-activo').checked = true;
  document.getElementById('modal-worker').classList.remove('hidden');
  document.getElementById('modal-worker').classList.add('flex');
}

async function editWorker(workerId) {
  const worker = WORKERS.find(w => w.id === workerId);
  if (!worker) return;
  document.getElementById('modal-worker-title').textContent = 'Editar Worker';
  document.getElementById('mw-codigo').value = worker.codigo || '';
  document.getElementById('mw-n_lista').value = worker.n_lista || '';
  document.getElementById('mw-nombre').value = worker.nombre || '';
  document.getElementById('mw-activo').checked = worker.activo !== false;
  document.getElementById('modal-worker').dataset.workerId = workerId;
  document.getElementById('modal-worker').classList.remove('hidden');
  document.getElementById('modal-worker').classList.add('flex');
}

function closeWorkerModal() {
  document.getElementById('modal-worker').classList.add('hidden');
  document.getElementById('modal-worker').classList.remove('flex');
  delete document.getElementById('modal-worker').dataset.workerId;
}

async function saveWorker() {
  const codigo = document.getElementById('mw-codigo').value.trim();
  const n_lista_raw = document.getElementById('mw-n_lista').value.trim();
  const nombre = document.getElementById('mw-nombre').value.trim();
  const activo = document.getElementById('mw-activo').checked;
  const workerId = document.getElementById('modal-worker').dataset.workerId;

  if (!codigo || !n_lista_raw || !nombre) {
    alert('Por favor completa los campos obligatorios: código, n° lista y nombre');
    return;
  }

  const n_lista = Number(n_lista_raw);
  if (!Number.isInteger(n_lista) || n_lista <= 0) {
    alert('El número de lista debe ser un entero válido');
    return;
  }

  try {
    const payload = { codigo, n_lista, nombre, activo };

    if (workerId) {
      await apiPut(`/workers/${workerId}`, payload);
    } else {
      await apiPost('/workers', payload);
    }
    closeWorkerModal();
    await loadWorkers();
    if (document.getElementById('tab-workers').classList.contains('active')) {
      await loadWorkersTable();
    }
    // Refresh any dependent views
    if (document.getElementById('tab-ingreso').classList.contains('active')) loadIngreso();
    if (document.getElementById('tab-lista').classList.contains('active')) loadLista();
  } catch (e) {
    alert('Error guardando worker: ' + e.message);
  }
}

async function deleteWorker(workerId) {
  if (!confirm('¿Eliminar worker? Esta acción no se puede deshacer.')) return;
  try {
    await fetch('/api/workers/' + workerId, { method: 'DELETE', headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } });
    await loadWorkers();
    if (document.getElementById('tab-workers').classList.contains('active')) {
      await loadWorkersTable();
    }
    // Refresh dependent views
    if (document.getElementById('tab-ingreso').classList.contains('active')) loadIngreso();
    if (document.getElementById('tab-lista').classList.contains('active')) loadLista();
  } catch (e) {
    alert('Error eliminando worker: ' + e.message);
  }
}

// ── Init with auth check ────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await checkAuth();
  setToday();
  await Promise.all([loadForecast(), loadWorkers()]);
  const today = document.getElementById('lista-fecha').value;
  await loadDayData(today);
  if (document.getElementById('tab-lista')?.classList.contains('active')) {
    await loadLista();
  }
});
