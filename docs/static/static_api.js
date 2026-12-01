(function () {
  'use strict';

  const DATA = new URL('data/', document.baseURI);
  const realFetch = window.fetch.bind(window);
  const INT32_MIN = -2147483648;

  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  }
  function errResponse(msg, status) { return jsonResponse({ error: msg }, status); }
  function abortError() { return new DOMException('The operation was aborted.', 'AbortError'); }
  function checkAbort(signal) { if (signal && signal.aborted) throw abortError(); }

  class HttpError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
  async function getBytes(rel, signal) {
    let r;
    try {
      r = await realFetch(new URL(rel, DATA), { signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw new HttpError(`cannot load ${rel} (${(e && e.message) || e})`, 0);
    }
    if (!r.ok) throw new HttpError(`${rel}: HTTP ${r.status}`, r.status);
    return gunzip(await r.arrayBuffer());
  }
  async function gunzip(buf) {
    const u8 = new Uint8Array(buf);
    if (!(u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b)) return buf;
    if (typeof DecompressionStream === 'undefined') throw new HttpError('this browser cannot decompress the data files (no DecompressionStream)', 0);
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  async function getJSON(rel, signal) { return JSON.parse(new TextDecoder().decode(await getBytes(rel, signal))); }

  const memo = new Map();
  function memoJSON(rel) {
    if (!memo.has(rel)) memo.set(rel, getJSON(rel).catch((e) => { memo.delete(rel); throw e; }));
    return memo.get(rel);
  }
  async function runsIndex() { return memoJSON('runs.json'); }
  async function findRun(rid) {
    const j = await runsIndex();
    return (j.runs || []).find((r) => r.id === rid) || null;
  }

  const F16 = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    F16[h] = e === 0 ? s * m * Math.pow(2, -24) : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
  }
  function b64(f32) {
    const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unshuffle(buf, off, n) {
    const b = new Uint8Array(buf, off, 4 * n), out = new Int32Array(n);
    for (let i = 0; i < n; i++) out[i] = b[i] | (b[n + i] << 8) | (b[2 * n + i] << 16) | (b[3 * n + i] << 24);
    return out;
  }
  function decodeArray(buf, base, e, ctx) {
    const off = base + e.off, n = e.n;
    if (e.codec === 'u1') return new Uint8Array(buf, off, n);
    if (e.codec === 'q' || e.codec === 'qdiff') {
      const q = unshuffle(buf, off, n), nc = e.shape[1], out = new Float64Array(n);
      if (e.codec === 'q') {
        for (let i = 0; i < n; i++) out[i] = q[i] === INT32_MIN ? NaN : q[i] * ctx.unit[i % nc];
        out.q = q;
      } else {
        const r = ctx.qref;
        for (let i = 0; i < n; i++) out[i] = r[i] === INT32_MIN ? NaN : (r[i] - q[i]) * ctx.unit[i % nc];
      }
      return out;
    }
    const q = new Int32Array(buf, off, n);
    const out = new Float64Array(n);
    if (e.codec === 'i4d1') {
      let a = 0;
      for (let i = 0; i < n; i++) { a += q[i]; out[i] = a; }
      return out;
    }
    if (e.codec === 'i4d2') {
      let a = 0, d = 0;
      for (let i = 0; i < n; i++) {
        if (i < 2) { d = i === 0 ? q[0] : q[1]; a = i === 0 ? q[0] : a + d; } else { d += q[i]; a += d; }
        out[i] = a * e.scale;
      }
      if (e.nan != null) {
        const m = new Uint8Array(buf, base + e.nan, n);
        for (let i = 0; i < n; i++) if (m[i]) out[i] = NaN;
      }
      return out;
    }
    throw new Error('unknown array codec ' + e.codec);
  }

  const tileCache = new Map();
  function getTile(rid, cfg, d, ty, tx, signal) {
    const key = `${rid}|${cfg}|${d}|${ty}|${tx}`;
    let p = tileCache.get(key);
    if (p) { tileCache.delete(key); tileCache.set(key, p); return p; }
    p = getBytes(`${enc(rid)}/noise/${cfg}_${d}/${ty}_${tx}.bin`, signal).then((b) => new Uint16Array(b));
    p.catch(() => tileCache.delete(key));
    tileCache.set(key, p);
    while (tileCache.size > 1500) tileCache.delete(tileCache.keys().next().value);
    return p;
  }

  async function sourcePayload(run, sid, signal) {
    const meta = run.static;
    if (Array.isArray(meta.sources) && !meta.sources.includes(sid)) throw new HttpError(`source ${sid} is not in this static snapshot`, 404);
    let buf;
    try {
      buf = await getBytes(`${enc(run.id)}/src/${sid}.bin`, signal);
    } catch (e) {
      if (e && e.status === 404) throw new HttpError(`source ${sid} is not in this run`, 404);
      throw e;
    }
    const u8 = new Uint8Array(buf);
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'DSS1') throw new Error(`source ${sid}: not a source file`);
    const hlen = new DataView(buf).getUint32(4, true);
    const p = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hlen)));
    const base = 8 + hlen;
    const [TR, TC] = meta.tile, npix = meta.npix, qstep = meta.qstep, bh = meta.boxcar_half;
    for (const st of p.strips) {
      if (!st.ok) continue;
      const A = st.arrays;
      const nr = st.dy.length, nc = st.n_cols;
      const sigma = decodeArray(buf, base, A.sigma);
      const unit = new Float64Array(nc);
      for (let c = 0; c < nc; c++) unit[c] = qstep * sigma[c];
      const model = decodeArray(buf, base, A.model, { unit });
      const others = decodeArray(buf, base, A.others, { unit, qref: model.q });
      const wave = decodeArray(buf, base, A.wave);
      const ytr = decodeArray(buf, base, A.ytrace);
      const xpix = decodeArray(buf, base, A.xpix);
      const det = decodeArray(buf, base, A.det);
      const y0 = decodeArray(buf, base, A.y0);
      const nb = decodeArray(buf, base, A.nb);
      const need = new Map();
      for (let r = 0; r < nr; r++) {
        for (let c = 0; c < nc; c++) {
          if (!Number.isFinite(model[r * nc + c])) continue;
          const row = y0[c] + st.dy[r] + nb[c], x = xpix[c];
          if (det[c] < 1 || row < 0 || row >= npix || x < 0 || x >= npix) throw new Error(`source ${sid}: bad strip geometry`);
          need.set(`${det[c]}|${Math.floor(row / TR)}|${Math.floor(x / TC)}`, [det[c], Math.floor(row / TR), Math.floor(x / TC)]);
        }
      }
      const tiles = new Map();
      await Promise.all(Array.from(need, ([k, [d, ty, tx]]) => getTile(run.id, st.cfg, d, ty, tx, signal).then((t) => tiles.set(k, t))));
      checkAbort(signal);
      const img = new Float32Array(nr * nc);
      for (let r = 0; r < nr; r++) {
        for (let c = 0; c < nc; c++) {
          const i = r * nc + c, m = model[i];
          if (!Number.isFinite(m)) { img[i] = NaN; continue; }
          const row = y0[c] + st.dy[r] + nb[c], x = xpix[c];
          const ty = Math.floor(row / TR), tx = Math.floor(x / TC);
          const t = tiles.get(`${det[c]}|${ty}|${tx}`);
          img[i] = m + sigma[c] * F16[t[(row - ty * TR) * TC + (x - tx * TC)]];
        }
      }
      const spec = new Float32Array(nc), m1d = new Float32Array(nc), err = new Float32Array(nc);
      for (let c = 0; c < nc; c++) {
        let s = 0, sm = 0, n = 0, nm = 0;
        for (let r = 0; r < nr; r++) {
          if (Math.abs(st.dy[r]) > bh) continue;
          const v = img[r * nc + c], mv = model[r * nc + c];
          if (Number.isFinite(v)) { s += v; n++; }
          if (Number.isFinite(mv)) { sm += mv; nm++; }
        }
        spec[c] = n ? s : NaN;
        m1d[c] = nm ? sm : NaN;
        err[c] = n ? sigma[c] * Math.sqrt(n) : NaN;
      }
      st.wave = Array.from(wave);
      st.xpix = Array.from(xpix);
      st.det = Array.from(det);
      st.ytrace = Array.from(ytr, (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null));
      st.img = b64(img);
      st.others = b64(Float32Array.from(others));
      st.sigma = b64(Float32Array.from(sigma));
      st.spec1d = b64(spec);
      st.model1d = b64(m1d);
      st.err1d = b64(err);
      delete st.arrays;
    }
    return p;
  }

  const fullCache = new Map();
  function fullBitmap(rel, signal) {
    let p = fullCache.get(rel);
    if (p) { fullCache.delete(rel); fullCache.set(rel, p); return p; }
    p = realFetch(new URL(rel, DATA), { signal }).then((r) => {
      if (!r.ok) throw new HttpError(`${rel}: HTTP ${r.status}`, r.status);
      return r.blob();
    }).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    p.catch(() => fullCache.delete(rel));
    fullCache.set(rel, p);
    while (fullCache.size > 6) {
      const [k, v] = fullCache.entries().next().value;
      fullCache.delete(k);
      v.then((bm) => bm.close && bm.close(), () => {});
    }
    return p;
  }
  async function detectorPng(run, cfg, d, q, signal) {
    const meta = run.static;
    const b = meta.bins.includes(Number(q.get('bin'))) ? Number(q.get('bin')) : 1;
    const view = meta.views.includes(q.get('view')) ? q.get('view') : meta.views[0];
    const rel = `${enc(run.id)}/det/${cfg}_${d}_${view}_b${b}.png`;
    const crop = q.get('crop');
    if (!crop) {
      const r = await realFetch(new URL(rel, DATA), { signal });
      if (!r.ok) return errResponse(`detector image: HTTP ${r.status}`, r.status);
      return new Response(await r.blob(), { headers: { 'Content-Type': 'image/png' } });
    }
    const c = crop.split(',').map(Number);
    const [x0, y0, x1, y1] = c;
    const n = meta.npix / b;
    if (c.length !== 4 || !c.every(Number.isInteger) || !(x0 >= 0 && x0 <= x1 && x1 < meta.npix && y0 >= 0 && y0 <= y1 && y1 < meta.npix) ||
        (x1 - x0 + 1) % b || (y1 - y0 + 1) % b || x0 % b || y0 % b) return errResponse('bad crop', 400);
    const bm = await fullBitmap(rel, signal);
    checkAbort(signal);
    const sw = (x1 - x0 + 1) / b, sh = (y1 - y0 + 1) / b;
    const sx = x0 / b, sy = n - (y1 + 1) / b;
    const cv = document.createElement('canvas');
    cv.width = sw; cv.height = sh;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bm, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise((res, rej) => cv.toBlob((bl) => (bl ? res(bl) : rej(new Error('crop failed'))), 'image/png'));
    return new Response(blob, { headers: { 'Content-Type': 'image/png' } });
  }

  function enc(s) { return encodeURIComponent(s); }
  const RO = 'This is a static snapshot of the website: runs cannot be created, imported, re-simulated or deleted here.';

  async function route(url, init) {
    const method = String((init && init.method) || 'GET').toUpperCase();
    const signal = init && init.signal;
    const [path, query] = url.split('?');
    const q = new URLSearchParams(query || '');
    const parts = path.replace(/^\/api\//, '').split('/').map(decodeURIComponent);
    if (method !== 'GET' && method !== 'HEAD') return errResponse(RO, 405);
    if (parts[0] === 'runs' && parts.length === 1) {
      const j = await runsIndex();
      return jsonResponse({ runs: j.runs || [], job: null, queue: [] });
    }
    if (parts[0] === 'msa_flags' && parts.length === 1) return jsonResponse(await memoJSON('msa_flags.json.gz'));
    if (parts[0] === 'existing') return errResponse(RO, 405);
    if (parts[0] !== 'runs' || parts.length < 3) return errResponse('not found', 404);
    const run = await findRun(parts[1]);
    if (!run) return errResponse('run not found', 404);
    const rest = parts.slice(2);
    if (rest[0] === 'status' && rest.length === 1) return jsonResponse({ run, log_name: null, log: '', queue_position: null });
    if (rest[0] === 'sources' && rest.length === 1) return jsonResponse(await memoJSON(`${enc(run.id)}/sources.json.gz`));
    if (rest[0] === 'source' && rest.length === 2 && /^-?\d+$/.test(rest[1])) {
      const half = q.has('half') ? Number(q.get('half')) : run.static.half;
      if (half !== run.static.half) return errResponse(`this static snapshot has strips of half height ${run.static.half} only`, 404);
      return jsonResponse(await sourcePayload(run, parseInt(rest[1], 10), signal));
    }
    if (rest[0] === 'detector' && rest.length >= 3) {
      const cfg = rest[1];
      if (!/^[A-Z0-9]+_[A-Z0-9]+$/.test(cfg)) return errResponse('bad config or detector', 404);
      if (rest.length === 4 && rest[3] === 'overlay' && /^[12]$/.test(rest[2])) return jsonResponse(await getJSON(`${enc(run.id)}/overlay/${cfg}_${rest[2]}.json.gz`, signal));
      const m = rest.length === 3 && /^([12])\.png$/.exec(rest[2]);
      if (m) return detectorPng(run, cfg, Number(m[1]), q, signal);
      if (rest.length === 3 && /^[12]\.fits$/.test(rest[2])) return errResponse('FITS downloads need the local website', 404);
    }
    return errResponse('not available in the static snapshot', 404);
  }

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.startsWith('/api/')) return realFetch(input, init);
    if (init && init.signal && init.signal.aborted) return Promise.reject(abortError());
    return route(url, init).catch((e) => {
      if (e && e.name === 'AbortError') throw e;
      return errResponse((e && e.message) || String(e), (e && e.status) || 500);
    });
  };

  document.addEventListener('click', (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest('a[href^="/api/"]');
    if (!a) return;
    const m = /^\/api\/runs\/([^/]+)\/sources\.csv$/.exec(a.getAttribute('href'));
    if (m) { a.href = new URL(`${m[1]}/sources.csv`, DATA).href; return; }
    ev.preventDefault();
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('obsForm');
    if (form) {
      const lock = () => form.querySelectorAll('input, button').forEach((el) => { if (!el.disabled) el.disabled = true; });
      lock();
      new MutationObserver(lock).observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    }
    runsIndex().then((j) => {
      const sel = document.getElementById('dataSel');
      if (!sel) return;
      const sets = new Set((j.runs || []).map((r) => (r.kind === 'real' ? String((r.params && r.params.dataset) || 'real') : 'sim')));
      for (const o of Array.from(sel.options)) if (!sets.has(o.value)) o.remove();
    }, () => {});
  });

  window.DSS_STATIC = { decodeArray, sourcePayload, F16 };
})();
