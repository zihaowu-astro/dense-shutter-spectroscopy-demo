(function () {
  'use strict';

  const CONFIGS = ['G235M_F170LP', 'G235H_F170LP', 'G395M_F290LP', 'G395H_F290LP'];
  const CFG_COLOR = { G235M_F170LP: '#2f74d0', G235H_F170LP: '#0b98b0', G395M_F290LP: '#7b5cd6', G395H_F290LP: '#d1477a' };
  const RUNNING = new Set(['queued', 'simulating', 'solving']);
  const X_RANGE = [1.6, 5.55];
  const DET_RANGE = [-0.5, 2047.5];
  const WRONG_DZ = 0.002;
  const FONT_SCALE = 1.2;
  function fz(px) { return +(px * FONT_SCALE).toFixed(1); }
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const STATUS_LABEL = { correct: 'correct', wrong: 'wrong', null: 'no line', missing: 'missing', unknown: 'unknown', unsolved: 'unsolved' };
  const STATUS_ORDER = { wrong: 0, missing: 1, unknown: 2, null: 3, correct: 4, unsolved: 5 };
  const OWNER = { self: '#51cf66', other: '#ff922b', fake: '#ff4d4f', unknown: '#adb5bd', neutral: '#74c0fc' };
  const NB_COLOR = 'rgba(125,170,255,0.85)';
  const PRED_COLOR = '#ffd43b';
  const PRED2_COLOR = 'rgba(255,212,59,0.55)';
  const TRUTH_COLOR = '#51cf66';
  const RING_COLOR = '#ff2bd6';
  const GREY = [[0, '#000000'], [1, '#ffffff']];
  const TURBO = ['#30123b', '#4145ab', '#4675ed', '#39a2fc', '#1bcfd4', '#24eca6', '#61fc6c', '#a4fc3b',
    '#d1e834', '#f3c63a', '#fe9b2d', '#f36315', '#d93806', '#b11901', '#7a0402'];
  const RDYLGN = ['#a50026', '#d73027', '#f46d43', '#fdae61', '#fee08b', '#ffffbf', '#d9ef8b', '#a6d96a', '#66bd63', '#1a9850', '#006837'];
  const Q_ORIGIN = { 3: [0, 191], 1: [385, 191], 4: [0, 0], 2: [385, 0] };
  const Q_W = 365, Q_H = 171;
  const JADES_FITSMAP = 'https://jades.idies.jhu.edu/goods-s/';
  const JADES_FITSMAP_ZOOM = 10;
  const DEFAULT_SIM_SOURCE = 12976;
  const GEO = { rowH: 150, gap: 8, gap1d: 34, h1d: 230, mt: 28, mb: 52 };
  const PLOT_CONFIG = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d', 'toggleSpikelines', 'hoverClosestCartesian', 'hoverCompareCartesian'] };

  const FILTERS = {
    all: { label: 'All', fn: () => true },
    multi: { label: '≥ 2 detected lines', truth: true, fn: (r) => r.n_true_names >= 2 },
    single: { label: '1 detected line', truth: true, fn: (r) => r.n_true_names === 1 },
    none: { label: 'no detected line', truth: true, fn: (r) => r.n_true_names === 0 },
    wrong: { label: 'pipeline: wrong', truth: true, sol: true, fn: (r) => r.status === 'wrong' },
    conf_wrong: { label: 'pipeline: confident & wrong', truth: true, sol: true, fn: (r) => r.confident && r.status === 'wrong' },
    null: { label: 'pipeline: no line', sol: true, fn: (r) => r.status === 'null' },
    confident: { label: 'pipeline: confident', sol: true, fn: (r) => !!r.confident },
    assoc: { label: 'pipeline: association mismatch', truth: true, sol: true, fn: (r) => r.assoc_ok === false },
    wrong_ids: { label: 'pipeline: took foreign lines', truth: true, sol: true, fn: (r) => r.n_wrong_ids > 0 },
    missing: { label: 'pipeline: missing', sol: true, fn: (r) => r.status === 'missing' },
  };
  const SORTS = {
    source_id: (r) => r.source_id,
    f444w_mag: (r) => (isNum(r.F444W) && r.F444W > 0 ? f444wMag(r) : null),
    z_true: (r) => r.z_true,
    n_true_names: (r) => r.n_true_names,
    n_true_2nd: (r) => r.n_true_2nd,
    n_contam: (r) => r.n_contam,
    z_best: (r) => r.z_best,
    z_prob: (r) => r.z_prob,
    status: (r) => STATUS_ORDER[r.status],
  };
  const FLUX_LINES = ['CIV1549', 'HeII1640', 'OIII1663', 'CIII1908', 'NeIV2424', 'NeV3346',
    'OII3727', 'NeIII3869', 'NeIII3868', 'Hdelta', 'Hgamma', 'OIII4363', 'HeII4686', 'Hbeta', 'OIII4960', 'OIII5008',
    'HeI5876', 'OI6300', 'NII6548', 'Halpha', 'NII6584', 'SII6716', 'SII6731', 'HeI7281', 'SIII9069', 'SIII9532',
    'HPaD10049', 'HeI', 'HPaG10938', 'HPaB12818', 'HPaA18571'];
  Object.assign(SORTS, {
    ra: (r) => r.ra, dec: (r) => r.dec, reff: (r) => r.reff, z_phot: (r) => r.z_phot,
    shutter: (r) => r.quadrant * 1e6 + r.shutter_i * 1e3 + r.shutter_j,
  });
  FLUX_LINES.forEach((nm, k) => { SORTS['fx_' + nm] = (r) => (r.fluxes ? r.fluxes[k] : null); });
  const TRUTH_SORTS = new Set(['z_true', 'n_true_names', 'n_true_2nd', 'n_contam', 'status']);
  const SOL_SORTS = new Set(['z_best', 'z_prob', 'status']);
  const DESC_FIRST = new Set(['n_true_names', 'n_true_2nd', 'n_contam', 'z_prob', 'reff'].concat(FLUX_LINES.map((nm) => 'fx_' + nm)));
  const COLOR_BY = [
    { key: 'z_true', label: 'z', truth: true },
    { key: 'n_true_names', label: 'N_line', truth: true },
    { key: 'status', label: 'pipeline status', truth: true, sol: true },
    { key: 'z_best', label: 'pipeline z', sol: true },
    { key: 'z_prob', label: 'pipeline P(z)', sol: true },
  ];
  const SHORT = {
    OII3727: '[OII]', NeIII3868: '[NeIII]', Hgamma: 'Hγ', Hbeta: 'Hβ', OIII4960: '', OIII5008: '[OIII]',
    NII6548: '', Halpha: 'Hα', NII6584: '', SII6716: '', SII6731: '[SII]', SIII9532: '[SIII]', HeI: 'HeI',
    HPaB12818: 'Paβ', HPaA18571: 'Paα',
    CIV1549: 'CIV', HeII1640: 'HeII', OIII1663: 'OIII]', CIII1908: 'CIII]', NeIV2424: '[NeIV]', NeV3346: '[NeV]',
    NeIII3869: '[NeIII]', Hdelta: 'Hδ', OIII4363: '[OIII]', HeII4686: 'HeII', HeI5876: 'HeI', OI6300: '[OI]', HeI7281: 'HeI',
    SIII9069: '[SIII]', HPaD10049: 'Paδ', HPaG10938: 'Paγ',
  };

  const S = {
    runs: [], job: null, queue: [],
    runId: null, run: null,
    sources: null, stats: null,
    rowById: new Map(), rowEl: new Map(), sorted: [], visible: [], visiblePos: new Map(), visibleSet: new Set(),
    loadedKey: null, failedKey: null, srcToken: 0, sourcesLoading: false,
    srcId: null, payload: null, solIdx: 0, specKinds: [], specDirty: false, detDirty: false,
    fetchTimer: null, fetchCtl: null,
    tab: 'spectra', cfg: CONFIGS[0],
    truth: true, showTrace: true, maskOthers: false, specView: 'lines', detMode: 'data', undetLines: true, undetData: false, detView: 'original', detShowSel: false, showLines: true, showLabels: true, showTicks: true, showErr: false, showSol: true,
    stretch: 'asinh', cmap: 'magma', maxSigma: 8, half: 10, colorBy: 'z_true', filter: 'all', minContam: null,
    sortKey: 'source_id', sortDir: 1, detTraces: false, detLines: false, logOpen: false,
    search: '', pollErr: false, statusErr: false,
  };
  const PREF_KEYS = ['truth', 'showTrace', 'specView', 'detMode', 'undetLines', 'undetData', 'detView', 'showLines', 'showLabels', 'showTicks', 'showErr', 'showSol', 'stretch', 'cmap', 'maxSigma', 'half',
    'colorBy', 'filter', 'sortKey', 'sortDir', 'logOpen'];
  const payloadCache = new Map();
  const overlayCache = new Map();
  let existingCache = null;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const enc = encodeURIComponent;
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]); }
  function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function fx(v, d) { return isNum(v) ? v.toFixed(d) : '—'; }
  function fsigned(v, d) { return isNum(v) ? (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d) : '—'; }
  function fprob(v) {
    if (!isNum(v)) return '—';
    if (v === 0) return '0';
    if (v >= 0.01) return v.toFixed(3);
    return v.toExponential(1);
  }
  function fsci(v, p) {
    if (!isNum(v)) return '—';
    const a = Math.abs(v);
    if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(Math.max(0, (p || 3) - 1));
    return String(Number(v.toPrecision(p || 3)));
  }
  function fdur(sec) {
    if (!isNum(sec) || sec < 0) return '';
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  }
  function ptime(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  function shortCfg(cfg) { return String(cfg || '').split('_')[0]; }
  function cfgLabel(cfg) { return String(cfg || '').replace('_', '/'); }
  function rgba(hex, a) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function stops(colors) { return colors.map((c, i) => [i / (colors.length - 1), c]); }
  function b64f32(s) {
    if (!s) return null;
    const bin = atob(s);
    const n = bin.length;
    const u8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    return new Float32Array(u8.buffer, 0, n >> 2);
  }
  function f32list(f) {
    if (!f) return null;
    const a = new Array(f.length);
    for (let i = 0; i < f.length; i++) a[i] = Number.isFinite(f[i]) ? f[i] : null;
    return a;
  }
  function nearestIndex(arr, x) {
    let lo = 0, hi = arr.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arr[mid] < x) lo = mid; else hi = mid; }
    return Math.abs(arr[lo] - x) <= Math.abs(arr[hi] - x) ? lo : hi;
  }
  function plotReady(gd) { return !!(gd && gd._fullLayout && gd.data); }
  function purge(gd) {
    if (gd && gd.data) { try { Plotly.purge(gd); } catch (e) { } }
    if (gd) gd._handlersBound = false;
  }
  function resize(gd) { if (plotReady(gd) && gd.offsetParent !== null) { try { Plotly.Plots.resize(gd); } catch (e) { } } }

  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function theme() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d;
    return {
      panel: v('--panel', '#fff'), panel2: v('--panel2', '#f5f6f8'), fg: v('--fg', '#1f2328'), muted: v('--muted', '#687280'),
      border: v('--border', '#cfd5dc'), grid: v('--grid', '#e6e9ee'), zero: v('--zero', '#c4cad2'),
      stripBg: v('--strip-bg', '#262a31'), pred: v('--pred', '#d9480f'),
      ok: v('--ok', '#2f9e44'), bad: v('--bad', '#d62f2f'), info: v('--info', '#1c7ed6'),
      missing: v('--st-missing', '#111111'), unsolved: v('--st-unsolved', '#c4cad2'),
      faint: v('--faint', '#99a1ac'), axis: v('--axis', '#bcc3cc'), accent: v('--accent', '#2d6ad6'),
      tipBg: v('--tip-bg', '#ffffff'), tipBorder: v('--tip-border', '#d9dde3'), detBg: v('--det-bg', '#101215'),
    };
  }
  function hoverStyle(th) { return { bgcolor: th.tipBg, bordercolor: th.tipBorder, font: { family: FONT, size: fz(11), color: th.fg }, align: 'left' }; }
  function modebarStyle(th) { return { bgcolor: 'rgba(0,0,0,0)', color: th.faint, activecolor: th.accent }; }

  function apiError(message, status, data) {
    const e = new Error(message);
    e.name = 'ApiError';
    e.status = status;
    e.data = data;
    return e;
  }
  async function api(url, opts) {
    opts = Object.assign({}, opts || {});
    if (opts.method && !/^(GET|HEAD)$/i.test(opts.method)) {
      opts.headers = Object.assign({ 'X-Local': '1' }, opts.headers || {});
    }
    let r;
    try {
      r = await fetch(url, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, opts));
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw apiError('cannot reach the local server (' + ((e && e.message) || e) + ')', 0, null);
    }
    const ct = r.headers.get('content-type') || '';
    let body = null;
    if (ct.indexOf('json') >= 0) {
      try { body = await r.json(); } catch (e) { if (e && e.name === 'AbortError') throw e; body = null; }
    } else {
      let text = '';
      try { text = await r.text(); } catch (e) { if (e && e.name === 'AbortError') throw e; }
      if (!r.ok) {
        const clean = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
        throw apiError(`${r.status} ${r.statusText || 'error'}${clean ? ': ' + clean : ''}`, r.status, null);
      }
      throw apiError(`unexpected (non-JSON) response from ${url}`, r.status, null);
    }
    if (!r.ok) throw apiError((body && body.error) || `${r.status} ${r.statusText || 'error'}`, r.status, body);
    return body;
  }
  function postJSON(url, obj) {
    return api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj || {}) });
  }
  function toast(msg, kind, ms) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'error');
    el.textContent = msg;
    el.title = 'Click to dismiss';
    el.addEventListener('click', () => el.remove());
    box.appendChild(el);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => el.remove(), ms || (kind === 'info' || kind === 'ok' ? 3500 : 9000));
  }

  function loadPrefs() {
    let p = {};
    try { p = JSON.parse(localStorage.getItem('dss.prefs') || '{}') || {}; } catch (e) { p = {}; }
    for (const k of PREF_KEYS) if (k in p && typeof p[k] === typeof S[k]) S[k] = p[k];
    if (![6, 10, 15].includes(S.half)) S.half = 10;
    S.maxSigma = clamp(Math.round(S.maxSigma) || 8, 2, 60);
    if (!['linear', 'asinh'].includes(S.stretch)) S.stretch = 'asinh';
    if (!(S.cmap in CMAPS)) S.cmap = 'magma';
    if (!(S.filter in FILTERS)) S.filter = 'all';
    if (!(S.sortKey in SORTS)) S.sortKey = 'source_id';
    if (S.sortDir !== 1 && S.sortDir !== -1) S.sortDir = 1;
    if (!COLOR_BY.some((c) => c.key === S.colorBy)) S.colorBy = 'z_true';
    Object.assign(S, { truth: true, showTrace: true, showLines: true, showLabels: true, showTicks: true, showErr: false,
      stretch: 'asinh', cmap: 'viridis', half: 10, detTraces: false, detLines: false });
  }
  function hasSolution() { return !!(S.stats && S.stats.has_solution); }
  function savePrefs() {
    try {
      const p = {};
      for (const k of PREF_KEYS) p[k] = S[k];
      localStorage.setItem('dss.prefs', JSON.stringify(p));
    } catch (e) { }
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.replace(/^#/, ''));
    const src = p.get('src');
    return { run: p.get('run'), src: src != null && /^-?\d+$/.test(src) ? parseInt(src, 10) : null, tab: p.get('tab'), cfg: p.get('cfg') };
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (S.srcId != null) p.set('src', String(S.srcId));
    p.set('tab', S.tab);
    const h = '#' + p.toString();
    if (h !== location.hash) history.replaceState(null, '', h);
  }
  async function applyHash() {
    const h = readHash();
    if (h.cfg && CONFIGS.includes(h.cfg) && h.cfg !== S.cfg) setCfg(h.cfg);
    if (TABS.includes(h.tab) && h.tab !== S.tab) showTab(h.tab);
    if (h.run && h.run !== S.runId) {
      if (S.runs.some((r) => r.id === h.run)) await selectRun(h.run, { src: h.src });
      else toast(`run ${h.run} not found`);
      return;
    }
    if (h.src != null && h.src !== S.srcId) {
      if (S.rowById.has(h.src)) selectSource(h.src);
      else if (S.sources) toast(`source ${h.src} is not in this run`, 'info');
    }
  }

  function runViewable(run) { return !!(run && run.sim); }
  function runIsReal(run) { return !!run && run.kind === 'real'; }
  function datasetOf(run) { return runIsReal(run) ? String((run.params && run.params.dataset) || 'real') : 'sim'; }
  function renderDataSel() {
    const sel = $('#dataSel');
    if (!sel) return;
    for (const o of Array.from(sel.options)) {
      const has = o.value === 'sim' ? S.runs.some((r) => !runIsReal(r)) : S.runs.some((r) => datasetOf(r) === o.value);
      o.disabled = !has;
    }
    sel.value = datasetOf(S.run);
  }
  function defaultRun(ds) {
    return S.runs.find((r) => runViewable(r) && datasetOf(r) === (ds || 'sim')) || S.runs.find(runViewable) || S.runs[0];
  }
  async function setDataset(ds) {
    const pick = S.runs.filter((r) => datasetOf(r) === ds && runViewable(r));
    if (!pick.length || datasetOf(S.run) === ds) { renderDataSel(); return; }
    await selectRun(pick[0].id);
  }
  function runSolved(run) { return !!(run && run.solve && run.solve.best); }
  function runKey(run) { return JSON.stringify([(run && run.sim) || null, (run && run.solve) || null]); }

  async function refreshRuns() {
    const j = await api('/api/runs');
    S.runs = Array.isArray(j.runs) ? j.runs : [];
    S.job = j.job || null;
    S.queue = Array.isArray(j.queue) ? j.queue : [];
    renderRunSelect();
  }
  function runOptionText(r) { return `${r.name || r.id} — ${r.status || '?'}`; }
  function renderRunSelect() {
    const sel = $('#runSelect');
    const ids = S.runs.map((r) => r.id);
    const cur = Array.from(sel.options).map((o) => o.value);
    if (ids.length && ids.join('\n') === cur.join('\n')) {
      S.runs.forEach((r, i) => { const t = runOptionText(r); if (sel.options[i].text !== t) sel.options[i].text = t; });
    } else {
      sel.textContent = '';
      if (!S.runs.length) {
        const o = new Option('(no runs yet — create or import one)', '');
        o.disabled = true;
        sel.add(o);
      }
      for (const r of S.runs) { const o = new Option(runOptionText(r), r.id); o.title = r.id; sel.add(o); }
    }
    sel.value = S.runId || '';
    renderDataSel();
  }
  function paramsTitle(run) {
    const p = (run && run.params) || {};
    const keys = ['ra', 'dec', 'pa', 'n_fake', 'n_bad_pixels', 'crds_bad_pixels', 'second_order', 'position_noise', 'trace_model'];
    const parts = keys.filter((k) => k in p).map((k) => `${k} = ${p[k]}`);
    let t = `${run.id}\nkind: ${run.kind || '?'}`;
    if (run.sim) t += `\nsimulation: ${run.sim.identifier}`;
    if (parts.length) t += '\n' + parts.join('\n');
    return t;
  }
  function renderRunHeader() {
    const run = S.run;
    const pill = $('#statusPill'), stage = $('#stageText');
    const running = !!run && RUNNING.has(run.status);
    $('#btnCancel').hidden = !running;
    $('#btnDelete').hidden = !run;
    if (!run) {
      pill.hidden = true;
      stage.textContent = '';
      $('#elapsed').textContent = '';
      return;
    }
    pill.hidden = false;
    pill.className = 'pill st-' + (run.status || 'created');
    pill.textContent = run.status || '?';
    pill.title = paramsTitle(run);
    let stg = run.stage || '';
    if (run.status === 'failed' && run.error) {
      const lastErr = String(run.error).trim().split('\n').filter(Boolean).pop() || '';
      stg = (stg ? stg + ' — ' : '') + lastErr;
    }
    stage.textContent = stg;
    stage.title = run.status === 'failed' && run.error ? String(run.error) : stg;
    stage.classList.toggle('err', run.status === 'failed');
    $('#btnLog').classList.toggle('attn', run.status === 'failed');
    tickElapsed();
  }
  function elapsedText(run) {
    const t = run.times || {};
    if (run.status === 'queued') {
      const pos = S.queue.indexOf(run.id);
      return pos >= 0 ? `queue #${pos + 1}` : 'queued';
    }
    if (RUNNING.has(run.status)) {
      let t0 = null;
      if (S.job && S.job.run_id === run.id) t0 = ptime(S.job.started);
      if (t0 == null) t0 = ptime(t[run.status === 'solving' ? 'solve_start' : 'simulate_start']);
      return t0 != null ? fdur((Date.now() - t0) / 1000) : '';
    }
    const end = ptime(t.finished) || ptime(t.solve_end) || ptime(t.simulate_end);
    const start = ptime(t.simulate_start) || ptime(t.solve_start);
    if (start != null && end != null && end >= start) return 'took ' + fdur((end - start) / 1000);
    return '';
  }
  function tickElapsed() {
    const el = $('#elapsed');
    el.textContent = S.run ? elapsedText(S.run) : '';
  }

  async function selectRun(id, opts) {
    opts = opts || {};
    const changed = (id || null) !== S.runId;
    S.runId = id || null;
    S.run = S.runs.find((r) => r.id === id) || null;
    if (changed) {
      S.srcToken++;
      S.srcId = opts.src != null ? opts.src : null;
      S.payload = null;
      S.sources = null;
      S.stats = null;
      S.loadedKey = null;
      S.failedKey = null;
      S.rowById = new Map();
      S.rowEl = new Map();
      S.sorted = [];
      S.visible = [];
      S.visiblePos = new Map();
      S.visibleSet = new Set();
      clearSourceViews();
      $('#logPre').textContent = '';
    }
    renderRunSelect();
    renderRunHeader();
    writeHash();
    updateLinks();
    if (!S.run) {
      showLeftMessage(S.runs.length ? 'Select a run.' : 'No runs yet — create a new run or import an existing simulation.');
    } else if (!S.run.sim) {
      showLeftMessage(RUNNING.has(S.run.status) ? 'Simulation in progress — sources appear when it finishes.' : 'This run has no simulation output.');
    } else if (changed || !S.sources) {
      await loadSources();
    }
    if (S.run && RUNNING.has(S.run.status)) ensureStatusPolling();
    if (S.logOpen) fetchLogOnce();
    if (S.tab === 'detector') renderDetector();
    if (S.tab === 'observation') renderObservation();
  }

  function onRunUpdated(run) {
    if (!run || run.id !== S.runId) return;
    const prev = S.run;
    S.run = run;
    const i = S.runs.findIndex((r) => r.id === run.id);
    if (i >= 0) S.runs[i] = run;
    renderRunSelect();
    renderRunHeader();
    const key = runKey(run);
    const finishedNow = !!prev && prev.status !== run.status && (run.status === 'done' || run.status === 'imported');
    if (run.sim && !S.sourcesLoading && ((key !== S.loadedKey && key !== S.failedKey) || finishedNow)) {
      loadSources();
      if (S.tab === 'detector') renderDetector();
    }
    if (!run.sim && !S.sources) {
      showLeftMessage(RUNNING.has(run.status) ? 'Simulation in progress — sources appear when it finishes.' : 'This run has no simulation output.');
    }
    if (RUNNING.has(run.status)) ensureStatusPolling();
  }

  let runsPollBusy = false;
  async function pollRuns() {
    if (runsPollBusy || document.hidden) return;
    runsPollBusy = true;
    try {
      await refreshRuns();
      S.pollErr = false;
      if (S.runId) {
        const run = S.runs.find((r) => r.id === S.runId);
        if (run) onRunUpdated(run);
        else {
          toast(`run ${S.runId} no longer exists`, 'info');
          const next = defaultRun(datasetOf(S.run));
          await selectRun(next ? next.id : null);
        }
      }
    } catch (e) {
      if (!S.pollErr) toast('Run list: ' + e.message);
      S.pollErr = true;
    } finally {
      runsPollBusy = false;
    }
  }

  let statusTimer = null, statusBusy = false;
  function ensureStatusPolling() {
    if (statusTimer || statusBusy) return;
    statusTimer = setTimeout(pollStatus, 2000);
  }
  async function pollStatus() {
    statusTimer = null;
    const id = S.runId;
    if (!id || !S.run || !RUNNING.has(S.run.status)) return;
    statusBusy = true;
    try {
      const j = await api(`/api/runs/${enc(id)}/status`);
      if (id === S.runId) applyStatus(j);
      S.statusErr = false;
    } catch (e) {
      if (!S.statusErr) toast('Status: ' + e.message);
      S.statusErr = true;
    } finally {
      statusBusy = false;
      if (S.run && RUNNING.has(S.run.status)) ensureStatusPolling();
    }
  }
  function applyStatus(j) {
    renderLog(j.log, j.log_name, j.queue_position);
    if (j.run) onRunUpdated(j.run);
  }
  async function fetchLogOnce() {
    const id = S.runId;
    if (!id) { renderLog('', null, null); return; }
    try {
      const j = await api(`/api/runs/${enc(id)}/status`);
      if (id === S.runId) applyStatus(j);
    } catch (e) { toast('Log: ' + e.message); }
  }
  function renderLog(text, name, qpos) {
    const pre = $('#logPre');
    const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 24;
    const t = text ? String(text) : '(no log yet)';
    if (pre.textContent !== t) {
      pre.textContent = t;
      if (atBottom || !pre.dataset.seen) pre.scrollTop = pre.scrollHeight;
      pre.dataset.seen = '1';
    }
    $('#logTitle').textContent = name ? `${name}.log` : 'log';
    $('#logQueue').textContent = qpos != null ? `queue position ${qpos}` : '';
  }
  function setLogOpen(open) {
    S.logOpen = !!open;
    savePrefs();
    $('#logPanel').hidden = !open;
    $('#btnLog').textContent = open ? 'Log ▾' : 'Log ▸';
    $('#btnLog').setAttribute('aria-expanded', String(!!open));
    if (open) { $('#logPre').dataset.seen = ''; fetchLogOnce(); }
  }

  function openModal(id) {
    const m = $('#' + id);
    m.hidden = false;
    const f = m.querySelector('input[type=text], input[type=number], select');
    if (f) setTimeout(() => f.focus(), 0);
  }
  function closeModal(id) { $('#' + id).hidden = true; }
  function openModalEl() { return $$('.modal').find((m) => !m.hidden) || null; }
  function setFormError(id, html) {
    const el = $('#' + id);
    if (!html) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.innerHTML = html;
  }
  async function getExisting(force) {
    if (!existingCache || force) existingCache = await api('/api/existing');
    return existingCache;
  }

  async function openNewRun() {
    setFormError('newErr', null);
    openModal('modalNew');
    $('#nDefaultPath').textContent = '…';
    try {
      const ex = await getExisting(true);
      const path = ex.default_catalog;
      $('#nDefaultPath').textContent = path || 'not found on the server';
      $('#nUseDefault').disabled = !path;
      if (!path) $('#nUseDefault').checked = false;
    } catch (e) {
      $('#nDefaultPath').textContent = 'unavailable';
      setFormError('newErr', esc('Could not query the default catalog: ' + e.message));
    }
    syncCatalogInputs();
  }
  function syncCatalogInputs() { $('#nCatalog').disabled = $('#nUseDefault').checked; }
  async function submitNewRun(ev) {
    ev.preventDefault();
    setFormError('newErr', null);
    const useDef = $('#nUseDefault').checked;
    const file = $('#nCatalog').files && $('#nCatalog').files[0];
    if (!useDef && !file) { setFormError('newErr', 'Choose a catalog file or tick “use default catalog”.'); return; }
    const fd = new FormData();
    const num = (id, name, integer) => {
      const v = $('#' + id).value.trim();
      if (v === '' || !Number.isFinite(Number(v))) throw new Error(`${name} must be a number`);
      if (integer && !Number.isInteger(Number(v))) throw new Error(`${name} must be an integer`);
      return v;
    };
    try {
      fd.append('name', $('#nName').value.trim());
      fd.append('ra', num('nRa', 'RA'));
      fd.append('dec', num('nDec', 'Dec'));
      fd.append('pa', num('nPa', 'PA'));
      fd.append('n_fake', num('nFake', 'n_fake', true));
      fd.append('n_bad_pixels', num('nBad', 'n_bad_pixels', true));
    } catch (e) {
      setFormError('newErr', esc(e.message));
      return;
    }
    fd.append('crds_bad_pixels', String($('#nCrds').checked));
    fd.append('second_order', String($('#nSecond').checked));
    fd.append('position_noise', String($('#nPosNoise').checked));
    fd.append('trace_model', 'poly');
    if (useDef) fd.append('use_default_catalog', 'true');
    else fd.append('catalog', file, file.name);
    const btn = $('#newSubmit');
    btn.disabled = true;
    btn.textContent = 'Checking catalog…';
    try {
      const j = await api('/api/runs', { method: 'POST', body: fd });
      closeModal('modalNew');
      $('#nCatalog').value = '';
      toast(`Run “${j.run.name}” created and queued`, 'ok');
      await refreshRuns();
      await selectRun(j.run.id);
    } catch (e) {
      let h = esc(e.message);
      const miss = e.data && Array.isArray(e.data.missing) ? e.data.missing : [];
      if (miss.length) h += `<br>Missing columns: <code>${esc(miss.join(', '))}</code>`;
      setFormError('newErr', h);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create run';
    }
  }

  async function openImport() {
    setFormError('importErr', null);
    const sel = $('#iIdent');
    sel.textContent = '';
    sel.add(new Option('loading…', ''));
    $('#iSol').textContent = '';
    $('#iName').value = '';
    openModal('modalImport');
    try {
      const ex = await getExisting(true);
      sel.textContent = '';
      const sims = Array.isArray(ex.simulations) ? ex.simulations : [];
      if (!sims.length) {
        const o = new Option('(no complete simulations found)', '');
        o.disabled = true;
        sel.add(o);
      }
      for (const s of sims) {
        const when = s.mtime ? new Date(s.mtime * 1000).toLocaleString() : '';
        const solved = Array.isArray(s.solutions) && s.solutions.length ? ' · solved' : '';
        sel.add(new Option(`${s.identifier}${when ? '  ·  ' + when : ''}${solved}`, s.identifier));
      }
      fillSolutions();
    } catch (e) {
      sel.textContent = '';
      setFormError('importErr', esc(e.message));
    }
  }
  function fillSolutions() {
    const ex = existingCache || {};
    const ident = $('#iIdent').value;
    const sim = (ex.simulations || []).find((s) => s.identifier === ident);
    const match = sim && Array.isArray(sim.solutions) ? sim.solutions : [];
    const all = Array.isArray(ex.solutions) ? ex.solutions : [];
    const sel = $('#iSol');
    sel.textContent = '';
    for (const s of match) sel.add(new Option(s, s));
    sel.add(new Option('(none)', ''));
    const others = all.filter((s) => !match.includes(s));
    if (others.length) {
      const g = document.createElement('optgroup');
      g.label = '──────── other solutions ────────';
      for (const s of others) g.appendChild(new Option(s, s));
      sel.appendChild(g);
    }
    sel.value = match.length ? match[0] : '';
  }
  async function submitImport(ev) {
    ev.preventDefault();
    setFormError('importErr', null);
    const ident = $('#iIdent').value;
    if (!ident) { setFormError('importErr', 'Choose a simulation.'); return; }
    const body = { identifier: ident, solution: $('#iSol').value || null, name: $('#iName').value.trim() || null };
    const btn = $('#importSubmit');
    btn.disabled = true;
    try {
      const j = await postJSON('/api/runs/import', body);
      closeModal('modalImport');
      toast(`Imported “${j.run.name}”`, 'ok');
      await refreshRuns();
      await selectRun(j.run.id);
    } catch (e) {
      setFormError('importErr', esc(e.message));
    } finally {
      btn.disabled = false;
    }
  }

  async function cancelRun() {
    const run = S.run;
    if (!run) return;
    if (!confirm(`Cancel the ${run.status} job of “${run.name}”?`)) return;
    try {
      const j = await api(`/api/runs/${enc(run.id)}/cancel`, { method: 'POST' });
      if (j && j.run) onRunUpdated(j.run);
      toast('Cancel requested', 'info');
      pollRuns();
    } catch (e) { toast('Cancel: ' + e.message); }
  }
  async function deleteRun() {
    const run = S.run;
    if (!run) return;
    const what = run.kind === 'new'
      ? `website/runs/${run.id} — including this run's catalog copy, simulation output and solution files`
      : `website/runs/${run.id} (the imported simulation and solution files stay where they are)`;
    if (!confirm(`Delete run “${run.name}”?\n\nThis removes ${what}.`)) return;
    try {
      await api(`/api/runs/${enc(run.id)}`, { method: 'DELETE' });
      toast(`Run “${run.name}” deleted`, 'info');
      for (const k of Array.from(payloadCache.keys())) if (k.startsWith(run.id + '|')) payloadCache.delete(k);
      await refreshRuns();
      const next = defaultRun(datasetOf(run));
      await selectRun(next ? next.id : null);
    } catch (e) { toast('Delete: ' + e.message); }
  }

  function showLeftMessage(msg) {
    const el = $('#leftMsg');
    el.textContent = msg;
    el.hidden = false;
    $('#srcTable').hidden = true;
    $('#statsBar').textContent = '';
    $('#visCount').textContent = '';
    purge($('#msaMap'));
    $('#mapLegend').textContent = '';
  }
  function hideLeftMessage() {
    $('#leftMsg').hidden = true;
    $('#srcTable').hidden = false;
  }
  function clearSourceViews() {
    $('#srcTbody').textContent = '';
    purge($('#msaMap'));
    $('#mapLegend').textContent = '';
    $('#statsBar').textContent = '';
    $('#visCount').textContent = '';
    $('#srcHeader').textContent = '';
    $('#topWrap').textContent = '';
    $('#tabSrcLabel').textContent = '';
    $('#specNote').textContent = '';
    $('#hoverInfo').innerHTML = '&nbsp;';
    purge($('#specFig'));
    showSpecEmpty('Select a source in the table or on the MSA map.');
    showSpecLoading(false);
    purge($('#detFig'));
  }

  async function loadSources() {
    const id = S.runId, run = S.run;
    if (!id || !run || !run.sim) return;
    const key = runKey(run);
    const token = ++S.srcToken;
    S.sourcesLoading = true;
    if (!S.sources) { showLeftMessage('Loading sources…'); hideSpecEmpty(); showSpecLoading(true); }
    try {
      const j = await api(`/api/runs/${enc(id)}/sources`);
      if (token !== S.srcToken || id !== S.runId) return;
      S.loadedKey = key;
      S.failedKey = null;
      S.stats = j.stats || {};
      S.sources = Array.isArray(j.sources) ? j.sources : [];
      S.rowById = new Map(S.sources.map((r) => [r.source_id, r]));
      hideLeftMessage();
      renderFilterOptions();
      renderColorByOptions();
      buildTable();
      applyFilterSort();
      renderStats();
      updateLinks();
      let sid = S.srcId;
      if (sid != null && !S.rowById.has(sid)) { toast(`source ${sid} is not in this run`, 'info'); sid = null; }
      if (sid == null && !runIsReal(S.run) && S.rowById.has(DEFAULT_SIM_SOURCE)) sid = DEFAULT_SIM_SOURCE;
      if (sid == null) sid = S.visible.length ? S.visible[0] : (S.sources.length ? S.sources[0].source_id : null);
      S.payload = null;
      S.srcId = null;
      if (sid != null) selectSource(sid, { scroll: true });
      else { clearSourceViews(); hideLeftMessage(); }
    } catch (e) {
      if (token !== S.srcToken) return;
      S.failedKey = key;
      if (e.status === 409) showLeftMessage('No simulation output yet.');
      else {
        showLeftMessage('Could not load sources: ' + e.message);
        toast('Sources: ' + e.message);
      }
    } finally {
      if (token === S.srcToken) S.sourcesLoading = false;
    }
  }

  function zbestHTML(r) {
    if (isNum(r.z_best)) return r.z_best.toFixed(4);
    if (r.status === 'null') return '<span class="zn">no line</span>';
    if (r.status === 'missing') return '<span class="zn">missing</span>';
    return '<span class="zn">—</span>';
  }
  function f444wMag(r) { return 31.4 - 2.5 * Math.log10(r.F444W); }
  function tableColumns() {
    const cls = (c) => [c.cls || '', c.truth ? 't-only' : ''].join(' ').trim();
    const real = runIsReal(S.run);
    const wMain = '25cqw';
    const cols = [
      { sort: 'source_id', label: 'ID', cls: 'c-id c-main', w: wMain, cell: (r) => String(r.source_id) },
      { sort: 'z_true', label: 'redshift', cls: 'c-main', w: wMain, truth: true, title: real ? `spectroscopic redshift (${specCatalogName()}); — = none` : '', cell: (r) => fx(r.z_true, 4) },
    ].concat([
      { sort: 'f444w_mag', label: 'F444W', cls: 'c-main', w: wMain, title: 'AB magnitude', cell: (r) => (isNum(r.F444W) && r.F444W > 0 ? f444wMag(r).toFixed(1) : '—') },
      { sort: 'n_true_names', label: 'N_line', cls: 'c-main c-last', w: wMain, truth: true, title: `number of detected lines (${detCutText()}); hover a cell for the names`,
        cell: (r) => `<span title="${esc(r.true_names || 'none')}">${r.n_true_names != null ? r.n_true_names : '—'}</span>` },
      { sort: 'ra', label: 'RA', w: 92, title: 'right ascension [deg]', cell: (r) => fx(r.ra, 5) },
      { sort: 'dec', label: 'Dec', w: 92, title: 'declination [deg]', cell: (r) => fx(r.dec, 5) },
      { sort: 'reff', label: 'size', w: 64, title: 'effective radius (Gaussian sigma) [arcsec]', cell: (r) => fx(r.reff, 3) },
      { sort: 'shutter', label: 'shutter', w: 116, title: 'quadrant (shutter i, shutter j)', cls: 'c-sh', cell: (r) => `Q${r.quadrant} (${r.shutter_i}, ${r.shutter_j})` },
    ].concat(FLUX_LINES.map((nm, k) => ({
      sort: 'fx_' + nm, label: lineName(nm, 1), cls: 'c-fx', w: 84, title: `catalog flux of ${lineName(nm, 1)} [10^-19 erg/s/cm^2]; bold = detected (${detCutText()})`,
      k,
      cell: (r) => {
        const v = r.fluxes ? r.fluxes[k] : null;
        if (!isNum(v)) return '—';
        const det = (', ' + (r.true_names || '') + ',').indexOf(', ' + nm + ',') >= 0;
        return det ? `<b>${v.toFixed(1)}</b>` : v.toFixed(1);
      },
    })).filter((c) => (S.sources || []).some((r) => r.fluxes && isNum(r.fluxes[c.k])))));
    if (hasSolution()) {
      cols.push({ sort: 'z_best', label: 'z_pipe', title: 'pipeline best redshift', cell: zbestHTML });
      cols.push({ sort: 'z_prob', label: 'P(z)', title: 'pipeline posterior probability of its redshift', cell: (r) => (isNum(r.z_prob) ? r.z_prob.toFixed(2) : '—') });
      cols.push({ sort: 'status', label: 'status', truth: true, cls: 'c-st',
        cell: (r) => `<span class="badge s-${esc(r.status)}">${esc(STATUS_LABEL[r.status] || r.status)}</span>` });
    }
    for (const c of cols) c.className = cls(c);
    return cols;
  }
  function rowHTML(r, cols) {
    let h = `<tr data-sid="${r.source_id}">`;
    for (const c of cols) h += `<td class="${c.className}">${c.cell(r)}</td>`;
    return h + '</tr>';
  }
  function buildTable() {
    const cols = tableColumns();
    $('#srcCols').innerHTML = cols.map((c) => `<col style="width:${typeof c.w === 'string' ? c.w : (c.w || 80) + 'px'}">`).join('');
    const extraPx = cols.reduce((a, c) => a + (typeof c.w === 'string' ? 0 : (c.w || 80)), 0);
    $('#srcTable').style.width = `calc(100cqw + ${extraPx}px)`;
    $('#srcThead').innerHTML = '<tr>' + cols.map((c) =>
      `<th data-sort="${c.sort}" class="${c.className}"${c.title ? ` title="${esc(c.title)}"` : ''}>${esc(c.label)}</th>`).join('') + '</tr>';
    const tb = $('#srcTbody');
    const parts = new Array(S.sources.length);
    for (let i = 0; i < S.sources.length; i++) parts[i] = rowHTML(S.sources[i], cols);
    tb.innerHTML = parts.join('');
    S.rowEl = new Map();
    for (const tr of tb.rows) S.rowEl.set(Number(tr.dataset.sid), tr);
    renderPins();
  }
  function renderPins() {
    const tb = $('#srcPin');
    if (!tb || !S.rowById) return;
    const cols = tableColumns(), rows = [];
    for (const [sid, cls] of [[S.srcId, 'sel'], [S.markSid, 'mark']]) {
      const r = sid != null ? S.rowById.get(sid) : null;
      if (r) rows.push(rowHTML(r, cols).replace('<tr ', `<tr class="${cls}" `));
    }
    tb.innerHTML = rows.join('');
    let top = $('#srcThead') ? $('#srcThead').offsetHeight || 27 : 27;
    for (const tr of Array.from(tb.rows || [])) {
      for (const td of Array.from(tr.cells || [])) td.style.top = top + 'px';
      top += tr.offsetHeight || 21;
    }
    $('#tableWrap').style.scrollPaddingTop = top + 'px';
  }
  function allowed(f) { return !!f && !((f.truth && !S.truth) || (f.sol && !hasSolution())); }
  function effectiveFilter() {
    return 'all';
  }
  function effectiveSortKey() {
    const k = S.sortKey;
    return ((!S.truth && TRUTH_SORTS.has(k)) || (!hasSolution() && SOL_SORTS.has(k))) ? 'source_id' : k;
  }
  function applyFilterSort(resort) {
    if (!S.sources) return;
    if (resort !== false) {
      const key = effectiveSortKey();
      const get = SORTS[key] || SORTS.source_id;
      const dir = S.sortDir;
      const rows = S.sources.slice();
      rows.sort((a, b) => {
        const va = get(a), vb = get(b);
        const na = va == null || (typeof va === 'number' && !Number.isFinite(va));
        const nb = vb == null || (typeof vb === 'number' && !Number.isFinite(vb));
        if (na || nb) return na && nb ? a.source_id - b.source_id : (na ? 1 : -1);
        if (va < vb) return -dir;
        if (va > vb) return dir;
        return a.source_id - b.source_id;
      });
      S.sorted = rows;
      const frag = document.createDocumentFragment();
      for (const r of rows) { const tr = S.rowEl.get(r.source_id); if (tr) frag.appendChild(tr); }
      $('#srcTbody').appendChild(frag);
      $$('#srcTable th[data-sort]').forEach((th) => {
        th.classList.toggle('sorted', th.dataset.sort === key);
        th.classList.toggle('desc', th.dataset.sort === key && dir < 0);
      });
    }
    const fn = FILTERS[effectiveFilter()].fn;
    const q = S.search.trim();
    const mc = null;
    const vis = [];
    for (const r of S.sorted) {
      const ok = fn(r) && (!q || String(r.source_id).indexOf(q) >= 0) && (mc == null || (isNum(r.n_contam) && r.n_contam >= mc));
      const tr = S.rowEl.get(r.source_id);
      if (tr && tr.hidden === ok) tr.hidden = !ok;
      if (ok) vis.push(r.source_id);
    }
    S.visible = vis;
    S.visiblePos = new Map(vis.map((s, i) => [s, i]));
    S.visibleSet = new Set(vis);
    $('#visCount').textContent = `${vis.length} / ${S.sources.length}`;
    renderMap();
  }
  function renderFilterOptions() {
    const sel = $('#filterSelect');
    sel.textContent = '';
    for (const [k, f] of Object.entries(FILTERS)) {
      if (f.sol && !hasSolution()) continue;
      const o = new Option(f.label + (f.truth && !S.truth ? ' (truth)' : ''), k);
      o.disabled = !!f.truth && !S.truth;
      sel.add(o);
    }
    sel.value = effectiveFilter();
  }
  function renderStats() {
    const st = S.stats, el = $('#statsBar');
    if (!st) { el.textContent = ''; return; }
    const n = (v) => (isNum(v) ? v : 0);
    const item = (count, label, filter, cls, title) =>
      `<span class="st ${cls || ''}"${filter ? ` data-filter="${filter}"` : ''}${title ? ` title="${esc(title)}"` : ''}><b>${count}</b> ${label}</span>`;
    const parts = [item(n(st.n_sources), 'sources', 'all')];
    if (S.truth) {
      parts.push(item(n(st.multi), '≥2 lines', 'multi', 'c-ok', `at least two detected lines (${detCutText()})`));
      parts.push(item(n(st.single), '1 line', 'single', '', `one detected line (${detCutText()})`));
      parts.push(item(n(st.none), 'no line', 'none', 'c-null', 'no detected line'));
    }
    if (st.has_solution) {
      const p = [];
      if (S.truth) {
        p.push(item(n(st.correct), 'correct', null, 'c-ok', `|z_pipe − z_true| ≤ ${WRONG_DZ}`));
        p.push(`${item(n(st.wrong), 'wrong', 'wrong', 'c-bad', `|z_pipe − z_true| > ${WRONG_DZ}`)} ${item(`(${n(st.confident_wrong)}`, 'confident)', 'conf_wrong', 'c-bad', 'wrong with P(z) ≥ 0.99')}`);
      }
      p.push(item(n(st.null), 'no-line', 'null', 'c-null', 'the pipeline found no emission line'));
      p.push(item(n(st.confident), 'confident', 'confident', '', 'P(z) ≥ 0.99'));
      parts.push('<span class="st muted">pipeline:</span> ' + p.join(' '));
    }
    el.innerHTML = parts.join('<span class="dot">·</span>');
  }
  function setFilter(f) {
    if (!(f in FILTERS)) return;
    if (!allowed(FILTERS[f])) return;
    S.filter = f;
    $('#filterSelect').value = f;
    savePrefs();
    applyFilterSort(false);
  }

  function selectSource(sid, opts) {
    opts = opts || {};
    if (sid == null || !S.rowById.has(sid)) return;
    if (opts.fromLeft && !S.detShowSel) {
      S.detShowSel = true;
      if (S.srcId === sid && S.tab === 'detector') { renderDetector(); return; }
    }
    if (opts.toggle && S.srcId === sid) { deselectSource(); return; }
    const prev = S.srcId;
    if (prev === sid && !opts.force) return;
    if (prev != null && S.rowEl.has(prev)) S.rowEl.get(prev).classList.remove('sel');
    clearMark();
    S.srcId = sid;
    renderPins();
    const tr = S.rowEl.get(sid);
    if (tr) {
      tr.classList.add('sel');
      if (opts.scroll !== false && !tr.hidden) tr.scrollIntoView({ block: 'nearest' });
    }
    updateMapSelection();
    writeHash();
    updateLinks();
    renderTabSrcLabel();
    if (S.tab === 'spectra') loadSourcePayload();
    else renderDetector();
  }
  function deselectSource() {
    if (S.srcId == null) return;
    if (S.rowEl.has(S.srcId)) S.rowEl.get(S.srcId).classList.remove('sel');
    clearMark();
    S.srcId = null;
    renderPins();
    S.payload = null;
    S.detShowSel = false;
    clearTimeout(S.fetchTimer);
    if (S.fetchCtl) { S.fetchCtl.abort(); S.fetchCtl = null; }
    updateMapSelection();
    writeHash();
    updateLinks();
    renderTabSrcLabel();
    $('#srcHeader').textContent = '';
    $('#topWrap').textContent = '';
    $('#specNote').textContent = '';
    $('#hoverInfo').innerHTML = '&nbsp;';
    purge($('#specFig'));
    showSpecLoading(false);
    showSpecEmpty('Select a source in the table or on the MSA map.');
    if (S.tab === 'detector') renderDetector();
  }
  function setMark(sid) {
    sid = sid == null || !S.rowById.has(sid) || sid === S.srcId ? null : sid;
    if (sid === (S.markSid == null ? null : S.markSid)) return;
    clearMark();
    S.markSid = sid;
    renderPins();
    const tr = sid != null ? S.rowEl.get(sid) : null;
    if (tr) { tr.classList.add('mark'); if (!tr.hidden) tr.scrollIntoView({ block: 'nearest' }); }
    updateMapMark();
    renderSpectra();
    renderDetector();
  }
  function clearMark() {
    if (S.markSid == null) return;
    if (S.rowEl.has(S.markSid)) S.rowEl.get(S.markSid).classList.remove('mark');
    S.markSid = null;
    renderPins();
    updateMapMark();
  }
  function moveSelection(dir) {
    const vis = S.visible;
    if (!vis.length) return;
    let i = S.visiblePos.get(S.srcId);
    if (i == null) i = dir > 0 ? 0 : vis.length - 1;
    else i = clamp(i + dir, 0, vis.length - 1);
    if (vis[i] !== S.srcId) selectSource(vis[i], { scroll: true, fromLeft: true });
  }
  function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    if (t.tagName === 'INPUT') return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes((t.type || '').toLowerCase());
    return false;
  }
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      const m = openModalEl();
      if (m) { m.hidden = true; e.preventDefault(); }
      return;
    }
    if (openModalEl() || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); moveSelection(-1); }
  }
  function renderTabSrcLabel() {
    $('#tabSrcLabel').textContent = S.srcId != null ? `source ${S.srcId}` : '';
  }
  function updateLinks() {
    const id = S.runId;
    const viewable = runViewable(S.run);
    const csv = $('#csvLink');
    csv.hidden = !(id && viewable && S.sources);
    if (!csv.hidden) csv.href = `/api/runs/${enc(id)}/sources.csv`;
    const strips = $('#stripsLink');
    strips.hidden = !(id && viewable && S.srcId != null);
    if (!strips.hidden) strips.href = `/api/runs/${enc(id)}/source/${enc(S.srcId)}/strips.fits?half=${S.half}`;
    for (const d of [1, 2]) {
      const a = $('#fitsLink' + d);
      a.hidden = !(id && viewable);
      if (!a.hidden) a.href = `/api/runs/${enc(id)}/detector/${enc(S.cfg)}/${d}.fits`;
    }
  }

  function effectiveColorBy() {
    if (S.truth) return 'z_true';
    const c = COLOR_BY.find((x) => x.key === S.colorBy);
    if (allowed(c)) return c.key;
    const fb = COLOR_BY.find((x) => allowed(x));
    return fb ? fb.key : 'none';
  }
  function renderColorByOptions() {
    const sel = $('#colorBy');
    sel.textContent = '';
    for (const c of COLOR_BY) {
      if (c.sol && !hasSolution()) continue;
      const o = new Option(c.label + (c.truth && !S.truth ? ' (truth)' : ''), c.key);
      o.disabled = !!c.truth && !S.truth;
      sel.add(o);
    }
    if (!Array.from(sel.options).some((o) => !o.disabled)) sel.add(new Option('uniform', 'none'));
    sel.value = effectiveColorBy();
  }
  function statusColor(r, th) {
    if (!S.truth) {
      if (r.status === 'null') return '#8c939b';
      if (r.status === 'missing') return th.missing;
      if (r.status === 'unsolved') return th.unsolved;
      return th.info;
    }
    switch (r.status) {
      case 'correct': return th.ok;
      case 'wrong': return th.bad;
      case 'null': return '#8c939b';
      case 'missing': return th.missing;
      case 'unknown': return th.info;
      default: return th.unsolved;
    }
  }
  function mapText(r) {
    let s = `<b>${r.source_id}</b>  Q${r.quadrant} (${r.shutter_i}, ${r.shutter_j})`;
    if (S.truth) s += `<br>z ${fx(r.z_true, 4)}<br>${esc(String(r.true_names || '').split(',').map((t) => t.trim()).filter(Boolean).map((n) => lineName(n, 1)).join(', ') || 'no detected line')}`;
    if (hasSolution()) s += `<br>z_pipe ${isNum(r.z_best) ? r.z_best.toFixed(4) : (r.status === 'null' ? 'no line' : '—')}` +
      (S.truth ? ` (${esc(STATUS_LABEL[r.status] || r.status)})` : '');
    return s;
  }
  function renderMapLegend(mode, th) {
    const el = $('#mapLegend');
    if (mode !== 'status' || !S.sources) { el.textContent = ''; return; }
    const counts = {};
    for (const r of S.sources) {
      const k = S.truth ? r.status : (['null', 'missing', 'unsolved'].includes(r.status) ? r.status : 'z');
      counts[k] = (counts[k] || 0) + 1;
    }
    const entries = S.truth
      ? [['correct', th.ok], ['wrong', th.bad], ['null', '#8c939b'], ['missing', th.missing], ['unknown', th.info], ['unsolved', th.unsolved]]
      : [['z', th.info], ['null', '#8c939b'], ['missing', th.missing], ['unsolved', th.unsolved]];
    el.innerHTML = entries.filter(([k]) => counts[k])
      .map(([k, c]) => `<span><i style="background:${c}"></i>${k === 'z' ? 'has z' : esc(STATUS_LABEL[k] || k)}</span>`).join('');
  }
  const MSA_NX = 2 * Q_W + 22, MSA_NY = 2 * Q_H + 22;
  let msaFlags = null, msaFlagsPromise = null;
  function loadMsaFlags() {
    if (!msaFlagsPromise) {
      msaFlagsPromise = api('/api/msa_flags').then((j) => {
        const bin = atob(j.flags), u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        msaFlags = u;
        renderMap();
      }, () => { msaFlagsPromise = null; });
    }
  }
  function shutterGrid() {
    const z = Array.from({ length: MSA_NY }, () => new Array(MSA_NX).fill(null));
    for (const [q, xy] of Object.entries(Q_ORIGIN)) {
      const [x0, y0] = xy;
      for (let y = y0 + 1; y <= y0 + Q_H; y++) {
        for (let x = x0 + 1; x <= x0 + Q_W; x++) {
          const i = Q_W - (x - x0), j = Q_H - (y - y0);
          let f = 2;
          if (msaFlags && i >= 0 && i < Q_W && j >= 0 && j < Q_H) f = msaFlags[((Number(q) - 1) * Q_H + j) * Q_W + i];
          z[y][x] = f === 0 ? 1 : (f === 1 ? 2 : 0);
        }
      }
    }
    return z;
  }
  function renderMap() {
    const gd = $('#msaMap');
    if (!S.sources || !S.sources.length || typeof Plotly === 'undefined') { purge(gd); return; }
    if (!msaFlags) loadMsaFlags();
    const th = theme();
    const mode = effectiveColorBy();
    const mk = () => ({ x: [], y: [], c: [], t: [], cd: [] });
    const A = mk(), B = mk(), C = mk();
    const real = runIsReal(S.run);
    const val = { z_best: (r) => r.z_best, z_true: (r) => r.z_true, z_prob: (r) => r.z_prob,
      n_true_names: (r) => r.n_true_names, n_contam: (r) => r.n_contam }[mode];
    let nmax = 1;
    const vals = [];
    for (const r of S.sources) {
      let tgt, c = null;
      if (!S.visibleSet.has(r.source_id)) tgt = C;
      else if (mode === 'status') { tgt = A; c = statusColor(r, th); }
      else if (mode === 'none') { tgt = A; c = th.info; }
      else {
        const v = val(r);
        if (isNum(v)) { tgt = A; c = v; vals.push(v); nmax = Math.max(nmax, v); } else tgt = B;
      }
      tgt.x.push(isNum(r.msa_xf) ? r.msa_xf : r.msa_x); tgt.y.push(isNum(r.msa_yf) ? r.msa_yf : r.msa_y);
      tgt.cd.push(r.source_id); tgt.t.push(mapText(r));
      if (tgt === A) tgt.c.push(c);
    }
    vals.sort((a, b) => a - b);
    const p98 = vals.length ? vals[Math.min(vals.length - 1, Math.floor(0.98 * vals.length))] : 1;
    const cont = mode !== 'status' && mode !== 'none';
    const markerA = { size: 6, color: A.c, line: { width: 0 } };
    if (cont) {
      const sd = {
        z_best: { cs: stops(TURBO), cmin: 0, cmax: 10, title: 'z_pipe' },
        z_true: { cs: stops(TURBO), cmin: 0, cmax: 10, title: 'redshift' },
        z_prob: { cs: stops(RDYLGN), cmin: 0, cmax: 1, title: 'P(z)' },
        n_true_names: { cs: 'Viridis', cmin: 0, cmax: 5, title: 'lines' },
        n_contam: { cs: 'Viridis', cmin: 0, cmax: Math.max(5, p98), title: 'contam' },
      }[mode];
      const gdm = $('#msaMap'), szm = gdm && gdm._fullLayout && gdm._fullLayout._size;
      const wm = szm ? szm.w : (gdm ? gdm.clientWidth - 52 : 0), hm = szm ? szm.h : (gdm ? gdm.clientHeight - 8 : 0);
      const f = wm > 0 && hm > 0 ? Math.min(1, (MSA_NY + 12) * 2 / (MSA_NX + 20) * wm / hm) : 1;
      Object.assign(markerA, { colorscale: sd.cs, cmin: sd.cmin, cmax: sd.cmax, showscale: true,
        colorbar: { thickness: 8, len: 0.9 * f, y: 1 - f / 2, yanchor: 'middle', x: 1.0, xpad: 4, outlinewidth: 0, ticks: 'outside', ticklen: 2, tickcolor: th.axis,
          tickfont: { size: fz(9), color: th.muted }, title: { text: sd.title, side: 'right', font: { size: fz(9.5), color: th.muted } } } });
    }
    const xs = Array.from({ length: MSA_NX }, (_, i) => i), ys = Array.from({ length: MSA_NY }, (_, i) => i);
    const sel = S.rowById.get(S.srcId);
    const base = { type: 'scattergl', mode: 'markers', hovertemplate: '%{text}<extra></extra>', showlegend: false };
    const data = [
      { type: 'heatmap', x: xs, y: ys, z: shutterGrid(), zmin: 0, zmax: 3, xgap: 1, ygap: 1, hoverinfo: 'skip', showscale: false, name: 'shutters',
        colorscale: [[0, th.panel], [1 / 3, th.panel], [1 / 3, '#6c757d'], [2 / 3, '#6c757d'], [2 / 3, '#3d434a'], [1, '#3d434a']] },
      Object.assign({}, base, { x: C.x, y: C.y, text: C.t, customdata: C.cd, marker: { size: 4, color: rgba('#8c939b', 0.45) }, name: 'filtered out' }),
      Object.assign({}, base, { x: B.x, y: B.y, text: B.t, customdata: B.cd, marker: { size: 6, color: '#9aa1a9' }, name: 'no value' }),
      Object.assign({}, base, { x: A.x, y: A.y, text: A.t, customdata: A.cd, marker: markerA, name: 'sources' }),
      Object.assign({ type: 'scattergl', mode: 'markers', hoverinfo: 'skip', showlegend: false, name: 'marked',
        marker: { symbol: 'circle-open', size: 16, color: MARK_COLOR, line: { width: 2, color: MARK_COLOR } } }, selXY(S.markSid != null ? S.rowById.get(S.markSid) : null)),
      Object.assign({ type: 'scattergl', mode: 'markers', hoverinfo: 'skip', showlegend: false, name: 'selected',
        marker: { symbol: 'circle-open', size: 16, color: '#ff2d2d', line: { width: 2, color: '#ff2d2d' } } }, selXY(sel)),
    ];
    const shapes = [], ann = [];
    for (const [q, xy] of Object.entries(Q_ORIGIN)) {
      const [x0, y0] = xy;
      shapes.push({ type: 'rect', xref: 'x', yref: 'y', x0: x0 + 0.5, x1: x0 + Q_W + 0.5, y0: y0 + 0.5, y1: y0 + Q_H + 0.5, line: { color: th.border, width: 1 }, fillcolor: 'rgba(0,0,0,0)' });
      ann.push({ xref: 'x', yref: 'y', x: x0 + 5, y: y0 + Q_H - 2, text: '<b>Q' + q + '</b>', xanchor: 'left', yanchor: 'top', showarrow: false, font: { size: fz(9.5), color: th.faint } });
    }
    const layout = {
      margin: { l: 6, r: cont ? 46 : 6, t: 2, b: 6 },
      paper_bgcolor: th.panel, plot_bgcolor: MSA_BAR_GREY,
      font: { family: FONT, size: fz(10), color: th.muted },
      xaxis: { visible: false, constrain: 'domain', range: [-10, MSA_NX + 10] },
      yaxis: { visible: false, scaleanchor: 'x', scaleratio: 2, constrain: 'domain', constraintoward: 'top', range: [-6, MSA_NY + 6] },
      shapes, annotations: ann, showlegend: false, hovermode: 'closest', dragmode: 'pan',
      uirevision: 'msa|' + S.runId, hoverlabel: hoverStyle(th), modebar: modebarStyle(th),
    };
    renderMapLegend(mode, th);
    const mw = gd.clientWidth - layout.margin.l - layout.margin.r;
    if (mw > 0) gd.style.height = Math.round((MSA_NY + 12) * 2 / (MSA_NX + 20) * mw + layout.margin.t + layout.margin.b) + 'px';
    Plotly.react(gd, data, layout, Object.assign({}, PLOT_CONFIG, { scrollZoom: true, displayModeBar: 'hover' })).then(() => {
      applyMapBars(gd);
      if (!gd._handlersBound && typeof gd.on === 'function') {
        gd._handlersBound = true;
        gd.on('plotly_relayout', () => applyMapBars(gd));
        gd.on('plotly_click', (ev) => {
          const pt = ev && ev.points && ev.points[0];
          if (!pt || pt.customdata == null) return;
          const sid = Number(pt.customdata);
          if (S.rowById.has(sid)) selectSource(sid, { fromLeft: true, toggle: true });
        });
      }
    });
  }
  const MAP_HALF_X = 40, MAP_HALF_Y = 12;
  function mapAspect() {
    const gd = $('#msaMap'), sz = gd && gd._fullLayout && gd._fullLayout._size;
    let w = sz && sz.w, h = sz && sz.h;
    if (!(w > 0 && h > 0) && gd) { w = gd.clientWidth - 52; h = gd.clientHeight - 12; }
    return w > 0 && h > 0 ? h / (2 * w) : (MAP_HALF_Y + 0.5) / (MAP_HALF_X + 0.5);
  }
  const BAR_FRAC_X = 0.07 / 0.27, BAR_FRAC_Y = 0.07 / 0.53;
  const MSA_BAR_GREY = '#adb5bd';
  function applyMapBars(gd) {
    const fl = gd && gd._fullLayout;
    if (!fl || !fl.xaxis || !fl.yaxis || !gd.data || !gd.data.length) return;
    const pxX = fl.xaxis._length / Math.abs(fl.xaxis.range[1] - fl.xaxis.range[0]);
    const pxY = fl.yaxis._length / Math.abs(fl.yaxis.range[1] - fl.yaxis.range[0]);
    const gx = +(BAR_FRAC_X * pxX).toFixed(2), gy = +(BAR_FRAC_Y * pxY).toFixed(2);
    const t = gd.data[0];
    if (t.xgap === gx && t.ygap === gy) return;
    Plotly.restyle(gd, { xgap: [gx], ygap: [gy] }, [0]);
  }
  function selXY(r) {
    if (!r) return { x: [], y: [] };
    return { x: [isNum(r.msa_xf) ? r.msa_xf : r.msa_x], y: [isNum(r.msa_yf) ? r.msa_yf : r.msa_y] };
  }
  function selShape(r) {
    const cx = r && isNum(r.msa_xf) ? r.msa_xf : (r ? r.msa_x : 0), cy = r && isNum(r.msa_yf) ? r.msa_yf : (r ? r.msa_y : 0);
    return r ? { type: 'rect', xref: 'x', yref: 'y', x0: cx - 0.5, x1: cx + 0.5, y0: cy - 0.5, y1: cy + 0.5,
      line: { color: '#ff2d2d', width: 2 }, fillcolor: 'rgba(0,0,0,0)' }
      : { type: 'rect', xref: 'x', yref: 'y', x0: 0, x1: 0, y0: 0, y1: 0, line: { width: 0 }, visible: false };
  }
  function updateMapSelection() {
    const gd = $('#msaMap');
    if (!plotReady(gd) || gd.data.length < 2) return;
    const r = S.rowById.get(S.srcId);
    const xy = selXY(r);
    Plotly.restyle(gd, { x: [xy.x], y: [xy.y] }, [gd.data.length - 1]);
    if (!r) { Plotly.relayout(gd, { 'xaxis.range': [-10, MSA_NX + 10], 'yaxis.range': [-6, MSA_NY + 6] }); return; }
    const xr = gd._fullLayout.xaxis && gd._fullLayout.xaxis.range, yr = gd._fullLayout.yaxis && gd._fullLayout.yaxis.range;
    if (!xr || !yr) return;
    const x = xy.x[0], y = xy.y[0], x0 = Math.min(...xr), x1 = Math.max(...xr), y0 = Math.min(...yr), y1 = Math.max(...yr);
    if (x > x0 + 2 && x < x1 - 2 && y > y0 + 1 && y < y1 - 1) return;
    const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
    Plotly.relayout(gd, { 'xaxis.range': [x - hx, x + hx], 'yaxis.range': [y - hy, y + hy] });
  }

  function updateMapMark() {
    const gd = $('#msaMap');
    if (!plotReady(gd)) return;
    const i = gd.data.findIndex((t) => t.name === 'marked');
    if (i < 0) return;
    const r = S.markSid != null ? S.rowById.get(S.markSid) : null;
    const xy = selXY(r);
    Plotly.restyle(gd, { x: [xy.x], y: [xy.y] }, [i]);
    if (!r || !gd._fullLayout.xaxis) return;
    const xr = gd._fullLayout.xaxis.range, yr = gd._fullLayout.yaxis.range;
    const x = xy.x[0], y = xy.y[0];
    if (x > Math.min(...xr) + 2 && x < Math.max(...xr) - 2 && y > Math.min(...yr) + 1 && y < Math.max(...yr) - 1) return;
    const pts = [[x, y]];
    const sel = S.rowById.get(S.srcId);
    if (sel) { const s0 = selXY(sel); pts.push([s0.x[0], s0.y[0]]); }
    const px = pts.map((p) => p[0]), py = pts.map((p) => p[1]);
    const k = mapAspect();
    const cx = (Math.min(...px) + Math.max(...px)) / 2, cy = (Math.min(...py) + Math.max(...py)) / 2;
    const hx = Math.max((Math.max(...px) - Math.min(...px)) / 2 + 10, ((Math.max(...py) - Math.min(...py)) / 2 + 4) / k, MAP_HALF_X);
    const hy = hx * k;
    Plotly.relayout(gd, { 'xaxis.range': [cx - hx, cx + hx], 'yaxis.range': [cy - hy, cy + hy] });
  }

  function payloadKey(sid, half) { return `${S.runId}|${S.loadedKey}|${sid}|${half}`; }
  function showSpecLoading(on) { $('#specLoading').hidden = !on; }
  function showSpecEmpty(msg, isErr) {
    const el = $('#specEmpty');
    el.textContent = msg;
    el.classList.toggle('errbox', !!isErr);
    el.hidden = false;
  }
  function hideSpecEmpty() { $('#specEmpty').hidden = true; }

  function ensureSpectra() {
    if (S.srcId == null) {
      showSpecEmpty('Select a source in the table or on the MSA map.');
      return;
    }
    const key = payloadKey(S.srcId, S.half);
    if (S.payload && S.payload._key === key) {
      if (S.specDirty) renderSpectra();
      else resize($('#specFig'));
      return;
    }
    loadSourcePayload();
  }
  function loadSourcePayload() {
    const sid = S.srcId, half = S.half, runId = S.runId;
    if (sid == null || !runId) return;
    const key = payloadKey(sid, half);
    renderTabSrcLabel();
    const hit = payloadCache.get(key);
    clearTimeout(S.fetchTimer);
    if (hit) {
      if (S.fetchCtl) { S.fetchCtl.abort(); S.fetchCtl = null; }
      payloadCache.delete(key);
      payloadCache.set(key, hit);
      setPayload(hit);
      return;
    }
    if (S.payload && S.payload.source_id !== sid) {
      $('#topWrap').innerHTML = '<div class="placeholder small">loading solutions…</div>';
      $('#specNote').textContent = '';
    }
    renderSourceHeader();
    showSpecLoading(true);
    if (S.fetchCtl) { S.fetchCtl.abort(); S.fetchCtl = null; }
    S.fetchTimer = setTimeout(() => fetchPayload(runId, sid, half, key), 140);
  }
  async function fetchPayload(runId, sid, half, key) {
    const ctl = new AbortController();
    S.fetchCtl = ctl;
    try {
      const p = await api(`/api/runs/${enc(runId)}/source/${enc(sid)}?half=${half}`, { signal: ctl.signal });
      decodePayload(p, half, key);
      payloadCache.set(key, p);
      while (payloadCache.size > 10) payloadCache.delete(payloadCache.keys().next().value);
      if (S.fetchCtl === ctl) S.fetchCtl = null;
      if (S.runId === runId && S.srcId === sid && S.half === half) setPayload(p);
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      if (S.fetchCtl === ctl) S.fetchCtl = null;
      if (S.runId === runId && S.srcId === sid) {
        showSpecLoading(false);
        purge($('#specFig'));
        showSpecEmpty(`Could not load source ${sid}: ${e.message}`, true);
        toast(`Source ${sid}: ${e.message}`);
      }
    }
  }
  function normalizeGap(st) {
    const n = st.wave.length, det = st.det || [];
    const cols = [];
    for (let i = 0; i < n;) {
      if (det[i] !== 0) { cols.push(i); i++; continue; }
      let j = i;
      while (j < n && det[j] === 0) j++;
      const a = i - 1, b = j;
      if (a >= 1 && b <= n - 2) {
        const w1 = st.wave[a] + (st.wave[a] - st.wave[a - 1]), w2 = st.wave[b] - (st.wave[b + 1] - st.wave[b]);
        if (w1 < w2) { cols.push({ w: w1 }); cols.push({ w: w2 }); }
        else cols.push({ w: 0.5 * (st.wave[a] + st.wave[b]) });
      }
      i = j;
    }
    const col = (arr, gapVal) => (arr ? cols.map((c) => (typeof c === 'number' ? arr[c] : gapVal)) : arr);
    st.wave = cols.map((c) => (typeof c === 'number' ? st.wave[c] : c.w));
    st.xpix = col(st.xpix, -1);
    st.ytrace = col(st.ytrace, null);
    st.det = col(st.det, 0);
    st._spec = col(st._spec, null);
    st._model = col(st._model, null);
    st._err = col(st._err, null);
    st._sig = col(st._sig, null);
    st._z = st._z.map((row) => col(row, null));
    if (st._others) st._others = st._others.map((row) => col(row, 0));
    if (st._sci2d) st._sci2d = st._sci2d.map((row) => col(row, null));
    if (st._err2d) st._err2d = st._err2d.map((row) => col(row, null));
    st.n_cols = st.wave.length;
  }
  const MASK_NSIGMA = 0.5;
  function snrZ(st, z) {
    const sm = isNum(st.sigma_pix_median) && st.sigma_pix_median > 0 ? st.sigma_pix_median : 1;
    const sg = st._sig;
    return z.map((row) => row.map((v, c) => {
      if (v == null) return null;
      const s1 = sg && isNum(sg[c]) && sg[c] > 0 ? sg[c] : sm;
      return v / s1;
    }));
  }
  function showUndet() { return S.specView === 'lines' ? S.undetLines : S.undetData; }
  function paintUndetToggle() { const el = $('#tglUndet'); if (el) el.checked = showUndet(); }
  function maskOn(st) { return S.truth && S.maskOthers && !!st._others && (!runIsReal(S.run) || catalogSnr() != null); }
  function maskedZ(st) {
    const thr = MASK_NSIGMA * (st.sigma_pix_median || 1);
    return st._z.map((row, r) => row.map((v, c) => (st._others[r][c] > thr ? null : v)));
  }
  function extract1D(st, masked) {
    if (!masked) return { spec: st._spec, model: st._model, err: st._err };
    const rows = [];
    st.dy.forEach((d, i) => { if (Math.abs(d) <= 2) rows.push(i); });
    const nr = rows.length, thr = MASK_NSIGMA * (st.sigma_pix_median || 1);
    const nc = st.wave.length, spec = new Array(nc), model = new Array(nc), err = new Array(nc);
    if (st._sci2d) {
      for (let c = 0; c < nc; c++) {
        let s = 0, e2 = 0, k = 0;
        for (const r of rows) {
          const v = st._sci2d[r][c], e = st._err2d ? st._err2d[r][c] : null;
          if (v == null || st._others[r][c] > thr) continue;
          s += v; k++;
          if (e != null) e2 += e * e;
        }
        spec[c] = k >= 2 ? (s / k) * nr : null;
        err[c] = k >= 2 && st._err2d ? Math.sqrt(e2) * nr / k : null;
        model[c] = null;
      }
      return { spec, model, err };
    }
    for (let c = 0; c < nc; c++) {
      let s = 0, k = 0, oth = 0;
      for (const r of rows) {
        const o = st._others[r][c];
        oth += o;
        const v = st._z[r][c];
        if (v == null || o > thr) continue;
        s += v; k++;
      }
      spec[c] = k >= 2 ? (s / k) * nr : null;
      err[c] = k >= 2 && st._err && st._err[c] != null ? st._err[c] * Math.sqrt(nr / k) : null;
      model[c] = st._model && st._model[c] != null ? st._model[c] - oth : null;
    }
    return { spec, model, err };
  }
  function activeConfigs() {
    const e = (S.run && S.run.params && S.run.params.exposure_s) || {};
    const a = CONFIGS.filter((c) => !(c in e) || Number(e[c]) > 0);
    return a.length ? a : CONFIGS.slice();
  }
  function decodePayload(p, half, key) {
    p._key = key;
    p._half = half;
    const act = Array.isArray(p.active) ? p.active : activeConfigs();
    p.strips = (p.strips || []).filter((st) => act.includes(st.cfg));
    for (const st of p.strips || []) {
      if (!st.ok) continue;
      if (!Array.isArray(st.dy)) st.dy = [];
      if (!st.n_cols) st.n_cols = (st.wave || []).length;
      const nr = st.dy.length, nc = st.n_cols;
      const f = b64f32(st.img);
      const z = new Array(nr);
      for (let r = 0; r < nr; r++) {
        const row = new Array(nc);
        const off = r * nc;
        for (let c = 0; c < nc; c++) {
          const v = f && off + c < f.length ? f[off + c] : NaN;
          row[c] = Number.isFinite(v) ? v : null;
        }
        z[r] = row;
      }
      st._z = z;
      st._spec = f32list(b64f32(st.spec1d));
      st._model = f32list(b64f32(st.model1d));
      st._err = f32list(b64f32(st.err1d));
      st._sig = f32list(b64f32(st.sigma));
      const fo = b64f32(st.others);
      st._others = fo ? z.map((_, r) => Array.from(fo.subarray(r * nc, (r + 1) * nc), (v) => (Number.isFinite(v) ? v : 0))) : null;
      const rows2d = (b) => z.map((_, r) => Array.from(b.subarray(r * nc, (r + 1) * nc), (v) => (Number.isFinite(v) ? v : null)));
      const fs = b64f32(st.sci2d), fe = b64f32(st.err2d);
      st._sci2d = fs ? rows2d(fs) : null;
      st._err2d = fe ? rows2d(fe) : null;
      st.img = st.spec1d = st.model1d = st.err1d = st.others = st.sigma = st.sci2d = st.err2d = null;
      normalizeGap(st);
      if (!Array.isArray(st.wave_range) || st.wave_range.length !== 2) {
        const w = st.wave.filter(isNum);
        st.wave_range = [Math.min.apply(null, w), Math.max.apply(null, w)];
      }
    }
  }
  function setPayload(p) {
    const sameSource = S.payload && S.payload.source_id === p.source_id;
    S.payload = p;
    S.solIdx = sameSource ? Math.min(S.solIdx, Math.max(0, solutionsOf(p).length - 1)) : 0;
    showSpecLoading(false);
    hideSpecEmpty();
    renderSourceHeader();
    renderTopTable();
    renderSpectra();
  }
  function solutionsOf(p) {
    if (!p) return [];
    if (Array.isArray(p.top) && p.top.length) return p.top;
    if (p.best) {
      const row = S.rowById.get(p.source_id) || {};
      return [Object.assign({ rank: 1, assoc_idx: null, prob: null, z_prob: row.z_prob, assoc_prob: null, delta: 0 }, p.best)];
    }
    return [];
  }
  function currentSolution() {
    const sols = solutionsOf(S.payload);
    return sols[S.solIdx] || sols[0] || null;
  }

  function verdictHTML(r) {
    switch (r.status) {
      case 'correct': return '<span class="verdict ok" title="|z_best − z_true| ≤ 0.002">✓ correct</span>';
      case 'wrong': return `<span class="verdict bad" title="|z_best − z_true| > 0.002">✗ wrong (Δz ${fsigned(r.z_best - r.z_true, 4)})</span>`;
      case 'null': return '<span class="verdict null">no line</span>';
      case 'missing': return '<span class="verdict miss">missing from the solution</span>';
      case 'unknown': return '<span class="verdict null">z_true unknown</span>';
      case 'unsolved': return '<span class="verdict null">not solved</span>';
      default: return '';
    }
  }
  function splitList(s) { return String(s == null ? '' : s).split(',').map((t) => t.trim()); }
  function renderSourceHeader() {
    const el = $('#srcHeader');
    const sid = S.srcId;
    if (sid == null) { el.textContent = ''; return; }
    const p = S.payload && S.payload.source_id === sid ? S.payload : null;
    const r = S.rowById.get(sid) || (p && p.summary) || {};
    const sol = hasSolution();
    const best = sol && p ? p.best : null;
    const item = (k, v) => `<span class="mi"><span class="mk">${k}</span><span class="mv">${v}</span></span>`;
    const items = [];
    const real = runIsReal(S.run);
    if (real) {
      if (S.truth && catalogSnr() != null) items.push(item('redshift', isNum(r.z_true) ? r.z_true.toFixed(4) : 'none'));
      if (S.truth && (r.cat_flag || r.cat_comment)) items.push(item('catalogue', esc([r.cat_flag ? `flag ${r.cat_flag}` : '', r.cat_comment || ''].filter(Boolean).join(' · '))));
    }
    if (S.truth && (!real || catalogSnr() != null)) {
      const det = String(r.true_names || '').split(',').map((t) => t.trim()).filter(Boolean).map((n) => lineName(n, 1));
      const seen = new Set(String(r.true_names || '').split(',').map((t) => t.trim()).filter(Boolean));
      const other = new Set();
      const rest = (p && p.rest_lines) || {};
      if (isNum(r.z_true)) {
        for (const st of (p && p.strips) || []) {
          if (!st.ok) continue;
          const cov = coveredRanges(st);
          for (const name of Object.keys(rest)) {
            const lam = rest[name] * (1 + r.z_true);
            if (!seen.has(name) && cov.some(([w0, w1]) => lam >= w0 && lam <= w1)) other.add(name);
          }
        }
      }
      items.push(item('detected lines', esc(det.length ? det.join(', ') : 'none')));
      if (other.size) items.push(item('undetected lines', `<span class="mo">${esc(LINE_ORDER_JS.filter((n) => other.has(n)).map((n) => lineName(n, 1)).join(', '))}</span>`));
    }
    if (real && isNum(r.ra) && isNum(r.dec)) {
      const url = `${JADES_FITSMAP}?ra=${r.ra.toFixed(7)}&dec=${r.dec.toFixed(7)}&zoom=${JADES_FITSMAP_ZOOM}`;
      items.push(`<span class="mi"><a class="mv fitsmap" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="JADES GOODS-S FitsMap at RA ${r.ra.toFixed(5)}, Dec ${r.dec.toFixed(5)}">FitsMap ↗</a></span>`);
    }
    let h =`<div class="srcmeta"><span class="srctitle">Source ${sid}</span>${items.join('')}</div>`;
    if (sol) {
      let zb = isNum(r.z_best) ? r.z_best.toFixed(5) : (r.status === 'null' ? 'no line' : '—');
      if (isNum(r.z_best) && best && isNum(best.z_err)) zb += ` ± ${fsci(best.z_err, 2)}`;
      h += `<div class="srcline1"><span class="muted">pipeline</span><span>z <b>${zb}</b> · P(z) <b>${fprob(r.z_prob)}</b></span>` +
        (S.truth ? verdictHTML(r) : '') + (r.confident ? '<span class="flagtag conf">confident</span>' : '') + '</div>';
    }
    const names = best && Array.isArray(best.line_names) && best.line_names.length ? Array.from(new Set(best.line_names)).join(', ') : '';
    if (names) h += `<div class="srclines"><span class="muted">pipeline lines:</span> ${esc(names)}</div>`;
    if (best && (best.notes || isNum(best.log_p_penalty))) {
      const pen = isNum(best.log_p_penalty) && best.log_p_penalty !== 0 ? `penalty ${best.log_p_penalty.toFixed(2)}` : '';
      h += `<div class="srcnotes">${esc([pen, best.notes || ''].filter(Boolean).join(' — '))}</div>`;
    }
    if (best && Array.isArray(best.line_ids) && best.line_ids.length) {
      const dw = splitList(best.dwave), dy = splitList(best.dy), fl = splitList(best.fluxes), bf = splitList(best.log_bf_each);
      let t = '<table><tr><th>id</th><th>name</th><th>Δλ</th><th>Δy</th><th>flux</th><th>log BF</th></tr>';
      best.line_ids.forEach((kl, i) => {
        t += `<tr><td>${esc(Array.isArray(kl) ? kl.join('_') : kl)}</td><td>${esc((best.line_names || [])[i] || '')}</td>` +
          `<td>${esc(dw[i] || '')}</td><td>${esc(dy[i] || '')}</td><td>${esc(fl[i] || '')}</td><td>${esc(bf[i] || '')}</td></tr>`;
      });
      t += '</table>';
      const open = el.querySelector('details.linedetails') && el.querySelector('details.linedetails').open;
      h += `<details class="linedetails"${open ? ' open' : ''}><summary>best-solution line details</summary>${t}</details>`;
    }
    el.innerHTML = h;
  }
  function linesCell(s) {
    if (!isNum(s.z)) return '<i class="muted">no line</i>';
    const names = Array.isArray(s.line_names) ? s.line_names : [];
    const ids = Array.isArray(s.line_ids) ? s.line_ids : [];
    const groups = new Map();
    names.forEach((n, i) => {
      if (!groups.has(n)) groups.set(n, []);
      const kl = ids[i];
      if (Array.isArray(kl)) groups.get(n).push(kl.join('_'));
    });
    if (!groups.size) return esc(ids.map((kl) => (Array.isArray(kl) ? kl.join('_') : kl)).join(', '));
    return Array.from(groups, ([n, list]) =>
      `<span class="ln" title="${esc(list.join(', '))}">${esc(n)}${list.length > 1 ? `<sub>×${list.length}</sub>` : ''}</span>`).join(', ');
  }
  function renderTopTable() {
    const wrap = $('#topWrap');
    const p = S.payload;
    $('#solBox').hidden = !hasSolution();
    $('#solToggleWrap').hidden = !hasSolution();
    if (!p || !hasSolution()) { wrap.textContent = ''; return; }
    const sols = solutionsOf(p);
    $('#solSummary').textContent = `Pipeline solutions (${sols.length})`;
    if (!sols.length) {
      wrap.innerHTML = '<div class="placeholder small">No solution rows for this source.</div>';
      return;
    }
    const r = S.rowById.get(p.source_id) || p.summary || {};
    const zt = isNum(r.z_true) ? r.z_true : null;
    let h = '<table class="grid toptable"><thead><tr><th>#</th><th>z</th><th class="t-only">Δz</th>' +
      '<th title="posterior probability of this (association, z) row">prob</th><th title="posterior probability of this redshift">P(z)</th>' +
      '<th title="posterior probability of this line association">P(assoc)</th><th>log odds</th><th title="log odds relative to the global best">Δ</th>' +
      '<th class="lines">lines</th><th class="notes">notes</th></tr></thead><tbody>';
    sols.forEach((s, i) => {
      const isNull = !isNum(s.z);
      const dz = !isNull && zt != null ? s.z - zt : null;
      const dzCls = dz == null ? '' : (Math.abs(dz) > WRONG_DZ ? 'bad' : 'ok');
      h += `<tr data-i="${i}"${i === S.solIdx ? ' class="sel"' : ''}>` +
        `<td>${s.rank != null ? s.rank : i + 1}</td>` +
        `<td>${isNull ? '<i class="muted">no line</i>' : s.z.toFixed(5)}</td>` +
        `<td class="t-only ${dzCls}">${dz == null ? '—' : fsigned(dz, 4)}</td>` +
        `<td>${fprob(s.prob)}</td><td>${fprob(s.z_prob)}</td><td>${fprob(s.assoc_prob)}</td>` +
        `<td>${fx(s.log_odds, 2)}</td><td>${fx(s.delta, 2)}</td>` +
        `<td class="lines">${linesCell(s)}</td>` +
        `<td class="notes" title="${esc(s.notes || '')}">${esc(s.notes || '')}</td></tr>`;
    });
    h += '</tbody></table>';
    wrap.innerHTML = h;
  }
  function selectSolution(i) {
    const sols = solutionsOf(S.payload);
    if (!sols[i] || i === S.solIdx) return;
    S.solIdx = i;
    $$('#topWrap tbody tr').forEach((tr) => tr.classList.toggle('sel', Number(tr.dataset.i) === i));
    renderSpectra();
  }

  function specGeometry() {
    const g = GEO;
    const n = Math.max(1, (S.payload && S.payload.strips && S.payload.strips.length) || 4);
    const plotH = n * g.rowH + (n - 1) * g.gap + g.gap1d + g.h1d;
    const dom = [];
    let top = plotH - g.h1d - g.gap1d;
    for (let r = 0; r < n; r++) { dom.push([(top - g.rowH) / plotH, top / plotH]); top -= g.rowH + g.gap; }
    return { plotH, H: plotH + g.mt + g.mb, dom, dom1d: [(plotH - g.h1d) / plotH, 1] };
  }
  const CMAPS = {
    magma: ['#000004', '#1d1147', '#51127c', '#822681', '#b73779', '#e75263', '#fc8961', '#fec488', '#fcfdbf'],
    inferno: ['#000004', '#1f0c48', '#550f6d', '#88226a', '#bc3754', '#e45a31', '#f98e09', '#f8c932', '#fcffa4'],
    viridis: ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'],
    gray: ['#000000', '#ffffff'],
  };
  function hex2rgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function cmapAt(name, t) {
    const c = CMAPS[name] || CMAPS.magma;
    const u = clamp(t, 0, 1) * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(u)), f = u - i;
    const a = hex2rgb(c[i]), b = hex2rgb(c[i + 1]);
    return `rgb(${Math.round(a[0] + f * (b[0] - a[0]))},${Math.round(a[1] + f * (b[1] - a[1]))},${Math.round(a[2] + f * (b[2] - a[2]))})`;
  }
  function colorscale(zmin, zmax, beta) {
    const n = 48, out = [], asinh = S.stretch === 'asinh';
    const a0 = Math.asinh(zmin / beta), a1 = Math.asinh(zmax / beta);
    for (let i = 0; i <= n; i++) {
      const p = i / n;
      const t = asinh ? (Math.asinh((zmin + p * (zmax - zmin)) / beta) - a0) / (a1 - a0) : p;
      out.push([p, cmapAt(S.cmap, t)]);
    }
    return out;
  }
  const BR_GAP = 2.0, BR_LEN = 1.5;
  function bracketTrace(xa, ya, pts, color, o) {
    const X = [], Y = [], H = [];
    for (const p of pts) {
      X.push(p.x, p.x, null);
      Y.push(p.y - BR_GAP, p.y - BR_GAP - BR_LEN, null);
      H.push(p.h, p.h, '');
    }
    return { type: 'scatter', mode: 'lines', xaxis: xa, yaxis: ya, x: X, y: Y, hovertext: H, hoverinfo: 'text', connectgaps: false,
      line: { color, width: o.width || 1.6, dash: o.dash || 'solid' }, opacity: o.opacity != null ? o.opacity : 1, showlegend: false };
  }
  const PARTNER = { OIII4960: 'OIII5008', NII6548: 'Halpha', NII6584: 'Halpha', SII6716: 'SII6731' };
  const GROUP = { OIII4960: '[OIII]', NII6548: '[NII]', NII6584: '[NII]', SII6716: '[SII]' };
  function labelFor(name, detected) {
    if (SHORT[name]) return SHORT[name];
    const partner = PARTNER[name];
    if (partner && detected.has(partner)) return '';
    if (name === 'NII6548' && detected.has('NII6584')) return '';
    return GROUP[name] || name;
  }
  function lineColor(owner, sid) {
    if (!S.truth) return OWNER.neutral;
    if (owner == null) return OWNER.unknown;
    if (owner < 0) return OWNER.fake;
    return owner === sid ? OWNER.self : OWNER.other;
  }
  function lineHover(ln, sid, matchedName) {
    const real = runIsReal(S.run);
    let s = (real ? `<b>${esc(ln.k)}_${esc(ln.id)}</b>  S/N = ${isNum(ln.I) && ln.Ie > 0 ? (ln.I / ln.Ie).toFixed(1) : '—'}`
      : `<b>${esc(ln.k)}_${esc(ln.id)}</b>  I = ${fx(ln.I, 2)} ± ${fx(ln.Ie, 2)}${ln.above ? '' : ' (below the 6.0 cut)'}`) +
      `<br>Δy = ${fx(ln.dy, 2)} px · λ = ${fx(ln.wave, 5)} µm · NRS${esc(ln.det)}`;
    if (matchedName != null) s += `<br>matched as <b>${esc(matchedName)}</b>`;
    if (S.truth) {
      if (ln.owner == null) s += real ? '<br>source unknown (no catalogue line within 2 px)' : '<br>source unknown';
      else if (ln.owner < 0) s += '<br>fake (cosmic ray)';
      else {
        s += `<br>${ln.owner === sid ? 'this source' : 'source ' + esc(ln.owner)}: ${esc(ln.name ? lineName(ln.name, ln.order) : '?')}` +
          (ln.order === 2 ? ' (2nd order)' : '');
        const o = real && ln.owner !== sid ? S.rowById.get(ln.owner) : null;
        if (o && isNum(o.z_true)) s += ` · z ${o.z_true.toFixed(4)}`;
      }
    }
    return s;
  }
  function tickSegs(rest, z, order, range, y0, len) {
    const x = [], y = [], text = [], hover = [];
    for (const name of Object.keys(rest)) {
      const lam = order * rest[name] * (1 + z);
      if (!(lam >= range[0] && lam <= range[1])) continue;
      const lab = name + (order === 2 ? '²' : '');
      const h = `${esc(lab)}  λ = ${lam.toFixed(4)} µm  (z = ${z.toFixed(4)}${order === 2 ? ', 2nd order' : ''})`;
      x.push(lam, lam, null);
      y.push(y0, y0 + len, null);
      text.push('', esc(lab), '');
      hover.push(h, h, '');
    }
    return { x, y, text, hover };
  }
  function tickTrace(xa, ya, T, color, dash, width, labels, uid) {
    const t = {
      type: 'scatter', mode: labels ? 'lines+text' : 'lines', xaxis: xa, yaxis: ya, x: T.x, y: T.y,
      hovertext: T.hover, hoverinfo: 'text', line: { color, width, dash }, showlegend: false, connectgaps: false, uid,
    };
    if (labels) {
      t.text = T.text;
      t.textposition = 'bottom center';
      t.textfont = { size: fz(9), color };
    }
    return t;
  }
  function bandPolygon(wave, spec, err) {
    const x = [], y = [];
    const n = wave.length;
    let i = 0;
    while (i < n) {
      while (i < n && (spec[i] == null || err[i] == null || wave[i] == null)) i++;
      const s0 = i;
      while (i < n && spec[i] != null && err[i] != null && wave[i] != null) i++;
      if (i - s0 >= 2) {
        for (let k = s0; k < i; k++) { x.push(wave[k]); y.push(spec[k] + err[k]); }
        for (let k = i - 1; k >= s0; k--) { x.push(wave[k]); y.push(spec[k] - err[k]); }
        x.push(null); y.push(null);
      }
    }
    return { x, y };
  }

  const LINE_LABEL = {
    OII3727: '[OII]3727', NeIII3868: '[NeIII]3968', Hgamma: 'Hγ', Hbeta: 'Hβ', OIII4960: '[OIII]4959', OIII5008: '[OIII]5007',
    NII6548: '[NII]6548', Halpha: 'Hα', NII6584: '[NII]6583', SII6716: '[SII]6716', SII6731: '[SII]6731', SIII9532: '[SIII]9531',
    HeI: 'HeI 10830', HPaB12818: 'Paβ', HPaA18571: 'Paα',
    CIV1549: 'CIV1549', HeII1640: 'HeII1640', OIII1663: 'OIII]1663', CIII1908: 'CIII]1908', NeIV2424: '[NeIV]2424',
    NeV3346: '[NeV]3346', NeIII3869: '[NeIII]3869', Hdelta: 'Hδ', OIII4363: '[OIII]4363', HeII4686: 'HeII4686',
    HeI5876: 'HeI5876', OI6300: '[OI]6300', HeI7281: 'HeI7281', SIII9069: '[SIII]9069', HPaD10049: 'Paδ', HPaG10938: 'Paγ',
  };

  const FLUX_LOG_RANGE = [Math.log10(5), Math.log10(100)];
  const FLUX_SCALE = ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#a6d531'].map((c, i, a) => [i / (a.length - 1), c]);
  const LINES_BG = '#ffffff';
  const NO_COVER_GREY = '#dee2e6';
  function detViewNow() { return runIsReal(S.run) && !(S.run.real && S.run.real.stack) ? 'original' : S.detView; }
  function lineColorVal(I, Ie) { return runIsReal(S.run) ? Math.log10(Math.max(I / Ie, 1e-3)) : Math.log10(Math.max(I, 1e-3)); }
  function fluxColorbar(th, y, len) {
    return { thickness: 9, len, lenmode: 'fraction', y, yanchor: 'middle', ypad: 0, x: 1.005, xpad: 4, outlinewidth: 0, ticks: 'outside', ticklen: 2, tickcolor: th.axis,
      tickvals: [5, 10, 20, 50, 100].map(Math.log10), ticktext: ['5', '10', '20', '50', '100'],
      tickfont: { size: fz(9), color: th.muted }, title: { text: runIsReal(S.run) ? 'S/N' : 'flux [10<sup>−19</sup> erg s<sup>−1</sup> cm<sup>−2</sup>]', side: 'right', font: { size: fz(9.5), color: th.muted } } };
  }
  const LINE_RED = '#ff2d2d';
  const MARK_COLOR = '#d946ef';
  const UNDET_GREY = '#8c939b';
  function undetColor() { return S.specView === 'lines' ? UNDET_GREY : '#ffffff'; }
  const NAME_SHADOW = '0.2px 0 0 #fff, -0.2px 0 0 #fff, 0 0.2px 0 #fff, 0 -0.2px 0 #fff';
  const LINE_ORDER_JS = FLUX_LINES;
  function lineName(name, order) { return (LINE_LABEL[name] || name) + (order === 2 ? '²' : ''); }
  function labelLayout(items, fontPx) {
    const [x0, x1] = currentXRange();
    const umPerPx = (x1 - x0) / plotWidthPx();
    const width = (it) => (String(it.text).length * 0.55 * fontPx + 2) * umPerPx;
    const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x);
    const out = new Array(items.length);
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const xc = group.reduce((acc, i) => acc + items[i].x, 0) / group.length;
      group.forEach((i, k) => { out[i] = { x: xc, row: k }; });
      group = [];
    };
    for (const i of order) {
      if (group.length) {
        const j = group[group.length - 1];
        if (items[i].x - items[j].x >= 0.45 * (width(items[i]) + width(items[j]))) flush();
      }
      group.push(i);
    }
    flush();
    return out;
  }
  const LABEL_EXPEL_PX = 1;
  function markSnr() { const v = S.run && S.run.params && Number(S.run.params.detect_snr); return v > 0 ? v : 7; }
  function catalogSnr() { const v = runIsReal(S.run) && S.run.params && Number(S.run.params.catalog_snr); return v > 0 ? v : null; }
  function specCatalogName() { return (S.run && S.run.params && S.run.params.spec_catalog) || 'spectroscopic catalogue'; }
  function detCutText() { return catalogSnr() != null ? `S/N ≥ ${catalogSnr()} in ${specCatalogName()}` : `S/N > ${markSnr()}`; }
  function catalogLines(row) {
    if (!runIsReal(S.run)) return [];
    return String((row && row.true_names) || '').split(',').map((t) => t.trim()).filter(Boolean);
  }
  function marked(ln) { return isNum(ln.I) && isNum(ln.Ie) && ln.Ie > 0 && ln.I / ln.Ie > markSnr(); }
  function repelShifts(xsData, fontPx) {
    const [x0, x1] = currentXRange();
    const pxPerUm = plotWidthPx() / (x1 - x0);
    const xs = xsData.map((x) => (x - x0) * pxPerUm);
    const minSep = 1.0 * fontPx + LABEL_EXPEL_PX;
    const blocks = [];
    for (const i of xs.map((_, k) => k).sort((a, b) => xs[a] - xs[b])) {
      blocks.push({ ids: [i], mean: xs[i] });
      while (blocks.length > 1) {
        const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
        const aEnd = a.mean + 0.5 * (a.ids.length - 1) * minSep, bStart = b.mean - 0.5 * (b.ids.length - 1) * minSep;
        if (bStart - aEnd >= minSep) break;
        const ids = a.ids.concat(b.ids);
        blocks.splice(-2, 2, { ids, mean: ids.reduce((acc, k) => acc + xs[k], 0) / ids.length });
      }
    }
    const shift = new Array(xs.length).fill(0);
    for (const b of blocks) b.ids.forEach((k, j) => { shift[k] = b.mean + (j - 0.5 * (b.ids.length - 1)) * minSep - xs[k]; });
    return shift;
  }
  function plotWidthPx() {
    const gd = $('#specFig');
    const xa = gd && gd._fullLayout && gd._fullLayout.xaxis;
    if (xa && xa._length) return xa._length;
    return Math.max(300, ((gd && gd.clientWidth) || 1000) - 72);
  }
  const ZOOM_HALF_UM = 0.05;
  function defaultSpecRange(p) {
    let best = null;
    for (const st of p.strips || []) {
      if (!st.ok) continue;
      for (const ln of st.lines || []) {
        if (ln.owner !== p.source_id || ln.order === 2 || !marked(ln)) continue;
        const snr = ln.I / ln.Ie;
        if (!best || snr > best.snr) best = { snr, x: isNum(ln.true_wave) ? ln.true_wave : ln.wave };
      }
    }
    return best ? [best.x - ZOOM_HALF_UM, best.x + ZOOM_HALF_UM] : X_RANGE.slice();
  }
  function currentXRange() {
    if (S.forceRange) return S.forceRange.slice();
    const gd = $('#specFig');
    const r = gd && gd._fullLayout && gd._fullLayout.xaxis && gd._fullLayout.xaxis.range;
    return r ? [Math.min(r[0], r[1]), Math.max(r[0], r[1])] : X_RANGE.slice();
  }
  function binFactor(st) {
    const [x0, x1] = currentXRange();
    const pxPerUm = plotWidthPx() / (x1 - x0);
    const w = st.wave, det = st.det || [];
    const steps = [];
    for (let i = 1; i < w.length; i++) {
      if (det[i] === 0 || det[i - 1] === 0 || w[i] < x0 || w[i] > x1) continue;
      steps.push(w[i] - w[i - 1]);
    }
    if (!steps.length) return 1;
    steps.sort((a, b) => a - b);
    const colsPerPx = 1 / (steps[steps.length >> 1] * pxPerUm);
    return Math.max(1, Math.ceil(colsPerPx - 1e-6));
  }
  function binsChanged() {
    const p = S.payload;
    if (!p) return false;
    const key = (p.strips || []).map((st) => (st.ok ? binFactor(st) : 0)).join(',');
    if (key === S.binKey) return false;
    S.binKey = key;
    return true;
  }
  const HEAT_XGAP = 1e-6;
  function binStrip(st, z) {
    const b = binFactor(st);
    if (b <= 1) return { x: st.wave, z, idx: null, b: 1 };
    const n = st.wave.length, det = st.det || [];
    const groups = [];
    for (let i = 0; i < n;) {
      if (det[i] === 0) { groups.push([i]); i++; continue; }
      let j = i;
      while (j < n && det[j] === det[i]) j++;
      for (let k = i; k < j; k += b) {
        const g = [];
        for (let m = k; m < Math.min(j, k + b); m++) g.push(m);
        groups.push(g);
      }
      i = j;
    }
    const x = groups.map((g) => g.reduce((acc, c) => acc + st.wave[c], 0) / g.length);
    const idx = groups.map((g) => g[g.length >> 1]);
    const zb = z.map((row) => groups.map((g) => {
      let m = null;
      for (const c of g) { const v = row[c]; if (v != null && (m == null || v > m)) m = v; }
      return m;
    }));
    return { x, z: zb, idx, b };
  }
  function coveredRanges(st) {
    const out = [], w = st.wave, det = st.det || [];
    let a = null, prev = null;
    for (let i = 0; i < w.length; i++) {
      const ok = det[i] !== 0 && isNum(w[i]);
      if (ok && a == null) a = w[i];
      if (!ok && a != null) { out.push([a, prev]); a = null; }
      if (ok) prev = w[i];
    }
    if (a != null) out.push([a, prev]);
    return out;
  }
  function renderSpectra() {
    const gd = $('#specFig');
    for (const id of ['tglMask', 'tglUndet']) {
      const l = $('#' + id) && $('#' + id).closest('label');
      if (l) l.hidden = runIsReal(S.run) && catalogSnr() == null;
    }
    if (S.tab !== 'spectra') { S.specDirty = true; return; }
    const p = S.payload;
    if (!p || p.source_id !== S.srcId || typeof Plotly === 'undefined') return;
    S.specDirty = false;
    S.binKey = (p.strips || []).map((st) => (st.ok ? binFactor(st) : 0)).join(',');
    const th = theme();
    const geo = specGeometry();
    const half = p._half;
    const sid = p.source_id;
    const sol = currentSolution();
    const zSol = sol && isNum(sol.z) ? sol.z : null;
    const row = S.rowById.get(sid) || p.summary || {};
    const zTrue = S.truth && isNum(row.z_true) ? row.z_true : null;
    const matched = new Map();
    if (sol && Array.isArray(sol.line_ids)) {
      sol.line_ids.forEach((kl, i) => { if (Array.isArray(kl)) matched.set(kl[0] + '_' + kl[1], (sol.line_names || [])[i] || ''); });
    }
    const rest = p.rest_lines || {};
    const so = p.second_order || {};
    const strips = p.strips || [];
    const data = [], kinds = [], shapes = [], ann = [];
    const yTop = half + 0.5, yBot = -half - 0.5;
    const solTop = hasSolution() && S.showSol && zSol != null ? 1.8 : 0;
    const layout = {
      height: geo.H,
      margin: { l: 66, r: 12, t: GEO.mt, b: GEO.mb },
      paper_bgcolor: th.panel, plot_bgcolor: th.panel,
      font: { family: FONT, size: fz(10.5), color: th.muted },
      hovermode: 'closest', dragmode: 'zoom', showlegend: true,
      hoverdistance: 2,
      legend: { orientation: 'h', x: 0, xanchor: 'left', y: 1.0, yanchor: 'bottom', font: { size: fz(10.5), color: th.muted }, bgcolor: 'rgba(0,0,0,0)' },
      hoverlabel: hoverStyle(th), modebar: modebarStyle(th),
      uirevision: 'spec|' + S.runId,
      shapes, annotations: ann,
    };
    let wmin = Infinity, wmax = -Infinity;
    let fluxBarShown = false;
    layout.margin.r = 74;
    const NS = geo.dom.length;
    for (let r = 0; r < NS; r++) {
      const st = strips[r] || { cfg: CONFIGS[r], k: r + 1, ok: false };
      const xa = r ? 'x' + (r + 1) : 'x', ya = r ? 'y' + (r + 1) : 'y';
      const frame = CFG_COLOR[st.cfg || CONFIGS[r]] || th.axis;
      const xax = {
        anchor: ya, range: (S.forceRange || X_RANGE).slice(), autorange: false, showticklabels: false, ticks: 'outside', ticklen: 3, tickcolor: th.axis,
        showgrid: false, zeroline: false, showline: true, mirror: true, linecolor: frame, linewidth: 2,
      };
      if (r) xax.matches = 'x';
      if (r === NS - 1) {
        Object.assign(xax, { showticklabels: true, ticklen: 4, tickfont: { size: fz(10), color: th.muted },
          title: { text: 'Observed wavelength [µm]', font: { size: fz(11), color: th.fg }, standoff: 8 } });
      }
      layout[r ? 'xaxis' + (r + 1) : 'xaxis'] = xax;
      layout[r ? 'yaxis' + (r + 1) : 'yaxis'] = {
        domain: geo.dom[r], anchor: xa, range: [yBot, yTop + solTop], autorange: false, fixedrange: true,
        zeroline: false, showgrid: false, ticks: 'outside', ticklen: 3, tickcolor: th.axis, tickfont: { size: fz(9.5), color: th.muted }, dtick: half >= 10 ? 5 : 3,
        title: { text: 'Δy [px]', font: { size: fz(10), color: th.muted }, standoff: 4 }, showline: true, mirror: true, linecolor: frame, linewidth: 2,
      };
      shapes.push({ type: 'rect', xref: xa + ' domain', yref: ya + ' domain', x0: 0, x1: 1, y0: 0, y1: 1,
        fillcolor: S.specView === 'lines' ? NO_COVER_GREY : th.stripBg, line: { width: 0 }, layer: 'below' });
      if (S.specView === 'lines' && st.ok) {
        for (const [w0, w1] of coveredRanges(st)) {
          shapes.push({ type: 'rect', xref: xa, yref: ya + ' domain', x0: w0, x1: w1, y0: 0, y1: 1, fillcolor: LINES_BG, line: { width: 0 }, layer: 'below' });
        }
      }
      const parts = String(st.cfg || CONFIGS[r]).split('_');
      ann.push({
        xref: 'paper', yref: ya + ' domain', x: 0.004, y: 0.965, xanchor: 'left', yanchor: 'top', showarrow: false,
        text: `<b>${esc(parts[0])}</b><span style="color:#c9ced6"> / ${esc(parts[1] || '')}</span>`,
        font: { family: FONT, size: fz(10.5), color: '#ffffff' }, bgcolor: frame, borderpad: 3,
      });
      if (!st.ok) {
        ann.push({ xref: 'paper', yref: ya + ' domain', x: 0.5, y: 0.5, showarrow: false, text: 'no trace', font: { size: fz(11), color: '#8b949e' } });
        continue;
      }
      const wr = st.wave_range;
      wmin = Math.min(wmin, wr[0]);
      wmax = Math.max(wmax, wr[1]);
      if (S.specView === 'lines') {
        const T = { x: [], y: [], h: [], c: [], s: [], o: [] };
        for (const ln of st.lines || []) {
          if (!marked(ln)) continue;
          const own = ln.owner === sid;
          if (!own && S.truth && S.maskOthers && (!runIsReal(S.run) || ln.owner != null)) continue;
          T.x.push(ln.wave); T.y.push(ln.dy); T.c.push(lineColorVal(ln.I, ln.Ie)); T.s.push(own ? 15 : 10);
          T.h.push(lineHover(ln, sid, null) + `<br>S/N ${(ln.I / ln.Ie).toFixed(1)}`);
          T.o.push(ln.owner == null ? null : ln.owner);
        }
        if (T.x.length) {
          const g = specGeometry();
          data.push({ type: 'scatter', mode: 'markers', xaxis: xa, yaxis: ya, x: T.x, y: T.y, hovertext: T.h, hoverinfo: 'text', showlegend: false,
            customdata: T.o, meta: 'hv',
            marker: { symbol: 'line-ns-open', size: T.s, color: T.c, colorscale: FLUX_SCALE, cmin: FLUX_LOG_RANGE[0], cmax: FLUX_LOG_RANGE[1],
              line: { width: 2.2 }, showscale: !fluxBarShown, colorbar: fluxColorbar(th, (g.dom[0][1] + g.dom[g.dom.length - 1][0]) / 2, g.dom[0][1] - g.dom[g.dom.length - 1][0]) } });
          kinds.push({ kind: 'lines', row: r });
          fluxBarShown = true;
        }
      }
      const sig = isNum(st.sigma_pix_median) && st.sigma_pix_median > 0 ? st.sigma_pix_median : 1;
      const bin = binStrip(st, snrZ(st, maskOn(st) ? maskedZ(st) : st._z));
      st._binIdx = bin.idx;
      const sigb = 1;
      const zmin = -0.5, zmax = S.maxSigma;
      if (S.specView !== 'lines') data.push({
        type: 'heatmap', xaxis: xa, yaxis: ya, x: bin.x, y: st.dy, z: bin.z, xgap: HEAT_XGAP,
        zmin, zmax, zauto: false, colorscale: colorscale(zmin, zmax, sigb),
        showscale: r === 0, hoverongaps: false, name: parts[0], uid: 'heat' + r,
        colorbar: { thickness: 9, len: geo.dom[0][1] - geo.dom[NS - 1][0], lenmode: 'fraction', y: (geo.dom[0][1] + geo.dom[NS - 1][0]) / 2,
          yanchor: 'middle', ypad: 0, x: 1.005, xpad: 4, outlinewidth: 0, ticks: 'outside', ticklen: 2, tickcolor: th.axis,
          tickfont: { size: fz(9), color: th.muted }, title: { text: 'S/N', side: 'right', font: { size: fz(9.5), color: th.muted } } },
        hovertemplate: `λ=%{x:.4f} µm<br>Δy=%{y} px<br>S/N %{z:.1f}<extra>${esc(parts[0])}</extra>`,
      });
      if (S.specView !== 'lines') kinds.push({ kind: 'heat', row: r });
      if (maskOn(st) && S.specView !== 'lines') {
        const ub = binStrip(st, st._z);
        const wz = bin.z.map((row, i) => row.map((v, c) => (v == null && ub.z[i][c] != null ? 1 : null)));
        data.push({ type: 'heatmap', xaxis: xa, yaxis: ya, x: bin.x, y: st.dy, z: wz, zmin: 0, zmax: 1, xgap: HEAT_XGAP,
          colorscale: [[0, '#ffffff'], [1, '#ffffff']], showscale: false, hoverinfo: 'skip', uid: 'mask' + r });
        kinds.push({ kind: 'mask', row: r });
      }
      if (S.showTrace) {
        data.push({ type: 'scatter', mode: 'lines', xaxis: xa, yaxis: ya, x: [wr[0], wr[1]], y: [0, 0], hoverinfo: 'skip', showlegend: false,
          line: { color: 'rgba(120,220,255,0.55)', width: 1, dash: 'dash' }, uid: 'own' + r });
        kinds.push({ kind: 'own', row: r });
      }

      const own1 = new Set(), own2 = new Set();
      const ownLines = (st.lines || []).filter((ln) => marked(ln) && ln.owner === sid && ln.order !== 2);
      for (const ln of ownLines) (ln.order === 2 ? own2 : own1).add(ln.name);
      const hov = { x: [], y: [], text: [], cd: [] };
      for (const ln of (st.lines || []).filter((l) => (runIsReal(S.run) ? marked(l) : l.above))) {
        const key = (ln.k != null ? ln.k : st.k) + '_' + ln.id;
        hov.x.push(ln.wave); hov.y.push(ln.dy); hov.text.push(lineHover(ln, sid, matched.has(key) ? matched.get(key) : null));
        hov.cd.push(ln.owner == null ? null : ln.owner);
      }
      if (hov.x.length) {
        data.push({ type: 'scatter', mode: 'markers', xaxis: xa, yaxis: ya, x: hov.x, y: hov.y, hovertext: hov.text, hoverinfo: 'text',
          customdata: hov.cd, meta: 'hv', marker: { size: 30, color: 'rgba(0,0,0,0)' }, showlegend: false, uid: 'hv' + r });
        kinds.push({ kind: 'lines', row: r });
      }
      const marks = ownLines.map((ln) => ({ x: isNum(ln.true_wave) ? ln.true_wave : ln.wave, name: lineName(ln.name, ln.order),
        h: lineHover(ln, sid, null), c: LINE_RED }));
      const catNames = zTrue != null ? catalogLines(row) : [];
      for (const name of catNames) {
        if (own1.has(name)) continue;
        const lam = (rest[name] || NaN) * (1 + zTrue);
        if (!(lam >= wr[0] && lam <= wr[1])) continue;
        if (!coveredRanges(st).some(([w0, w1]) => lam >= w0 && lam <= w1)) continue;
        marks.push({ x: lam, name: lineName(name, 1), h: `${esc(lineName(name, 1))} at λ = ${lam.toFixed(4)} µm — detected (${esc(detCutText())})`, c: LINE_RED });
      }
      if (showUndet() && zTrue != null) {
        const got = new Set(ownLines.map((ln) => ln.name).concat(catNames));
        for (const name of Object.keys(rest)) {
          const lam = rest[name] * (1 + zTrue);
          if (got.has(name) || !(lam >= wr[0] && lam <= wr[1])) continue;
          if (!coveredRanges(st).some(([w0, w1]) => lam >= w0 && lam <= w1)) continue;
          marks.push({ x: lam, name: lineName(name, 1), h: `${esc(lineName(name, 1))} at λ = ${lam.toFixed(4)} µm — not detected`, c: undetColor() });
        }
      }
      if (marks.length) {
        const y0 = -BR_GAP, y1 = -BR_GAP - BR_LEN;
        const dx = repelShifts(marks.map((m) => m.x), fz(9));
        const byCol = new Map([[undetColor(), { x: [], y: [], h: [] }], [LINE_RED, { x: [], y: [], h: [] }]]);
        const order = marks.map((_, i) => i).sort((i, j) => (marks[i].c === LINE_RED) - (marks[j].c === LINE_RED));
        for (const i of order) {
          const m = marks[i];
          if (!byCol.has(m.c)) byCol.set(m.c, { x: [], y: [], h: [] });
          const T = byCol.get(m.c);
          T.x.push(m.x, m.x, null); T.y.push(y0, y1, null); T.h.push(m.h, m.h, '');
          ann.push({ xref: xa, yref: ya, x: m.x, y: y1 - 0.15, xshift: dx[i], text: m.c === LINE_RED ? `<b>${esc(m.name)}</b>` : esc(m.name), textangle: -90, xanchor: 'center', yanchor: 'top',
            showarrow: false, font: { size: fz(9), color: m.c } });
        }
        for (const [c, T] of byCol) {
          if (!T.x.length) continue;
          data.push({ type: 'scatter', mode: 'lines', xaxis: xa, yaxis: ya, x: T.x, y: T.y, hovertext: T.h, hoverinfo: 'text',
            connectgaps: false, showlegend: false, line: { color: c, width: 1 } });
          kinds.push({ kind: 'lines', row: r });
        }
      }
      if (S.markSid != null) {
        const ml = (st.lines || []).filter((ln) => marked(ln) && ln.owner === S.markSid);
        const dxm = repelShifts(ml.map((ln) => ln.wave), fz(9));
        const T = { x: [], y: [], h: [] };
        const pxU = GEO.rowH / (yTop - yBot);
        ml.forEach((ln, i) => {
          const textU = (lineName(ln.name, ln.order).length * 0.55 * fz(9) + 4) / pxU;
          const gap = Math.min(BR_GAP, Math.max(0.3, yTop - ln.dy - BR_LEN - 0.15 - textU));
          const y0 = Math.min(ln.dy + gap, yTop - 0.1), y1 = Math.min(y0 + BR_LEN, yTop - 0.05);
          const h = lineHover(ln, sid, null);
          if (y1 - y0 > 0.1) { T.x.push(ln.wave, ln.wave, null); T.y.push(y0, y1, null); T.h.push(h, h, ''); }
          ann.push({ xref: xa, yref: ya, x: ln.wave, y: Math.min(y1 + 0.15, yTop - 0.02), xshift: dxm[i], text: esc(lineName(ln.name, ln.order)),
            textangle: -90, xanchor: 'center', yanchor: 'bottom', showarrow: false, font: { size: fz(9), color: MARK_COLOR } });
        });
        if (T.x.length) {
          data.push({ type: 'scatter', mode: 'lines', xaxis: xa, yaxis: ya, x: T.x, y: T.y, hovertext: T.h, hoverinfo: 'text',
            connectgaps: false, showlegend: false, line: { color: MARK_COLOR, width: 1 } });
          kinds.push({ kind: 'lines', row: r });
        }
      }
      if (hasSolution() && S.showSol && zSol != null) {
        data.push(tickTrace(xa, ya, tickSegs(rest, zSol, 1, wr, yTop + 0.3, 1.3), PRED_COLOR, 'solid', 1.6, false, 'pr' + r));
        kinds.push({ kind: 'pred', row: r });
      }
    }

    layout.xaxis5 = {
      anchor: 'y5', matches: 'x', range: (S.forceRange || X_RANGE).slice(), autorange: false,
      showticklabels: true, ticks: 'outside', ticklen: 4, tickcolor: th.axis, tickfont: { size: fz(10), color: th.muted },
      minor: { ticks: 'outside', ticklen: 2, tickcolor: th.axis },
      showgrid: true, gridcolor: th.grid, zeroline: false, showline: true, mirror: true, linecolor: th.axis,
    };
    layout.yaxis5 = {
      domain: geo.dom1d, anchor: 'x5', autorange: true,
      title: { text: runIsReal(S.run) ? 'Count rate [DN s<sup>−1</sup> pix<sup>−1</sup>]' : 'Flux [10<sup>−19</sup> erg s<sup>−1</sup> cm<sup>−2</sup> pix<sup>−1</sup>]', font: { size: fz(10.5), color: th.muted }, standoff: 6 },
      ticks: 'outside', ticklen: 3, tickcolor: th.axis, tickfont: { size: fz(9.5), color: th.muted },
      showgrid: true, gridcolor: th.grid, zeroline: true, zerolinecolor: th.zero, zerolinewidth: 1,
      showline: true, mirror: true, linecolor: th.axis, uirevision: `1d|${S.runId}|${sid}|${half}|${S.maxSigma}`,
    };
    S.err1d = [];
    strips.forEach((st, r) => {
      if (!st.ok || !st._spec) return;
      const c = CFG_COLOR[st.cfg] || '#888888';
      const nm = shortCfg(st.cfg);
      const ex = extract1D(st, maskOn(st));
      if (ex.err) S.err1d.push({ wave: st.wave, err: ex.err });
      if (S.showErr && ex.err) {
        const band = bandPolygon(st.wave, ex.spec, ex.err);
        data.push({
          type: 'scatter', mode: 'lines', xaxis: 'x5', yaxis: 'y5', x: band.x, y: band.y, fill: 'toself', fillcolor: rgba(c, 0.2),
          line: { width: 0, color: rgba(c, 0) }, hoverinfo: 'skip', showlegend: false, legendgroup: st.cfg, name: nm + ' ±1σ', uid: 'err' + r,
        });
        kinds.push({ kind: 'err', row: r });
      }
      data.push({
        type: 'scatter', mode: 'lines', xaxis: 'x5', yaxis: 'y5', x: st.wave, y: ex.spec, name: nm, legendgroup: st.cfg,
        line: { color: c, width: 1.15, shape: 'hvh' }, hovertemplate: `λ=%{x:.4f} µm<br>%{y:.2f}<extra>${esc(nm)}</extra>`, meta: 'spec1d', uid: 'sp' + r,
      });
      kinds.push({ kind: 'spec', row: r });
    });
    if (zTrue != null && Number.isFinite(wmin)) {
      const seen = new Map();
      for (const st of strips) {
        if (!st.ok) continue;
        for (const ln of st.lines || []) {
          if (!marked(ln) || ln.owner !== sid || ln.order === 2) continue;
          const key = ln.name + '|' + ln.order;
          if (!seen.has(key)) seen.set(key, { x: (ln.order === 2 ? 2 : 1) * (rest[ln.name] || 0) * (1 + zTrue), text: lineName(ln.name, ln.order) });
        }
      }
      const cov1 = strips.filter((st) => st.ok).flatMap((st) => coveredRanges(st));
      for (const name of catalogLines(row)) {
        const lam = (rest[name] || NaN) * (1 + zTrue);
        if (!seen.has(name + '|1') && cov1.some(([w0, w1]) => lam >= w0 && lam <= w1)) seen.set(name + '|1', { x: lam, text: lineName(name, 1) });
      }
      for (const it of seen.values()) it.c = LINE_RED;
      if (showUndet()) {
        const got = new Set(Array.from(seen.keys()).map((k) => k.split('|')[0]));
        const cov = strips.filter((st) => st.ok).flatMap((st) => coveredRanges(st));
        for (const name of Object.keys(rest)) {
          const lam = rest[name] * (1 + zTrue);
          if (got.has(name) || !cov.some(([w0, w1]) => lam >= w0 && lam <= w1)) continue;
          seen.set(name + '|u', { x: lam, text: lineName(name, 1), c: UNDET_GREY });
        }
      }
      const items = Array.from(seen.values()).filter((it) => it.x >= wmin && it.x <= wmax).sort((a, b) => (a.c === LINE_RED) - (b.c === LINE_RED));
      const dx1 = repelShifts(items.map((it) => it.x), fz(9.5));
      items.forEach((it, i) => {
        const namePx = String(it.text).length * 0.55 * fz(9.5) + 6;
        const yStop = Math.max(0.05, 0.99 - namePx / GEO.h1d);
        shapes.push({ type: 'line', xref: 'x5', yref: 'y5 domain', x0: it.x, x1: it.x, y0: 0, y1: yStop, line: { color: rgba(it.c, 0.75), width: 1, dash: 'dash' }, layer: 'below' });
        ann.push({ xref: 'x5', yref: 'y5 domain', x: it.x, y: 0.99, text: it.c === LINE_RED ? `<b>${esc(it.text)}</b>` : esc(it.text), textangle: -90, xanchor: 'center', yanchor: 'top', xshift: dx1[i],
          showarrow: false, font: { size: fz(9.5), color: it.c }, captureevents: true,
          hovertext: 'click: zoom to this line', name: 'zoomline' });
      });
    }

    const notes = [];
    if (hasSolution() && S.showSol && sol) notes.push(isNum(sol.z) ? `pipeline overlay: rank ${sol.rank != null ? sol.rank : S.solIdx + 1} (z = ${sol.z.toFixed(5)})` : 'pipeline overlay: no-line hypothesis');
    $('#specNote').textContent = notes.join(' · ');

    const xr0 = S.forceRange || (plotReady(gd) && gd._fullLayout.xaxis ? gd._fullLayout.xaxis.range : null) || X_RANGE;
    const yr1d = contrastRange1D(xr0[0], xr0[1]);
    if (yr1d) Object.assign(layout.yaxis5, { range: yr1d, autorange: false });

    S.specKinds = kinds;
    const cfgPlot = Object.assign({}, PLOT_CONFIG, { displayModeBar: true, modeBarButtonsToRemove: PLOT_CONFIG.modeBarButtonsToRemove.concat('toImage') });
    Plotly.react(gd, data, layout, cfgPlot).then(() => {
      S.forceRange = null;
      bindSpecEvents(gd);
      const xr = gd._fullLayout && gd._fullLayout.xaxis ? gd._fullLayout.xaxis.range : null;
      if (xr && (Math.abs(xr[0] - X_RANGE[0]) > 1e-6 || Math.abs(xr[1] - X_RANGE[1]) > 1e-6)) autoscale1D(gd);
    });
  }

  function bindSpecEvents(gd) {
    if (gd._handlersBound || typeof gd.on !== 'function') return;
    gd._handlersBound = true;
    gd.on('plotly_hover', onSpecHover);
    gd.on('plotly_hover', (ev) => {
      const pt = ev && ev.points && ev.points[0];
      setPlotCursor(gd, isOtherSource(pt && pt.data && pt.data.meta === 'hv' ? pt.customdata : null));
    });
    gd.on('plotly_unhover', () => setPlotCursor(gd, false));
    gd.on('plotly_click', onSpecClick);
    gd.on('plotly_clickannotation', (ev) => {
      const a = ev && ev.annotation;
      if (!a || a.name !== 'zoomline' || !isNum(a.x)) return;
      Plotly.relayout(gd, { 'xaxis.range': [a.x - 0.03, a.x + 0.03] });
    });
    gd.on('plotly_relayout', (ev) => {
      if (!ev) return;
      const keys = Object.keys(ev);
      if (keys.some((k) => k.indexOf('yaxis5') === 0)) return;
      if (!keys.some((k) => /^xaxis\d*\.(range|autorange)/.test(k))) return;
      autoscale1D(gd);
      clearTimeout(S.rebinTimer);
      S.rebinTimer = setTimeout(() => { binsChanged(); renderSpectra(); }, 120);
    });
  }
  function contrastRange1D(xa, xb) {
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), v = [];
    for (const s of S.err1d || []) {
      for (let i = 0; i < s.wave.length; i++) {
        const e = s.err[i];
        if (e != null && Number.isFinite(e) && e > 0 && s.wave[i] >= x0 && s.wave[i] <= x1) v.push(e);
      }
    }
    if (!v.length) return null;
    v.sort((a, b) => a - b);
    const sig = v[v.length >> 1];
    return [-Math.min(3, S.maxSigma) * sig, S.maxSigma * sig];
  }
  function autoscale1D(gd) {
    if (!plotReady(gd) || !S.payload) return;
    const xr = gd._fullLayout.xaxis && gd._fullLayout.xaxis.range;
    const yr = xr ? contrastRange1D(xr[0], xr[1]) : null;
    if (yr) Plotly.relayout(gd, { 'yaxis5.range': yr });
  }
  function onSpecHover(ev) {
    const pt = ev && ev.points && ev.points[0];
    const p = S.payload;
    if (!pt || !p) return;
    const kind = S.specKinds[pt.curveNumber];
    if (!kind) return;
    const el = $('#hoverInfo');
    if (kind.kind === 'heat') {
      const st = p.strips[kind.row];
      if (!st || !st.ok) return;
      let ri, ci;
      if (Array.isArray(pt.pointNumber)) { ri = pt.pointNumber[0]; ci = pt.pointNumber[1]; if (st._binIdx) ci = st._binIdx[ci]; }
      else { ci = nearestIndex(st.wave, pt.x); ri = st.dy.indexOf(Math.round(pt.y)); }
      if (ci == null || ri == null || ri < 0 || ci < 0 || ci >= st.n_cols) return;
      const det = st.det ? st.det[ci] : null;
      const xp = st.xpix ? st.xpix[ci] : null;
      const yt = st.ytrace ? st.ytrace[ci] : null;
      const dy = st.dy[ri];
      const v = st._z[ri] ? st._z[ri][ci] : null;
      const sig = st.sigma_pix_median;
      el.innerHTML = `<b>${esc(cfgLabel(st.cfg))}</b> · ${det ? 'NRS' + det : 'chip gap'} · x = ${xp != null && xp >= 0 ? xp : '—'}` +
        ` · y = ${isNum(yt) ? (yt + dy).toFixed(1) : '—'} · λ = ${fx(st.wave[ci], 5)} µm · Δy = ${dy} px` +
        ` · value = ${v == null ? 'NaN (bad pixel / no data)' : `${v.toFixed(3)}${isNum(sig) && sig > 0 ? ` (${(v / sig).toFixed(1)}σ)` : ''}`}`;
    } else if (kind.kind === 'lines' || kind.kind === 'expected') {
      const st = p.strips[kind.row];
      const t = pt.hovertext || (pt.data && pt.data.hovertext && pt.data.hovertext[pt.pointNumber]) || '';
      el.innerHTML = `<b>${esc(cfgLabel(st && st.cfg))}</b> · ${t || `λ = ${fx(pt.x, 5)} µm`}`.replace(/<br>/g, ' · ');
    }
  }
  function isOtherSource(o) { return o != null && o >= 0 && o !== S.srcId && S.rowById.has(Number(o)); }
  function setPlotCursor(gd, on) {
    if (!gd || typeof gd.querySelectorAll !== 'function') return;
    for (const el of gd.querySelectorAll('.nsewdrag')) el.style.cursor = on ? 'pointer' : '';
  }
  function onSpecClick(ev) {
    const pt = ev && ev.points && ev.points[0];
    if (!pt || !pt.data || pt.data.meta !== 'hv') return;
    const o = pt.customdata;
    if (o == null || o === S.srcId) return;
    if (o < 0) { toast('fake line: no source', 'info'); return; }
    setMark(o === S.markSid ? null : Number(o));
  }
  function resetSpecZoom() {
    const gd = $('#specFig');
    if (!plotReady(gd)) return;
    Plotly.relayout(gd, { 'xaxis.range': X_RANGE.slice() });
  }

  function simKey() { return JSON.stringify((S.run && S.run.sim) || null); }
  function getOverlay(cfg, d) {
    const key = `${S.runId}|${simKey()}|${cfg}|${d}`;
    let e = overlayCache.get(key);
    if (!e) {
      e = { data: null, promise: null };
      e.promise = api(`/api/runs/${enc(S.runId)}/detector/${enc(cfg)}/${d}/overlay`).then((j) => {
        const L0 = j.lines || { id: [], x: [], y: [], I: [], owner: [] };
        const on = L0.x.map((x, i) => x >= -0.5 && x <= 2047.5 && L0.y[i] >= -0.5 && L0.y[i] <= 2047.5);
        for (const k of Object.keys(L0)) if (Array.isArray(L0[k])) L0[k] = L0[k].filter((_, i) => on[i]);
        j.lines = L0;
        prepOverlay(j, cfg);
        const off = d === 2 ? X2 : 0;
        j._tx = j.traces.x.map((v) => (v == null ? null : v + off));
        j._lx = j.lines.x.map((v) => (v == null ? null : v + off));
        e.data = j;
        return j;
      }, (err) => {
        overlayCache.delete(key);
        throw err;
      });
      overlayCache.set(key, e);
      while (overlayCache.size > 8) overlayCache.delete(overlayCache.keys().next().value);
    }
    return e;
  }
  function prepOverlay(j, cfg) {
    if (!j.traces) j.traces = { x: [], y: [], sid: [] };
    const sid = j.traces.sid || [];
    const idx = new Map();
    for (let i = 0; i < sid.length; i++) {
      const e = idx.get(sid[i]);
      if (e) e[1] = i + 1;
      else idx.set(sid[i], [i, i + 1]);
    }
    j._idx = idx;
    const L = j.lines || { id: [], x: [], y: [], I: [], owner: [] };
    j.lines = L;
    const k = CONFIGS.indexOf(cfg) + 1;
    j._cd = L.id.map((id, i) => {
      const o = L.owner ? L.owner[i] : null;
      const ot = o == null ? 'unknown' : (o < 0 ? 'fake / cosmic ray' : 'source ' + o);
      return [`${k}_${id}`, o == null ? null : o, isNum(L.I[i]) ? L.I[i] : null, ot];
    });
  }
  const GAP_PX = 156;
  const X2 = 2048 + GAP_PX;
  const DET_X = [-0.5, X2 + 2047.5];
  function detPng(cfg, d, bin) { return `/api/runs/${enc(S.runId)}/detector/${enc(cfg)}/${d}.png?cmap=${enc(S.cmap)}&bin=${bin || 1}&view=${enc(detViewNow())}`; }
  function detBinFor(gd) {
    const xa = gd && gd._fullLayout && gd._fullLayout.xaxis;
    if (!xa || !xa._length) return 4;
    const r = xa.range, ratio = Math.abs(r[1] - r[0]) / xa._length;
    return ratio <= 1 ? 1 : ratio <= 2 ? 2 : ratio <= 4 ? 4 : 8;
  }
  function detLayout(cfg) {
    const th = theme(), AX = '#3a4049', TXT = '#9aa3ae', HI = '#e6e8eb';
    const ax = { showgrid: false, zeroline: false, showline: true, mirror: true, linecolor: AX, ticks: 'outside', ticklen: 3, tickcolor: AX, tickfont: { size: fz(9.5), color: TXT } };
    return {
      title: { text: `<b>${esc(cfgLabel(cfg))}</b>`, font: { size: fz(12), color: HI }, x: 0.006, xanchor: 'left', y: 0.985, yanchor: 'top' },
      paper_bgcolor: th.detBg, plot_bgcolor: th.detBg,
      font: { family: FONT, size: fz(10), color: TXT },
      margin: { l: 62, r: 74, t: 30, b: 48 },
      xaxis: Object.assign({ range: DET_X.slice(), title: { text: `x [pix]   (NRS2 shifted by ${X2})`, font: { size: fz(10.5), color: TXT }, standoff: 6 }, constrain: 'domain' }, ax),
      yaxis: Object.assign({ range: DET_RANGE.slice(), title: { text: 'y [pix]', font: { size: fz(10.5), color: TXT }, standoff: 6 }, scaleanchor: 'x', scaleratio: 1, constrain: 'domain' }, ax),
      images: S.detShown && S.detShown.key === detImgKey(cfg) ? S.detShown.images : [],
      annotations: [1, 2].map((d) => ({ xref: 'x', yref: 'paper', x: (d === 2 ? X2 : 0) + 1024, y: 1, yanchor: 'bottom', showarrow: false,
        text: `NRS${d}`, font: { size: fz(10.5), color: HI }, bgcolor: 'rgba(255,255,255,0.06)', borderpad: 3 })),
      hovermode: 'closest', dragmode: 'pan', showlegend: false, hoverdistance: 2,
      hoverlabel: { bgcolor: '#1b1e24', bordercolor: '#343a42', font: { family: FONT, size: fz(11), color: HI } },
      modebar: { bgcolor: 'rgba(0,0,0,0)', color: '#6e7681', activecolor: HI },
      uirevision: `det|${S.runId}`,
    };
  }
  function renderCfgButtons() {
    const real = runIsReal(S.run);
    $$('#detRedSeg button').forEach((b) => {
      b.disabled = S.detMode === 'lines' || (real && b.dataset.v === 'reduced' && !(S.run.real && S.run.real.stack));
      b.classList.toggle('active', b.dataset.v === detViewNow());
    });
    const act = activeConfigs();
    if (!act.includes(S.cfg)) S.cfg = act[0];
    $$('#cfgButtons button').forEach((b) => { b.hidden = !act.includes(b.dataset.cfg); b.classList.toggle('active', b.dataset.cfg === S.cfg); });
  }
  function renderDetector() {
    renderCfgButtons();
    updateLinks();
    if (S.tab !== 'detector') { S.detDirty = true; return; }
    S.detDirty = false;
    if (typeof Plotly === 'undefined') return;
    const gd = $('#detFig');
    if (!S.run || !S.run.sim) {
      purge(gd);
      $('#detStatus').textContent = S.run ? 'No simulation output for this run yet.' : '';
      return;
    }
    const cfg = S.cfg, runId = S.runId;
    const es = [getOverlay(cfg, 1), getOverlay(cfg, 2)];
    const data = [];
    const sid = S.srcId;
    if (S.detMode === 'lines') {
      const T = { x: [], y: [], cd: [], c: [], own: [] };
      for (const e of es) {
        const ov = e.data;
        if (!ov) continue;
        const L = ov.lines;
        for (let i = 0; i < L.x.length; i++) {
          const ie = L.Ie ? L.Ie[i] : null;
          if (!(isNum(ie) && ie > 0 && L.I[i] / ie > markSnr())) continue;
          const own = sid != null && L.owner[i] === sid;
          T.x.push(ov._lx[i]); T.y.push(L.y[i]); T.cd.push(ov._cd[i]);
          T.c.push(lineColorVal(L.I[i], ie)); T.own.push(own);
        }
      }
      if (T.x.length) {
        data.push({ type: 'scatter', mode: 'markers', x: T.x, y: T.y, customdata: T.cd, meta: 'lines', name: 'lines',
          marker: Object.assign({ symbol: 'line-ns-open', color: T.c, colorscale: FLUX_SCALE, cmin: FLUX_LOG_RANGE[0], cmax: FLUX_LOG_RANGE[1],
            showscale: true, colorbar: fluxColorbar(theme(), 0.5, 1.0) }, detLineStyle(gd, T.own)),
          _own: T.own,
          hovertemplate: 'line %{customdata[0]} · I = %{customdata[2]:.2f}<br>%{customdata[3]}<extra></extra>' });
      }
    }
    for (const e of es) {
      const ov = e.data;
      if (!ov || S.detMode === 'lines') continue;
      if (S.detTraces) {
        data.push({
          type: 'scattergl', mode: 'lines', x: ov._tx, y: ov.traces.y, customdata: ov.traces.sid, connectgaps: false,
          line: { color: 'rgba(110,165,255,0.35)', width: 1 }, hovertemplate: 'source %{customdata}<extra></extra>', meta: 'traces', name: 'traces',
        });
      }
      if (S.detLines && ov.lines.x.length) {
        const colors = S.truth ? ov._cd.map((c) => {
          const o = c[1];
          if (o == null) return OWNER.unknown;
          if (o < 0) return OWNER.fake;
          return o === sid ? OWNER.self : OWNER.other;
        }) : OWNER.neutral;
        data.push({
          type: 'scattergl', mode: 'markers', x: ov._lx, y: ov.lines.y, customdata: ov._cd,
          marker: { symbol: 'x', size: 5, color: colors, line: { width: 1 } },
          hovertemplate: S.truth ? 'line %{customdata[0]} · I = %{customdata[2]:.2f}<br>true: %{customdata[3]}<extra></extra>'
            : 'line %{customdata[0]} · I = %{customdata[2]:.2f}<extra></extra>',
          meta: 'lines', name: 'lines',
        });
      }
    }
    for (const e of es) {
      const ov = e.data;
      const rr = ov && sid != null && S.detShowSel ? ov._idx.get(sid) : null;
      if (!rr) continue;
      data.push({
        type: 'scattergl', mode: 'lines', x: ov._tx.slice(rr[0], rr[1]), y: ov.traces.y.slice(rr[0], rr[1]),
        customdata: ov.traces.sid.slice(rr[0], rr[1]), connectgaps: false, line: { color: '#ff2d2d', width: 1.5 },
        hovertemplate: 'source %{customdata} (selected)<extra></extra>', meta: 'sel', name: 'selected',
      });
    }
    if (S.markSid != null) {
      const M = { x: [], y: [], cd: [] };
      for (const e of es) {
        const ov = e.data;
        if (!ov) continue;
        const rr = ov._idx.get(S.markSid);
        if (rr) data.push({
          type: 'scattergl', mode: 'lines', x: ov._tx.slice(rr[0], rr[1]), y: ov.traces.y.slice(rr[0], rr[1]),
          customdata: ov.traces.sid.slice(rr[0], rr[1]), connectgaps: false, line: { color: MARK_COLOR, width: 1.5 },
          hovertemplate: 'source %{customdata} (marked)<extra></extra>', meta: 'mark', name: 'marked',
        });
        const L = ov.lines;
        for (let i = 0; i < L.x.length; i++) {
          const ie = L.Ie ? L.Ie[i] : null;
          if (L.owner[i] !== S.markSid || !(isNum(ie) && ie > 0 && L.I[i] / ie > markSnr())) continue;
          M.x.push(ov._lx[i]); M.y.push(L.y[i]); M.cd.push(ov._cd[i]);
        }
      }
      if (M.x.length) {
        const own = M.x.map(() => true);
        data.push({ type: 'scatter', mode: 'markers', x: M.x, y: M.y, customdata: M.cd, meta: 'marklines', name: 'marked lines', _own: own,
          marker: Object.assign({ symbol: 'line-ns-open', color: MARK_COLOR }, detLineStyle(gd, own)),
          hovertemplate: 'line %{customdata[0]} · I = %{customdata[2]:.2f}<br>%{customdata[3]}<extra></extra>' });
      }
    }
    const layout = detLayout(cfg);
    if (S.detMode === 'lines') {
      layout.images = [];
      layout.plot_bgcolor = NO_COVER_GREY;
      layout.shapes = [1, 2].map((d) => ({ type: 'rect', xref: 'x', yref: 'y', x0: (d === 2 ? X2 : 0) - 0.5, x1: (d === 2 ? X2 : 0) + 2047.5,
        y0: -0.5, y1: 2047.5, fillcolor: LINES_BG, line: { width: 0 }, layer: 'below' }));
      const el = $('#detLoading'); if (el) el.hidden = true;
    } else {
      const el = $('#detLoading'); if (el) el.hidden = !!layout.images.length;
    }
    Plotly.react(gd, data, layout, Object.assign({}, PLOT_CONFIG, {
      scrollZoom: true, displayModeBar: true, toImageButtonOptions: { filename: `dss_${cfg}_NRS12`, scale: 1 },
    })).then(() => { bindDetEvents(gd); upgradeDetBin(gd); });
    if (es.some((e) => !e.data)) {
      $('#detStatus').textContent = '';
      Promise.all(es.map((e) => e.promise)).then(() => {
        if (S.runId === runId && S.cfg === cfg && S.tab === 'detector') { $('#detStatus').textContent = ''; renderDetector(); }
      }, (err) => {
        if (S.runId === runId && S.cfg === cfg) {
          $('#detStatus').textContent = `overlay: ${err.message}`;
          toast(`Detector overlay: ${err.message}`);
        }
      });
    } else {
      $('#detStatus').textContent = '';
    }
  }
  const detBlobs = new Map();
  function detBlob(url) {
    let e = detBlobs.get(url);
    if (e) { detBlobs.delete(url); detBlobs.set(url, e); return e.promise; }
    e = { url: null, promise: null };
    e.promise = fetch(url, { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error(`detector image: HTTP ${r.status}`); return r.blob(); })
      .then((b) => (e.url = URL.createObjectURL(b)))
      .catch((err) => { detBlobs.delete(url); throw err; });
    detBlobs.set(url, e);
    while (detBlobs.size > 32) {
      const [k, v] = detBlobs.entries().next().value;
      detBlobs.delete(k);
      if (v.url) URL.revokeObjectURL(v.url);
    }
    return e.promise;
  }
  function detImgKey(cfg) { return `${S.runId}|${cfg}|${detViewNow()}|${S.cmap}`; }
  function detFullImages(cfg, b) {
    return [1, 2].map((d) => ({ source: detPng(cfg, d, b), xref: 'x', yref: 'y', x: (d === 2 ? X2 : 0) - 0.5, y: 2047.5,
      sizex: 2048, sizey: 2048, xanchor: 'left', yanchor: 'top', sizing: 'stretch', layer: 'below' }));
  }
  function detRatio(gd) {
    const xa = gd && gd._fullLayout && gd._fullLayout.xaxis;
    return xa && xa._length ? Math.abs(xa.range[1] - xa.range[0]) / xa._length : 4;
  }
  function detCrop(gd, cfg, b) {
    const xr = gd._fullLayout.xaxis.range, yr = gd._fullLayout.yaxis.range;
    const vx0 = Math.min(xr[0], xr[1]), vx1 = Math.max(xr[0], xr[1]), vy0 = Math.min(yr[0], yr[1]), vy1 = Math.max(yr[0], yr[1]);
    const mx = 0.25 * (vx1 - vx0), my = 0.25 * (vy1 - vy0);
    const images = [];
    for (const d of [1, 2]) {
      const off = d === 2 ? X2 : 0;
      const x0 = Math.max(0, Math.floor((vx0 - mx - off) / b) * b), x1 = Math.min(2047, Math.ceil((vx1 + mx - off + 1) / b) * b - 1);
      const y0 = Math.max(0, Math.floor((vy0 - my) / b) * b), y1 = Math.min(2047, Math.ceil((vy1 + my + 1) / b) * b - 1);
      if (x1 < x0 || y1 < y0) continue;
      images.push({ source: detPng(cfg, d, b) + `&crop=${x0},${y0},${x1},${y1}`, xref: 'x', yref: 'y', x: off + x0 - 0.5, y: y1 + 0.5,
        sizex: x1 - x0 + 1, sizey: y1 - y0 + 1, xanchor: 'left', yanchor: 'top', sizing: 'stretch', layer: 'below' });
    }
    return { win: [vx0 - mx, vx1 + mx, vy0 - my, vy1 + my], images };
  }
  function upgradeDetBin(gd) {
    if (S.detMode === 'lines' || !plotReady(gd)) return;
    const key = detImgKey(S.cfg), shown = S.detShown && S.detShown.key === key ? S.detShown : null;
    const b = detBinFor(gd);
    let specs, win = null;
    if (b <= 2) {
      const xr = gd._fullLayout.xaxis.range, yr = gd._fullLayout.yaxis.range, w = shown && shown.win;
      if (w && shown.bin === b && Math.min(...xr) >= w[0] && Math.max(...xr) <= w[1] && Math.min(...yr) >= w[2] && Math.max(...yr) <= w[3]) return;
      const crop = detCrop(gd, S.cfg, b);
      specs = crop.images;
      win = crop.win;
    } else {
      if (shown && shown.bin === b && !shown.win) return;
      specs = detFullImages(S.cfg, b);
    }
    const want = key + '|' + specs.map((im) => im.source).join('|');
    if (S.detImgWant === want) return;
    S.detImgWant = want;
    Promise.all(specs.map((im) => detBlob(im.source))).then((urls) => {
      if (S.detImgWant !== want || S.detMode === 'lines' || detImgKey(S.cfg) !== key || !plotReady(gd)) return;
      S.detImgWant = null;
      const images = specs.map((im, i) => Object.assign({}, im, { source: urls[i] }));
      S.detShown = { key, images, win, bin: b };
      Plotly.relayout(gd, { images });
      const el = $('#detLoading'); if (el) el.hidden = true;
      if (!win) for (const c of activeConfigs()) if (c !== S.cfg) for (const im of detFullImages(c, b)) detBlob(im.source).catch(() => {});
    }, (err) => {
      if (S.detImgWant !== want) return;
      S.detImgWant = null;
      const el = $('#detLoading'); if (el) el.hidden = true;
      $('#detStatus').textContent = err.message;
      setTimeout(() => { if (S.tab === 'detector') upgradeDetBin(gd); }, 1500);
    });
  }
  function detLineStyle(gd, own) {
    const xa = gd && gd._fullLayout && gd._fullLayout.xaxis;
    const ratio = xa && xa._length ? Math.abs(xa.range[1] - xa.range[0]) / xa._length : 4;
    const base = Math.max(4, Math.min(24, 10 / Math.sqrt(ratio)));
    const width = Math.max(1, Math.min(4, 2 / Math.sqrt(ratio)));
    return { size: own.map((o) => +(o ? 1.5 * base : base).toFixed(1)), line: { width: +width.toFixed(2) } };
  }
  function detLocal(x) { return x >= X2 - GAP_PX / 2 ? { d: 2, x: x - X2 } : { d: 1, x }; }
  function bindDetEvents(gd) {
    if (gd._handlersBound || typeof gd.on !== 'function') return;
    gd._handlersBound = true;
    gd.on('plotly_click', (ev) => {
      const pt = ev && ev.points && ev.points[0];
      if (!pt) return;
      const meta = pt.data && pt.data.meta;
      let sid = null;
      const isLine = meta === 'lines' || meta === 'marklines';
      if (meta === 'traces' || meta === 'sel' || meta === 'mark') sid = pt.customdata;
      else if (isLine) sid = Array.isArray(pt.customdata) ? pt.customdata[1] : null;
      if (sid == null || sid < 0) return;
      sid = Number(sid);
      if (!S.rowById.has(sid)) { toast(`source ${sid} is not in the source table`, 'info'); return; }
      if (isLine && S.srcId != null && sid !== S.srcId) setMark(sid === S.markSid ? null : sid);
      else selectSource(sid);
    });
    gd.on('plotly_relayout', () => {
      clearTimeout(S.detBinTimer);
      S.detBinTimer = setTimeout(() => {
        (gd.data || []).forEach((t, li) => {
          if (!t._own) return;
          const st = detLineStyle(gd, t._own);
          Plotly.restyle(gd, { 'marker.size': [st.size], 'marker.line.width': [st.line.width] }, [li]);
        });
        upgradeDetBin(gd);
      }, 150);
    });
    gd.on('plotly_unhover', () => setPlotCursor(gd, false));
    gd.on('plotly_hover', (ev) => {
      const pt = ev && ev.points && ev.points[0];
      if (!pt) return;
      const meta = pt.data && pt.data.meta;
      const isLine = (meta === 'lines' || meta === 'marklines') && Array.isArray(pt.customdata);
      setPlotCursor(gd, isLine && isOtherSource(pt.customdata[1]));
      const loc = detLocal(pt.x);
      let t = `NRS${loc.d} · x = ${fx(loc.x, 1)} · y = ${fx(pt.y, 1)}`;
      if (meta === 'traces' || meta === 'sel') t += ` · trace of source ${esc(pt.customdata)} (click to select)`;
      else if (meta === 'lines' && Array.isArray(pt.customdata)) {
        const cd = pt.customdata;
        t += ` · line ${esc(cd[0])} · I = ${fx(cd[2], 2)}` + (S.truth ? ` · true: ${esc(cd[3])}` : '');
      }
      $('#detInfo').innerHTML = t;
    });
  }
  function setCfg(cfg) {
    if (!CONFIGS.includes(cfg)) return;
    S.cfg = cfg;
    writeHash();
    renderDetector();
  }
  function zoomDetToSource() {
    if (S.srcId == null) return;
    const gd = $('#detFig');
    if (!plotReady(gd)) return;
    let x0 = Infinity, x1 = -Infinity, ysum = 0, n = 0;
    for (const d of [1, 2]) {
      const e = overlayCache.get(`${S.runId}|${simKey()}|${S.cfg}|${d}`);
      const ov = e && e.data;
      const rr = ov ? ov._idx.get(S.srcId) : null;
      if (!rr) continue;
      for (let i = rr[0]; i < rr[1]; i++) {
        const x = ov._tx[i], y = ov.traces.y[i];
        if (x == null || y == null) continue;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        ysum += y; n++;
      }
    }
    if (!n) { toast(`source ${S.srcId} has no trace on the ${cfgLabel(S.cfg)} detectors`, 'info'); return; }
    const cy = ysum / n, hw = Math.max(250, (x1 - x0) / 2 + 40);
    const cx = (x0 + x1) / 2;
    Plotly.relayout(gd, { 'xaxis.range': [cx - hw, cx + hw], 'yaxis.range': [cy - hw / 2, cy + hw / 2] });
  }
  function resetDetZoom() {
    const gd = $('#detFig');
    if (plotReady(gd)) Plotly.relayout(gd, { 'xaxis.range': DET_X.slice(), 'yaxis.range': DET_RANGE.slice() });
  }

  const TABS = ['spectra', 'detector', 'observation'];
  const OBS_REF_H = 2, OBS_REF_5SIG = 6.0;
  function renderObservation() {
    const p = (S.run && S.run.params) || {};
    const box = $('#obsExp');
    if (!box) return;
    box.innerHTML = CONFIGS.map((cfg) => {
      const t0 = (p.exposure_s || {})[cfg], t = t0 == null ? OBS_REF_H * 3600 : Number(t0);
      return `<label for="obsExp_${cfg}">${esc(cfgLabel(cfg))}</label>` +
        `<input id="obsExp_${cfg}" type="number" min="0" step="any" value="${+(t / 3600).toFixed(4)}"><span class="unit">h</span>` +
        `<span class="obssens" id="obsSens_${cfg}"></span>`;
    }).join('');
    const v = (id, x, d) => { $(id).value = isNum(Number(x)) && x !== null && x !== undefined && x !== '' ? String(x) : String(d); };
    v('#obsRa', p.ra, 53.06); v('#obsDec', p.dec, -27.86); v('#obsPa', p.pa, 31);
    v('#obsFake', p.n_fake, 100); v('#obsBad', p.n_bad_pixels, 20000); v('#obsSnr', p.detect_snr, 7);
    updateObsSens();
    const real = runIsReal(S.run);
    $$('#obsForm input').forEach((el) => { el.disabled = real; });
    $('#obsApply').disabled = real || !S.run || !!S.obsPending;
    $('#obsReset').disabled = real;
    $('#obsReal').hidden = !real;
    $('#obsSimNote').hidden = real;
  }
  function updateObsSens() {
    for (const cfg of CONFIGS) {
      const el = $('#obsSens_' + cfg), t = Number(($('#obsExp_' + cfg) || {}).value);
      if (el) el.innerHTML = t > 0 ? `5&sigma; line flux ${(OBS_REF_5SIG * Math.sqrt(OBS_REF_H / t)).toFixed(2)} &times; 10<sup>&minus;19</sup> erg s<sup>&minus;1</sup> cm<sup>&minus;2</sup>`
        : t === 0 ? 'not observed' : '';
    }
  }
  function obsStatus(msg, isErr) { const el = $('#obsStatus'); el.textContent = msg || ''; el.classList.toggle('errtext', !!isErr); }
  async function applyObservation(e) {
    if (e) e.preventDefault();
    if (!S.runId || S.obsPending) return;
    const num = (id) => Number($(id).value);
    const body = { exposure_s: {}, ra: num('#obsRa'), dec: num('#obsDec'), pa: num('#obsPa'),
      n_fake: Math.round(num('#obsFake')), n_bad_pixels: Math.round(num('#obsBad')), detect_snr: num('#obsSnr') };
    for (const cfg of CONFIGS) body.exposure_s[cfg] = num('#obsExp_' + cfg) * 3600;
    const exps = Object.values(body.exposure_s);
    const bad = exps.some((t) => !(t >= 0)) ? 'exposure times must be 0 or more (0 = not observed)'
      : !exps.some((t) => t > 0) ? 'at least one grating needs an exposure time above 0'
      : ![body.ra, body.dec, body.pa].every(Number.isFinite) ? 'RA, Dec and position angle must be numbers'
        : !(body.detect_snr > 0) ? 'the detection threshold must be positive'
          : !(body.n_fake >= 0 && body.n_bad_pixels >= 0) ? 'fake lines and bad pixels must be 0 or more' : null;
    if (bad) { obsStatus(bad, true); return; }
    $('#obsApply').disabled = true;
    obsStatus('Applying…');
    try {
      const j = await api(`/api/runs/${enc(S.runId)}/observe`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!j.resimulate) {
        await refreshRuns();
        S.run = S.runs.find((r) => r.id === S.runId) || j.run;
        S.loadedKey = null;
        await loadSources();
        renderSpectra();
        renderDetector();
        obsStatus(`Detection threshold set to S/N > ${markSnr()}.`);
        $('#obsApply').disabled = false;
        return;
      }
      S.obsPending = j.run.id;
      obsStatus('Simulating…');
      setTimeout(pollObservation, 1500);
    } catch (err) {
      obsStatus(err.message, true);
      $('#obsApply').disabled = false;
    }
  }
  async function pollObservation() {
    const id = S.obsPending;
    if (!id) return;
    try {
      const j = await api(`/api/runs/${enc(id)}/status`);
      const run = j.run || {};
      if (run.status === 'done') {
        S.obsPending = null;
        await refreshRuns();
        await selectRun(id, { src: S.srcId });
        obsStatus('Done: the field was simulated with the new parameters.');
        renderObservation();
        return;
      }
      if (run.status === 'failed' || run.status === 'cancelled') {
        S.obsPending = null;
        obsStatus(`Simulation ${run.status}: ${run.error ? String(run.error).split('\n').slice(-2).join(' ') : run.stage || ''}`, true);
        $('#obsApply').disabled = false;
        return;
      }
      obsStatus(`Simulating… ${run.stage || run.status || ''}`);
    } catch (err) {
      obsStatus(err.message, true);
    }
    setTimeout(pollObservation, 2000);
  }

  function showTab(tab) {
    if (tab === 'detector' && S.tab !== 'detector') S.detShowSel = false;
    S.tab = TABS.includes(tab) ? tab : 'spectra';
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
    $('#paneSpectra').hidden = S.tab !== 'spectra';
    $('#paneDetector').hidden = S.tab !== 'detector';
    $('#paneObservation').hidden = S.tab !== 'observation';
    writeHash();
    if (S.tab === 'spectra') ensureSpectra();
    else if (S.tab === 'detector') {
      renderDetector();
      resize($('#detFig'));
    } else renderObservation();
  }
  function setTruth(on) {
    S.truth = !!on;
    savePrefs();
    document.body.classList.toggle('truth-off', !S.truth);
    for (const id of ['truthToggle', 'truthToggle2']) { const el = $('#' + id); if (el) el.checked = S.truth; }
    renderFilterOptions();
    renderColorByOptions();
    renderStats();
    applyFilterSort(true);
    renderTabSrcLabel();
    if (S.payload) {
      renderSourceHeader();
      renderTopTable();
    }
    renderSpectra();
    renderDetector();
  }

  function bindUI() {
    $('#runSelect').addEventListener('change', (e) => { if (e.target.value) selectRun(e.target.value); });
    $('#btnNew').addEventListener('click', openNewRun);
    $('#btnImport').addEventListener('click', openImport);
    $('#btnCancel').addEventListener('click', cancelRun);
    $('#btnDelete').addEventListener('click', deleteRun);
    $('#btnLog').addEventListener('click', () => setLogOpen(!S.logOpen));
    $('#btnLogClose').addEventListener('click', () => setLogOpen(false));
    $('#btnLogRefresh').addEventListener('click', fetchLogOnce);
    for (const id of ['truthToggle', 'truthToggle2']) { const el = $('#' + id); if (el) el.addEventListener('change', (e) => setTruth(e.target.checked)); }

    $$('.modal').forEach((m) => {
      m.addEventListener('mousedown', (e) => { if (e.target === m) m.hidden = true; });
      m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { m.hidden = true; }));
    });
    $('#formNew').addEventListener('submit', submitNewRun);
    $('#nUseDefault').addEventListener('change', syncCatalogInputs);
    $('#nCatalog').addEventListener('change', () => { if ($('#nCatalog').files.length) $('#nUseDefault').checked = false; syncCatalogInputs(); });
    $('#formImport').addEventListener('submit', submitImport);
    $('#iIdent').addEventListener('change', fillSolutions);

    for (const id of ['#srcTbody', '#srcPin']) $(id).addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-sid]');
      if (tr) selectSource(Number(tr.dataset.sid), { scroll: false, fromLeft: true, toggle: true });
    });
    $('#srcThead').addEventListener('click', (e) => {
      const th = e.target.closest('th[data-sort]');
      if (!th) return;
      const k = th.dataset.sort;
      if (S.sortKey === k) S.sortDir = -S.sortDir;
      else { S.sortKey = k; S.sortDir = DESC_FIRST.has(k) ? -1 : 1; }
      savePrefs();
      applyFilterSort(true);
    });
    if ($('#minContam')) $('#minContam').addEventListener('input', (e) => {
      const v = e.target.value.trim();
      S.minContam = v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
      applyFilterSort(false);
    });
    $('#search').addEventListener('input', (e) => { S.search = e.target.value; applyFilterSort(false); });
    $('#search').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const q = e.target.value.trim();
      const exact = Number(q);
      if (q && S.rowById.has(exact)) selectSource(exact, { fromLeft: true });
      else if (S.visible.length) selectSource(S.visible[0], { fromLeft: true });
    });
    $('#filterSelect').addEventListener('change', (e) => setFilter(e.target.value));
    $('#statsBar').addEventListener('click', (e) => {
      const it = e.target.closest('[data-filter]');
      if (it) setFilter(it.dataset.filter);
    });
    $('#colorBy').addEventListener('change', (e) => { S.colorBy = e.target.value; savePrefs(); renderMap(); });

    $$('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('#obsForm').addEventListener('submit', (e) => e.preventDefault());
    $('#obsForm').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') e.preventDefault(); });
    $('#obsApply').addEventListener('click', applyObservation);
    $('#obsForm').addEventListener('input', updateObsSens);
    $('#obsReset').addEventListener('click', () => { obsStatus(''); renderObservation(); });
    $('#dataSel').addEventListener('change', (e) => { setDataset(e.target.value); });

    const tog = (id, key, fn) => {
      const el = $('#' + id);
      if (!el) return;
      el.checked = !!S[key];
      el.addEventListener('change', () => { S[key] = el.checked; savePrefs(); fn(); });
    };
    tog('tglTrace', 'showTrace', renderSpectra);
    tog('tglLines', 'showLines', renderSpectra);
    tog('tglMask', 'maskOthers', () => {
      if (S.maskOthers && S.payload && !(S.payload.strips || []).some((st) => st.ok && st._others)) {
        toast('This server does not send the other-sources model yet — restart the server after the backend update.', 'info');
      }
      renderSpectra();
    });
    tog('tglLabels', 'showLabels', renderSpectra);
    tog('tglSol', 'showSol', renderSpectra);
    tog('tglTicks', 'showTicks', renderSpectra);
    tog('tglErr', 'showErr', renderSpectra);
    tog('tglDetTraces', 'detTraces', renderDetector);
    tog('tglDetLines', 'detLines', renderDetector);
    if ($('#stretchSel')) {
      $('#stretchSel').value = S.stretch;
      $('#stretchSel').addEventListener('change', (e) => { S.stretch = e.target.value; savePrefs(); renderSpectra(); });
    }
    if ($('#cmapSel')) {
      $('#cmapSel').value = S.cmap;
      $('#cmapSel').addEventListener('change', (e) => { S.cmap = e.target.value in CMAPS ? e.target.value : 'magma'; savePrefs(); renderSpectra(); renderDetector(); });
    }
    $('#maxSigma').value = String(S.maxSigma);
    $('#maxSigmaVal').textContent = String(S.maxSigma);
    let rafPending = false;
    $('#maxSigma').addEventListener('input', (e) => {
      S.maxSigma = clamp(Number(e.target.value) || 8, 2, 60);
      $('#maxSigmaVal').textContent = String(S.maxSigma);
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => { rafPending = false; renderSpectra(); });
    });
    $('#maxSigma').addEventListener('change', savePrefs);
    if ($('#halfSel')) $('#halfSel').value = String(S.half);
    if ($('#halfSel')) $('#halfSel').addEventListener('change', (e) => {
      S.half = Number(e.target.value) || 10;
      savePrefs();
      updateLinks();
      if (S.tab === 'spectra') loadSourcePayload();
    });
    $('#btnResetZoom').addEventListener('click', resetSpecZoom);
    if ($('#tglUndet')) {
      paintUndetToggle();
      $('#tglUndet').addEventListener('change', (e) => {
        if (S.specView === 'lines') S.undetLines = e.target.checked; else S.undetData = e.target.checked;
        savePrefs();
        renderSpectra();
      });
    }
    const segV = $('#specViewSeg');
    if (segV) {
      if (!['data', 'lines'].includes(S.specView)) S.specView = 'data';
      const paint = () => $$('#specViewSeg button').forEach((b) => b.classList.toggle('active', b.dataset.v === S.specView));
      paint();
      segV.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (!b || b.dataset.v === S.specView) return;
        S.specView = b.dataset.v;
        savePrefs();
        paint();
        paintUndetToggle();
        renderSpectra();
      });
    }
    $('#topWrap').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-i]');
      if (tr) selectSolution(Number(tr.dataset.i));
    });

    const seg = $('#cfgButtons');
    for (const cfg of CONFIGS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.cfg = cfg;
      b.textContent = cfgLabel(cfg);
      b.addEventListener('click', () => setCfg(cfg));
      seg.appendChild(b);
    }
    $('#btnDetZoomSrc').addEventListener('click', zoomDetToSource);
    const segD = $('#detViewSeg');
    if (segD) {
      if (!['data', 'lines'].includes(S.detMode)) S.detMode = 'data';
      const paintD = () => {
        $$('#detViewSeg button').forEach((b) => b.classList.toggle('active', b.dataset.v === S.detMode));
        renderCfgButtons();
      };
      paintD();
      segD.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (!b || b.dataset.v === S.detMode) return;
        S.detMode = b.dataset.v;
        savePrefs();
        paintD();
        renderDetector();
      });
    }
    if (!['original', 'reduced'].includes(S.detView)) S.detView = 'original';
    $$('#detRedSeg button').forEach((b) => b.classList.toggle('active', b.dataset.v === S.detView));
    $('#detRedSeg').addEventListener('click', (e) => {
      const bt = e.target.closest('button[data-v]');
      if (!bt || bt.disabled || bt.dataset.v === S.detView) return;
      S.detView = bt.dataset.v;
      $$('#detRedSeg button').forEach((b) => b.classList.toggle('active', b.dataset.v === S.detView));
      savePrefs();
      renderDetector();
    });
    $('#btnDetReset').addEventListener('click', resetDetZoom);

    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('hashchange', () => { applyHash(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pollRuns(); });
    if (darkMQ) {
      const onScheme = () => { renderMap(); renderSpectra(); renderDetector(); };
      if (darkMQ.addEventListener) darkMQ.addEventListener('change', onScheme);
      else if (darkMQ.addListener) darkMQ.addListener(onScheme);
    }
  }

  async function init() {
    loadPrefs();
    document.body.classList.toggle('truth-off', !S.truth);
    for (const id of ['truthToggle', 'truthToggle2']) { const el = $('#' + id); if (el) el.checked = S.truth; }
    renderFilterOptions();
    renderColorByOptions();
    bindUI();
    if (typeof Plotly === 'undefined') toast('Plotly failed to load from /vendor/plotly.min.js — plots are disabled.');
    const h = readHash();
    S.tab = TABS.includes(h.tab) ? h.tab : 'spectra';
    S.cfg = CONFIGS.includes(h.cfg) ? h.cfg : CONFIGS[0];
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
    $('#paneSpectra').hidden = S.tab !== 'spectra';
    $('#paneDetector').hidden = S.tab !== 'detector';
    $('#paneObservation').hidden = S.tab !== 'observation';
    renderCfgButtons();
    $('#logPanel').hidden = !S.logOpen;
    $('#btnLog').textContent = S.logOpen ? 'Log ▾' : 'Log ▸';
    try {
      await refreshRuns();
    } catch (e) {
      toast('Could not load the run list: ' + e.message);
    }
    let id = h.run && S.runs.some((r) => r.id === h.run) ? h.run : null;
    if (h.run && !id) toast(`run ${h.run} not found`, 'info');
    if (!id) {
      const v = defaultRun('sim');
      id = v ? v.id : null;
    }
    await selectRun(id, { src: id && id === h.run ? h.src : null });
    if (!id) writeHash();
    setInterval(pollRuns, 5000);
    setInterval(tickElapsed, 1000);
  }

  init();
})();
