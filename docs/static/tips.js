(function () {
  'use strict';

  const label = (id) => () => { const e = document.getElementById(id); return e && e.closest('label'); };
  const TIPS = [
    ['.tab[data-tab="spectra"]', 'Spectra of the selected source.'],
    ['.tab[data-tab="detector"]', 'Detector images.'],
    ['.tab[data-tab="observation"]', 'Simulation parameters.'],
    ['#statsBar', 'Sources by number of detected lines.'],
    ['#csvLink', 'Source catalog (CSV).'],
    ['#specViewSeg button[data-v="data"]', 'Rectified 2D spectra (S/N).'],
    ['#specViewSeg button[data-v="lines"]', 'Detected lines, color-coded by flux.'],
    [label('tglMask'), 'Mask lines of other sources.'],
    [label('tglUndet'), 'Expected positions of undetected lines.'],
    [label('maxSigma'), 'Color scale limit (\u03c3).'],
    ['#cfgButtons button', 'Grating/filter.'],
    ['#detViewSeg button[data-v="data"]', 'Detector images.'],
    ['#detViewSeg button[data-v="lines"]', 'Detected lines, color-coded by flux.'],
    ['#detRedSeg button[data-v="original"]', 'Simulated exposure.'],
    ['#detRedSeg button[data-v="reduced"]', 'Continuum and background subtracted spectra using median filters.'],
  ];
  const NO_TITLE = ['#detRedSeg'];

  function attach() {
    for (const [what, text] of TIPS) {
      const found = typeof what === 'function' ? [what()] : Array.from(document.querySelectorAll(what));
      for (const el of found) {
        if (!el) continue;
        el.dataset.tip = text;
        el.removeAttribute('title');
      }
    }
    for (const sel of NO_TITLE) { const el = document.querySelector(sel); if (el) el.removeAttribute('title'); }
  }

  let bubble = null, cur = null, timer = 0;
  function bubbleEl() {
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'tipbubble';
      bubble.setAttribute('role', 'tooltip');
      bubble.hidden = true;
      document.body.appendChild(bubble);
    }
    return bubble;
  }
  function show(el) {
    const b = bubbleEl();
    b.textContent = el.dataset.tip;
    b.hidden = false;
    const r = el.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const bw = b.offsetWidth, bh = b.offsetHeight, G = 8;
    let y = r.bottom + G;
    if (y + bh > vh - 4) y = r.top - G - bh;
    const x = Math.min(Math.max(4, r.left + r.width / 2 - bw / 2), vw - bw - 4);
    b.style.left = `${Math.round(x)}px`;
    b.style.top = `${Math.round(Math.max(4, y))}px`;
  }
  function hide() {
    clearTimeout(timer);
    cur = null;
    if (bubble) bubble.hidden = true;
  }

  document.addEventListener('mouseover', (e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (el === cur) return;
    hide();
    if (!el) return;
    cur = el;
    timer = setTimeout(() => { if (cur === el && document.contains(el)) show(el); }, 250);
  });
  document.addEventListener('mouseout', (e) => { if (cur && !cur.contains(e.relatedTarget)) hide(); });
  for (const t of ['mousedown', 'keydown', 'wheel']) document.addEventListener(t, hide, true);
  window.addEventListener('scroll', hide, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach);
  else attach();
})();
