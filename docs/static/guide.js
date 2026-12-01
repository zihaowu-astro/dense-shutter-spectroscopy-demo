(function () {
  'use strict';

  const SEEN_KEY = 'dss.guide.v30';
  let runsInfo = null;
  fetch('/api/runs').then((r) => r.json()).then((j) => { runsInfo = j; }).catch(() => {});
  function detSnr() {
    const runs = (runsInfo && runsInfo.runs) || [], rid = new URLSearchParams(location.hash.slice(1)).get('run');
    const run = runs.find((r) => r.id === rid) || runs.find((r) => r.sim) || null;
    const v = run && run.params && Number(run.params.detect_snr);
    return v > 0 ? v : 7;
  }
  const PAPER_URL = 'https://arxiv.org/abs/2609.35423';
  const EXAMPLE = 10528;
  const CLICK_OTHER = 2702;
  const DEFAULT_SOURCE = 12976;
  const ZOOM_HALF = 0.03;
  const STRIPS = () => [stripsRect()];
  const SPEC_2D = () => [elRect('#specViewSeg'), stripsRect()];
  const STEPS = [
    {
      title: 'Dense-shutter spectroscopy',
      body: () => `<p>Demo of line identification in dense-shutter spectroscopy (${PAPER_URL ? `<a href="${PAPER_URL}" target="_blank" rel="noopener">Wu et al. 2026</a>` : 'Wu et al. 2026'}).</p>`,
    },
    {
      target: () => [unionRect(elRect('#tableWrap'), elRect('#msaMap'))], tab: 'spectra', title: 'Simulated sources', enter: () => demo('pick'),
      body: `<p>Dense-shutter spectroscopy observes ~2,000 sources per pointing, 10× more than the conventional ~200.
        Sources are simulated from the JADES catalog.</p>
        <p>Click a source in the table or on the MSA map; scroll on the map to zoom in.</p>`,
    },
    {
      target: '#paneDetector', tab: 'detector', title: 'All spectra', enter: detectorAll,
      body: `<p>The spectra of all sources on the detector. The trace of the selected source is marked in red.</p>`,
    },
    {
      target: () => [elRect('#detViewSeg'), elRect('#detFig')], tab: 'detector', title: 'All detected lines', enter: detectorLines,
      body: () => `<p>Every emission line detected at S/N &gt; ${detSnr()}, colour-coded by flux.</p>`,
    },
    {
      target: SPEC_2D, tab: 'spectra', title: 'Detected lines for the source', enter: () => demo('lines'),
      body: `<p>Lines of this source align across gratings. Lines of other sources shift between gratings and sit off the
        trace in the cross-dispersion direction.</p>`,
    },
    {
      target: STRIPS, near: () => anchor, tab: 'spectra', title: 'Lines of other sources', enter: () => demo('mark'),
      body: `<p>Click a line of another source to mark that source in magenta, in the spectra, the table and the MSA
        map.</p>`,
    },
    {
      target: SPEC_2D, tab: 'spectra', title: '2D spectra', enter: () => demo('data'),
      body: `<p>The 2D spectra of the source in each grating, with the 1D spectrum on top. Lines of this source are marked
        in red.</p>`,
    },
    {
      target: STRIPS, near: () => anchor, tab: 'spectra', title: 'Zoom in', enter: () => demo('zoom'),
      body: `<p>Drag across a line to zoom in. Hα of this source falls at the same wavelength in every grating.
        Double-click to zoom out.</p>`,
    },
  ];

  const FULL_X = [1.6, 5.55];
  let pick = null, marked = null;
  function srcId() { const v = new URLSearchParams(location.hash.slice(1)).get('src'); return v != null && /^-?\d+$/.test(v) ? Number(v) : null; }
  function gdSpec() { const gd = document.getElementById('specFig'); return gd && gd.data && gd._fullLayout ? gd : null; }
  async function until(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 120)); } return null; }
  function setView(v) {
    const b = document.querySelector(`#specViewSeg button[data-v="${v}"]`);
    if (b && !b.classList.contains('active')) b.click();
  }
  function hvPoints(gd) {
    const out = [];
    gd.data.forEach((t, ci) => {
      if (t.meta !== 'hv') return;
      (t.x || []).forEach((x, pi) => {
        const m = /I = (-?[\d.]+) ± ([\d.]+)/.exec(String((t.hovertext || [])[pi] || ''));
        out.push({ t, ci, pi, x, y: t.y[pi], owner: t.customdata[pi], snr: m && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : 0,
          text: String((t.hovertext || [])[pi] || '') });
      });
    });
    return out;
  }
  function choose(gd, sid) {
    const pts = hvPoints(gd), own = pts.filter((p) => p.owner === sid);
    const other = pts.filter((p) => p.owner != null && p.owner >= 0 && p.owner !== sid && document.querySelector(`#srcTbody tr[data-sid="${p.owner}"]`));
    if (!other.length) return null;
    const dist = (p) => (own.length ? Math.min(...own.map((o) => Math.abs(o.x - p.x))) : 0);
    const pref = other.filter((q) => q.owner === CLICK_OTHER).sort((a, b) => b.snr - a.snr);
    other.sort((a, b) => (b.snr > 7) - (a.snr > 7) || dist(a) - dist(b) || b.snr - a.snr);
    const p = pref[0] || other[0], near = own.length ? own.reduce((a, o) => (Math.abs(o.x - p.x) < Math.abs(a.x - p.x) ? o : a)) : p;
    const ha = own.find((q) => /this source: H\u03b1(?![\w\u0370-\u03ff])/.test(q.text) && !/2nd order/.test(q.text));
    if (ha) return { sid, owner: p.owner, x: p.x, x0: ha.x - ZOOM_HALF, x1: ha.x + ZOOM_HALF };
    const lo = Math.min(p.x, near.x), hi = Math.max(p.x, near.x), half = Math.max(0.03, (hi - lo) / 2 + 0.025);
    return { sid, owner: p.owner, x: p.x, x0: (lo + hi) / 2 - half, x1: (lo + hi) / 2 + half };
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let demoToken = 0;
  let anchor = null;
  function live(tok) { return tok === demoToken && idx >= 0; }
  function dragLayer(gd, sub) { return gd.querySelector(`.nsewdrag[data-subplot="${sub}"]`) || gd.querySelector('.nsewdrag'); }
  function mouse(el, type, x, y, buttons) {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons, view: window }));
  }
  function axisPx(gd, axName, v) {
    const ax = gd._fullLayout[axName], box = gd.getBoundingClientRect();
    return (axName[0] === 'x' ? box.left : box.top) + ax._offset + ax.l2p(v);
  }
  function midY(gd, axName) {
    const ax = gd._fullLayout[axName] || gd._fullLayout.yaxis;
    return gd.getBoundingClientRect().top + ax._offset + ax._length / 2;
  }

  let cur = null, curX = null, curY = null;
  function cursorEl() {
    if (cur) return cur;
    cur = document.createElement('div');
    cur.className = 'gd-cursor';
    cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2.5 4 19.5 8.6 15.4 11.6 22 14.6 20.7 11.7 14.2 18 14.2Z"/></svg><span class="gd-ripple"></span>';
    document.body.appendChild(cur);
    return cur;
  }
  function cursorAt(x, y) { curX = x; curY = y; cursorEl().style.transform = `translate(${x}px, ${y}px)`; }
  function cursorShow(on) { cursorEl().classList.toggle('on', !!on); if (!on) curX = curY = null; }
  function cursorPress(on) { cursorEl().classList.toggle('down', !!on); }
  function cursorRipple() { const c = cursorEl(); c.classList.remove('click'); void c.offsetWidth; c.classList.add('click'); }
  async function glide(x, y, ms, tok, onStep) {
    if (curX == null) {
      const nb = document.getElementById('gdNext'), r = nb && nb.getBoundingClientRect();
      cursorAt(r ? r.left + r.width / 2 : x - 120, r ? r.top + r.height / 2 : y + 80);
      cursorShow(true);
      await wait(60);
    }
    const x0 = curX, y0 = curY, t0 = performance.now();
    for (;;) {
      if (!live(tok)) return false;
      const t = Math.min(1, (performance.now() - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      cursorAt(x0 + (x - x0) * e, y0 + (y - y0) * e);
      if (onStep) onStep(curX, curY);
      if (t >= 1) return true;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  async function guiReset(gd) {
    const r = gd._fullLayout.xaxis.range;
    if (Math.abs(r[0] - FULL_X[0]) < 1e-3 && Math.abs(r[1] - FULL_X[1]) < 1e-3) return;
    const xa = gd._fullLayout.xaxis, x = gd.getBoundingClientRect().left + xa._offset + xa._length / 2, y = midY(gd, 'yaxis5'), el = dragLayer(gd, 'xy5');
    if (!el) return;
    for (let k = 0; k < 2; k++) { mouse(el, 'mousedown', x, y, 1); mouse(document, 'mouseup', x, y, 0); }
    await wait(400);
  }
  async function animZoom(gd, pk, tok) {
    const el = dragLayer(gd, 'xy'), y = midY(gd, 'yaxis');
    if (!el) return;
    const x0 = axisPx(gd, 'xaxis', pk.x0), x1 = axisPx(gd, 'xaxis', pk.x1);
    const ya = gd._fullLayout.yaxis, top = gd.getBoundingClientRect().top + ya._offset;
    anchor = { left: x0, right: x1, top, bottom: top + ya._length };
    if (!(await glide(x0, y, 700, tok))) return;
    await wait(150);
    cursorPress(true);
    mouse(el, 'mousedown', x0, y, 1);
    let ok = false;
    try {
      await wait(120);
      ok = await glide(x1, y, 1100, tok, (x) => mouse(document, 'mousemove', x, y, 1));
      if (ok) await wait(250);
    } finally {
      if (ok) mouse(document, 'mouseup', x1, y, 0);
      else {
        mouse(document, 'mousemove', x0 + 10, y, 1);
        mouse(document, 'mouseup', x0 + 10, y, 0);
      }
      cursorPress(false);
    }
    if (ok) await wait(500);
  }
  function xPxAt(gd, axName, v, xr) {
    const ax = gd._fullLayout[axName] || gd._fullLayout.xaxis, box = gd.getBoundingClientRect();
    return box.left + ax._offset + (v - xr[0]) / (xr[1] - xr[0]) * ax._length;
  }
  function zoomAnchor(gd, pk) {
    const ya = gd._fullLayout.yaxis, top = gd.getBoundingClientRect().top + ya._offset;
    return { left: xPxAt(gd, 'xaxis', pk.x0, FULL_X), right: xPxAt(gd, 'xaxis', pk.x1, FULL_X), top, bottom: top + ya._length };
  }
  function lineAnchor(gd, x) {
    const ya = gd._fullLayout.yaxis, top = gd.getBoundingClientRect().top + ya._offset;
    return { left: x - 8, right: x + 8, top, bottom: top + 1 };
  }
  function clickAnchor(gd, pk) {
    const p = ownerPoint(gd, pk.owner, pk);
    if (!p) return null;
    const xn = (p.t.xaxis || 'x').replace('x', 'xaxis'), yn = (p.t.yaxis || 'y').replace('y', 'yaxis');
    const x = xPxAt(gd, xn, p.x, FULL_X), y = axisPx(gd, yn, p.y);
    return lineAnchor(gd, x);
  }
  async function animDblClick(gd, tok) {
    const fl = gd._fullLayout, xa = fl.xaxis, ya = fl.yaxis, box = gd.getBoundingClientRect(), el = dragLayer(gd, 'xy');
    if (!el) return false;
    let y = box.top + ya._offset + ya._length / 2, target = el;
    const ws = hvPoints(gd).filter((q) => (q.t.yaxis || 'y') === 'y').map((q) => q.x);
    const now = ws.map((w) => box.left + xa._offset + xa.l2p(w)), full = ws.map((w) => xPxAt(gd, 'xaxis', w, FULL_X));
    let x = box.left + xa._offset + xa._length / 2, best = -1;
    for (let k = 1; k < 80; k++) {
      const c = box.left + xa._offset + xa._length * k / 80;
      const d = Math.min(1e9, ...now.map((l) => Math.abs(l - c)), ...full.map((l) => Math.abs(l - c)));
      if (d > best) { best = d; x = c; }
    }
    if (best < 30) {
      const y5 = fl.yaxis5;
      if (y5) { y = box.top + y5._offset + y5._length * 0.75; target = dragLayer(gd, 'xy5'); }
    }
    if (!(await glide(x, y, 700, tok))) return false;
    await wait(200);
    for (let k = 0; k < 2; k++) {
      cursorPress(true); cursorRipple(); mouse(target, 'mousedown', x, y, 1);
      await wait(70);
      mouse(document, 'mouseup', x, y, 0); cursorPress(false);
      await wait(110);
    }
    await wait(600);
    return live(tok);
  }
  function zoomedIn(gd) {
    const r = gd._fullLayout.xaxis.range;
    return Math.abs(r[0] - FULL_X[0]) > 1e-3 || Math.abs(r[1] - FULL_X[1]) > 1e-3;
  }
  function zoomedTo(gd, pk) {
    const r = gd._fullLayout.xaxis.range;
    return Math.abs(r[0] - pk.x0) < 0.01 && Math.abs(r[1] - pk.x1) < 0.01;
  }
  function isMarked(owner) { return !!document.querySelector(`#srcTbody tr.mark[data-sid="${owner}"]`); }
  function ownerPoint(gd, owner, pk) {
    const pts = hvPoints(gd).filter((q) => q.owner === owner);
    if (pk && pk.x != null) pts.sort((a, b) => Math.abs(a.x - pk.x) - Math.abs(b.x - pk.x));
    return pts[0] || null;
  }
  function clickOwner(gd, owner, pk) {
    const p = ownerPoint(gd, owner, pk);
    if (p) gd.emit('plotly_click', { points: [{ data: p.t, fullData: p.t, curveNumber: p.ci, pointNumber: p.pi, x: p.x, y: p.y, customdata: p.owner }], event: {} });
  }
  async function animClick(gd, pk, tok) {
    const p = ownerPoint(gd, pk.owner, pk);
    if (!p) return;
    const xn = (p.t.xaxis || 'x').replace('x', 'xaxis'), yn = (p.t.yaxis || 'y').replace('y', 'yaxis');
    const x = axisPx(gd, xn, p.x), y = axisPx(gd, yn, p.y);
    anchor = lineAnchor(gd, x);
    if (!(await glide(x, y, 800, tok))) return;
    try { Plotly.Fx.hover(gd, [{ curveNumber: p.ci, pointNumber: p.pi }], (p.t.xaxis || 'x') + (p.t.yaxis || 'y')); } catch (e) { }
    await wait(900);
    if (!live(tok)) return;
    cursorPress(true); cursorRipple();
    await wait(140);
    cursorPress(false);
    clickOwner(gd, pk.owner, pk);
    await wait(900);
  }

  function detectorAll() {
    detectorOriginal();
    const sid = srcId(), row = sid != null && document.querySelector(`#srcTbody tr[data-sid="${sid}"]`);
    const gd = document.getElementById('detFig');
    const shown = gd && gd.data && gd.data.some((t) => t.meta === 'sel');
    if (row && (tabSwitched || !shown)) row.click();
  }
  function detectorLines() {
    const b = document.querySelector('#detViewSeg button[data-v="lines"]');
    if (b && !b.classList.contains('active')) b.click();
  }
  function detectorOriginal() {
    for (const sel of ['#detViewSeg button[data-v="data"]', '#detRedSeg button[data-v="original"]']) {
      const b = document.querySelector(sel);
      if (b && !b.classList.contains('active') && !b.disabled) b.click();
    }
  }
  const MSA_FULL = { x: [-10, 2 * 365 + 22 + 10], y: [-6, 2 * 171 + 22 + 6] };
  function mapFull() {
    const gd = document.getElementById('msaMap'), fl = gd && gd._fullLayout;
    if (!fl || !fl.xaxis) return;
    const r = fl.xaxis.range;
    if (Math.abs(r[0] - MSA_FULL.x[0]) > 0.5 || Math.abs(r[1] - MSA_FULL.x[1]) > 0.5)
      Plotly.relayout(gd, { 'xaxis.range': MSA_FULL.x.slice(), 'yaxis.range': MSA_FULL.y.slice() });
  }
  async function mapZoomDemo(tok) {
    const gd = document.getElementById('msaMap'), fl = gd && gd._fullLayout;
    const sel = gd && gd.data && gd.data.find((t) => t.name === 'selected');
    if (!fl || !sel || !sel.x || sel.x[0] == null) return;
    const el = gd.querySelector('.nsewdrag[data-subplot="xy"]') || gd.querySelector('.nsewdrag');
    if (!el) return;
    const sx = sel.x[0], sy = sel.y[0];
    const pix = () => { const b = gd.getBoundingClientRect(), f = gd._fullLayout;
      return [b.left + f.xaxis._offset + f.xaxis.l2p(sx), b.top + f.yaxis._offset + f.yaxis.l2p(sy)]; };
    let [x, y] = pix();
    if (!(await glide(x, y, 700, tok))) return;
    await wait(150);
    const xr = fl.xaxis.range.slice(), yr = fl.yaxis.range.slice(), hx = (xr[1] - xr[0]) / 2, hy = (yr[1] - yr[0]) / 2;
    const cx0 = (xr[0] + xr[1]) / 2, cy0 = (yr[0] + yr[1]) / 2;
    for (let k = 1; k <= 12 && live(tok); k++) {
      const t = k / 12, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const cx = cx0 + (sx - cx0) * e, cy = cy0 + (sy - cy0) * e;
      await Plotly.relayout(gd, { 'xaxis.range': [cx - hx, cx + hx], 'yaxis.range': [cy - hy, cy + hy] });
      [x, y] = pix();
      cursorAt(x, y);
    }
    if (!live(tok)) return;
    await wait(150);
    for (let k = 0; k < 23 && live(tok); k++) {
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: -20, deltaMode: 0, view: window }));
      await wait(45);
    }
    await wait(600);
  }

  async function selectExample(tok, animate, waitSpectra) {
    const row = document.querySelector(`#srcTbody tr[data-sid="${EXAMPLE}"]`);
    if (!row || srcId() === EXAMPLE) return;
    if (animate) {
      row.scrollIntoView({ block: 'nearest' });
      await wait(150);
      const r = row.getBoundingClientRect();
      if (!(await glide(r.left + Math.min(60, r.width / 3), r.top + r.height / 2, 800, tok))) return;
      cursorPress(true); cursorRipple();
      await wait(140);
      cursorPress(false);
    }
    if (!live(tok)) return;
    row.click();
    await until(() => srcId() === EXAMPLE && (!waitSpectra || (() => { const g = gdSpec(); return g && hvPoints(g).some((q) => q.owner === EXAMPLE); })()), 10000);
  }

  async function scrollPane(down) {
    const pane = document.getElementById('paneSpectra');
    if (!pane) return;
    let top = 0;
    if (down) {
      const r = stripsRect(), pr = pane.getBoundingClientRect(), tb = document.getElementById('specToolbar');
      if (!r) return;
      const below = r.bottom - pr.bottom + 12;
      const room = r.top - (pr.top + (tb ? tb.getBoundingClientRect().height : 0) + 12);
      top = pane.scrollTop + Math.max(0, Math.min(below, room));
    }
    if (Math.abs(pane.scrollTop - top) < 2) return;
    pane.scrollTo({ top, behavior: 'smooth' });
    await wait(450);
  }

  async function demo(what) {
    const tok = ++demoToken;
    cursorShow(false);
    { const g = gdSpec(), sid0 = srcId();
      if (g && pick && pick.sid === sid0 && sid0 != null) anchor = what === 'zoom' ? zoomAnchor(g, pick) : what === 'mark' ? clickAnchor(g, pick) : anchor; }
    if (what === 'pick') {
      mapFull();
      await selectExample(tok, true);
      await wait(300);
      if (live(tok)) await mapZoomDemo(tok);
      if (live(tok)) cursorShow(false);
      return;
    }
    await selectExample(tok, false, true);
    if (!live(tok)) return;
    const sid = srcId(), gd0 = await until(gdSpec);
    if (!gd0 || sid == null || !live(tok)) return;
    if (marked != null && what === 'lines') { if (isMarked(marked)) clickOwner(gd0, marked, pick); marked = null; }
    const mask = document.getElementById('tglMask');
    if (mask && mask.checked) mask.click();
    if (what === 'data') {
      const btn = document.querySelector('#specViewSeg button[data-v="data"]');
      if (btn && btn.classList.contains('active')) { setView('lines'); await wait(350); }
      const r = btn && btn.getBoundingClientRect();
      if (r && r.width && live(tok)) {
        if (!(await glide(r.left + r.width / 2, r.top + r.height / 2, 750, tok))) return;
        await wait(150);
        cursorPress(true); cursorRipple();
        await wait(140);
        cursorPress(false);
      }
      if (!live(tok)) return;
    }
    setView(what === 'lines' || what === 'mark' ? 'lines' : 'data');
    await wait(250);
    if (what !== 'zoom') await scrollPane(false);
    let gd = await until(gdSpec);
    if (!gd || !live(tok)) return;
    if (what === 'lines' || what === 'data') {
      await guiReset(gd);
      if (what === 'data' && (!pick || pick.sid !== sid)) { await wait(300); const g = gdSpec(); if (g && live(tok)) pick = choose(g, sid); }
      if (what === 'data') { await wait(500); if (live(tok)) cursorShow(false); }
      return;
    }
    if (!pick || pick.sid !== sid) { await wait(300); gd = gdSpec(); pick = gd && choose(gd, sid); }
    if (!pick || !live(tok)) return;
    if (what === 'zoom' && !anchor) anchor = zoomAnchor(gd, pick);
    if (what === 'zoom') {
      await guiReset(gd);
      gd = await until(gdSpec);
      if (!gd || !live(tok)) return;
      await scrollPane(true);
      if (!live(tok)) return;
      anchor = zoomAnchor(gd, pick);
      await wait(250);
      await animZoom(gd, pick, tok);
    }
    if (what === 'mark' && live(tok)) {
      if (zoomedIn(gd) && !isMarked(pick.owner)) {
        if (!(await animDblClick(gd, tok))) return;
        gd = await until(gdSpec);
        if (!gd || !live(tok)) return;
      }
      await wait(300);
      gd = await until(gdSpec);
      if (gd && live(tok) && !isMarked(pick.owner)) await animClick(gd, pick, tok);
      if (isMarked(pick.owner)) marked = pick.owner;
    }
    if (live(tok)) cursorShow(false);
  }

  let tabSwitched = false;
  let idx = -1, els = null, raf = 0, lastRect = '', returnFocus = null;

  function $(s) { return document.querySelector(s); }
  function show(el, on) { if (on) el.removeAttribute('hidden'); else el.setAttribute('hidden', ''); }
  function storage(fn) { try { return fn(window.localStorage); } catch (e) { return null; } }

  function build() {
    const NS = 'http://www.w3.org/2000/svg';
    const shade = document.createElementNS(NS, 'svg');
    shade.setAttribute('class', 'gd-shade');
    shade.setAttribute('aria-hidden', 'true');
    shade.innerHTML = '<path class="gd-dim" fill-rule="evenodd"/><g class="gd-rings"></g>';
    const veil = document.createElement('div');
    veil.className = 'gd-veil';
    const card = document.createElement('div');
    card.className = 'gd-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');
    card.setAttribute('aria-labelledby', 'gdTitle');
    card.innerHTML = `
      <div class="gd-head"><span class="gd-count" id="gdCount"></span>
        <button type="button" class="gd-x" id="gdClose" aria-label="Close the guide" title="Close (Esc)">×</button></div>
      <h3 class="gd-title" id="gdTitle"></h3>
      <div class="gd-body" id="gdBody"></div>
      <div class="gd-foot"><div class="gd-dots" id="gdDots" aria-hidden="true"></div><span class="gd-sp"></span>
        <button type="button" id="gdBack">Back</button><button type="button" class="primary" id="gdNext">Next</button></div>`;
    document.body.append(veil, shade, card);
    card.querySelector('#gdClose').addEventListener('click', close);
    card.querySelector('#gdBack').addEventListener('click', () => go(idx - 1));
    card.querySelector('#gdNext').addEventListener('click', () => (idx < STEPS.length - 1 ? go(idx + 1) : close()));
    card.querySelector('#gdDots').innerHTML = STEPS.map(() => '<i></i>').join('');
    veil.addEventListener('click', close);
    return { shade, veil, card };
  }

  function open(at) {
    if (!els) els = build();
    if (idx < 0) returnFocus = document.activeElement;
    document.body.classList.add('gd-open');
    storage((s) => s.setItem(SEEN_KEY, '1'));
    go(at || 0);
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function close() {
    if (idx < 0) return;
    idx = -1;
    cancelAnimationFrame(raf); raf = 0;
    document.body.classList.remove('gd-open');
    for (const el of Object.values(els)) show(el, false);
    demoToken++; if (cur) cursorShow(false);
    const f = returnFocus && returnFocus !== document.body && document.contains(returnFocus) ? returnFocus : $('#gdOpen');
    if (f && f.focus) f.focus({ preventScroll: true });
    restoreDefaults().catch(() => {});
  }

  async function restoreDefaults() {
    const tok = ++demoToken;
    anchor = null;
    marked = null;
    detectorOriginal();
    const t = document.querySelector('.tab[data-tab="spectra"]');
    if (t && !t.classList.contains('active')) t.click();
    setView('lines');
    mapFull();
    const row = document.querySelector(`#srcTbody tr[data-sid="${DEFAULT_SOURCE}"]`);
    if (row && srcId() !== DEFAULT_SOURCE) row.click();
    await scrollPane(false);
    await until(() => srcId() === DEFAULT_SOURCE || !row, 5000);
    await wait(400);
    const gd = gdSpec();
    if (gd && idx < 0 && tok === demoToken) await guiReset(gd);
  }

  function go(i) {
    i = Math.max(0, Math.min(STEPS.length - 1, i));
    idx = i;
    const st = STEPS[i];
    tabSwitched = false;
    if (st.tab) {
      const t = document.querySelector(`.tab[data-tab="${st.tab}"]`);
      if (t && !t.classList.contains('active')) { t.click(); tabSwitched = true; }
    }
    demoToken++; if (cur) cursorShow(false);
    anchor = null;
    if (st.enter) Promise.resolve().then(st.enter).catch(() => {});
    $('#gdCount').textContent = `${i + 1} / ${STEPS.length}`;
    $('#gdTitle').textContent = st.title;
    $('#gdBody').innerHTML = typeof st.body === 'function' ? st.body() : st.body;
    $('#gdBack').disabled = i === 0;
    $('#gdNext').textContent = i === STEPS.length - 1 ? 'Done' : 'Next';
    Array.from($('#gdDots').children).forEach((d, k) => d.classList.toggle('on', k === i));
    show(els.card, true);
    lastRect = '';
    place();
    $('#gdNext').focus({ preventScroll: true });
  }

  function vp() { return { vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight }; }
  function clip(r) {
    if (!r) return null;
    const { vw, vh } = vp();
    const x0 = Math.max(r.left, 0), y0 = Math.max(r.top, 0), x1 = Math.min(r.right, vw), y1 = Math.min(r.bottom, vh);
    return x1 - x0 > 4 && y1 - y0 > 4 ? { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 } : null;
  }
  function unionRect(...rs) {
    rs = rs.filter(Boolean);
    return rs.length ? { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)),
      right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) } : null;
  }
  function elRect(sel) {
    const t = document.querySelector(sel);
    return !t || t.hidden || t.offsetParent === null ? null : t.getBoundingClientRect();
  }
  function stripsRect() {
    const gd = document.getElementById('specFig'), fl = gd && gd._fullLayout;
    if (!fl || gd.offsetParent === null) return null;
    const box = gd.getBoundingClientRect();
    let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
    for (const k of Object.keys(fl)) {
      const m = /^yaxis(\d*)$/.exec(k);
      if (!m || k === 'yaxis5' || !fl[k] || !(fl[k]._length > 0)) continue;
      const xa = fl['xaxis' + m[1]];
      top = Math.min(top, fl[k]._offset); bottom = Math.max(bottom, fl[k]._offset + fl[k]._length);
      if (xa && xa._length > 0) { left = Math.min(left, xa._offset); right = Math.max(right, xa._offset + xa._length); }
    }
    if (!(bottom > top && right > left)) return null;
    return { left: box.left + left - 46, top: box.top + top, right: box.left + right, bottom: Math.min(box.bottom, box.top + bottom + 44) };
  }
  function targetRects(st) {
    const raw = typeof st.target === 'function' ? st.target() : st.target ? [elRect(st.target)] : [];
    return raw.map(clip).filter(Boolean);
  }
  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}` +
      `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  }

  function place() {
    if (idx < 0) return;
    const st = STEPS[idx], rs = targetRects(st), { vw, vh } = vp();
    const cw = els.card.offsetWidth, ch = els.card.offsetHeight;
    const an = st.near && st.near();
    const key = rs.map((r) => [r.left, r.top, r.width, r.height].map(Math.round).join(',')).join(';') + `|${vw}x${vh}|${cw}x${ch}` +
      (an ? `|${[an.left, an.top, an.right, an.bottom].map(Math.round).join(',')}` : '');
    if (key === lastRect) return;
    lastRect = key;
    const M = 12, PAD = 6;
    show(els.veil, !rs.length);
    show(els.shade, rs.length > 0);
    let x, y;
    if (!rs.length) {
      x = (vw - cw) / 2; y = Math.max(M, (vh - ch) / 2.4);
    } else {
      els.shade.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      els.shade.setAttribute('width', vw); els.shade.setAttribute('height', vh);
      const holes = rs.map((r) => roundRect(r.left - PAD, r.top - PAD, r.width + 2 * PAD, r.height + 2 * PAD, 10));
      els.shade.querySelector('.gd-dim').setAttribute('d', `M0 0H${vw}V${vh}H0Z` + holes.join(''));
      els.shade.querySelector('.gd-rings').innerHTML = holes.map((d) => `<path d="${d}"/>`).join('');
      const a = st.near ? st.near() : null;
      if (st.near && !a && els.card.style.left) return;
      const r = a || { left: Math.min(...rs.map((q) => q.left)), top: Math.min(...rs.map((q) => q.top)),
        right: Math.max(...rs.map((q) => q.right)), bottom: Math.max(...rs.map((q) => q.bottom)) };
      const cy = Math.min(Math.max(M, r.top), vh - ch - M), cx = Math.min(Math.max(M, r.left), vw - cw - M);
      const mx = Math.min(Math.max(M, (r.left + r.right) / 2 - cw / 2), vw - cw - M);
      const G = 14;
      const opts = a ? [
        [mx, r.top - G - ch, r.top - G - ch >= M],
        [mx, r.bottom + G, r.bottom + G + ch <= vh - M],
        [r.right + G, Math.min(Math.max(M, (r.top + r.bottom) / 2 - ch / 2), vh - ch - M), r.right + G + cw <= vw - M],
        [r.left - G - cw, Math.min(Math.max(M, (r.top + r.bottom) / 2 - ch / 2), vh - ch - M), r.left - G - cw >= M],
      ] : [
        [r.right + PAD + M, cy, r.right + PAD + M + cw <= vw - M],
        [r.left - PAD - M - cw, cy, r.left - PAD - M - cw >= M],
        [cx, r.bottom + PAD + M, r.bottom + PAD + M + ch <= vh - M],
        [cx, r.top - PAD - M - ch, r.top - PAD - M - ch >= M],
      ];
      const fit = opts.find((o) => o[2]);
      if (fit) { x = fit[0]; y = fit[1]; } else { x = Math.max(M, Math.min(r.right - cw - M, vw - cw - M)); y = Math.max(M, Math.min(r.bottom - ch - M, vh - ch - M)); }
    }
    els.card.style.left = `${Math.round(Math.max(M, Math.min(x, vw - cw - M)))}px`;
    els.card.style.top = `${Math.round(Math.max(M, Math.min(y, vh - ch - M)))}px`;
  }
  function loop() { place(); raf = idx >= 0 ? requestAnimationFrame(loop) : 0; }

  window.addEventListener('keydown', (e) => {
    if (idx < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (typing) return;
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); if (idx < STEPS.length - 1) go(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(idx - 1); }
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    const nav = $('nav.tabs');
    if (!nav) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'gdOpen';
    b.className = 'ghost small gd-open-btn';
    b.title = 'A short tour of the main tools';
    b.innerHTML = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25"/><path d="M6.4 6.3a1.7 1.7 0 1 1 2.4 1.6c-.5.2-.8.6-.8 1.1v.4M8 11.4v.1"/></svg>Guide';
    b.addEventListener('click', () => (idx >= 0 ? close() : open(0)));
    nav.appendChild(b);
    if (!storage((s) => s.getItem(SEEN_KEY))) {
      const t0 = Date.now();
      const wait = () => {
        if (idx >= 0) return;
        if ($('#specFig .main-svg') || Date.now() - t0 > 8000) open(0); else setTimeout(wait, 300);
      };
      setTimeout(wait, 600);
    }
  });

  window.DSS_GUIDE = { open, close, steps: STEPS };
})();
