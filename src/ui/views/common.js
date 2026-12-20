import * as d3 from 'd3';
import { helpBadge } from '../tooltip.js';

export const COLORS = {
  ink: '#1f2328',
  quiet: '#5b6470',
  grid: '#e6e8eb',
  axis: '#8a929c',
  blue: '#2563a8',
  blueMid: '#9dbde0',
  blueLight: '#d6e4f3',
  ruin: '#d9480f',
  goal: '#6b4fbb',
  survive: '#b8bec6',
  shade: '#f1f3f5',
};

export const MARGIN = { top: 16, right: 24, bottom: 36, left: 64 };

/**
 * Card scaffolding: eyebrow, title (with optional "?" details badge so hints
 * stay one crisp line), short reading hint, and chart stage (SVG + optional Canvas).
 */
export function card(root, { title, hint = '', details = '', height = 260, eyebrow = '', hybridCanvas = false }) {
  root.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'card-head';
  if (eyebrow) {
    const e = document.createElement('div');
    e.className = 'eyebrow';
    e.textContent = eyebrow;
    head.append(e);
  }
  const titleRow = document.createElement('div');
  titleRow.className = 'card-title-row';
  const h = document.createElement('h3');
  h.textContent = title;
  titleRow.append(h);
  if (details) titleRow.append(helpBadge(details));
  head.append(titleRow);
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = hint;
  root.append(head, p);

  const width = () => Math.max(260, root.clientWidth - 32);
  let canvas = null;
  let stage = root;
  if (hybridCanvas) {
    stage = document.createElement('div');
    stage.className = 'chart-stage';
    stage.style.height = `${height}px`;
    canvas = document.createElement('canvas');
    canvas.className = 'chart-canvas';
    stage.append(canvas);
    root.append(stage);
  }
  const svg = d3.select(stage).append('svg')
    .attr('class', hybridCanvas ? 'chart-svg-overlay' : null)
    .attr('height', height)
    .attr('role', 'img')
    .attr('aria-label', title);
  return { svg, canvas, stage, width, height, hintEl: p, headEl: head };
}

/** Configure a Retina/HiDPI canvas aligned to exact CSS pixel dimensions. */
export function sizeHiDpiCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

/**
 * 10×10 natural-frequency Icon Array (Waffle): out of 100 simulated futures,
 * `failOutOf100` run out of money (orange) vs survivors (blue). A subtle purple
 * bracket marks the user's allowable failure threshold.
 */
export function createIconArray({ failOutOf100, targetFailOutOf100 = 5, cell = 9, gap = 2 }) {
  const cols = 10;
  const rows = 10;
  const size = cols * cell + (cols - 1) * gap;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'icon-array');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `100 個模擬未來中，約 ${failOutOf100} 個錢先用完，${100 - failOutOf100} 個撐過全期`);
  const ruined = Math.max(0, Math.min(100, Math.round(failOutOf100)));
  const tol = Math.max(0, Math.min(100, Math.round(targetFailOutOf100)));
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', String(c * (cell + gap)));
    rect.setAttribute('y', String(r * (cell + gap)));
    rect.setAttribute('width', String(cell));
    rect.setAttribute('height', String(cell));
    rect.setAttribute('rx', '2');
    const isFail = i < ruined;
    rect.setAttribute('fill', isFail ? COLORS.ruin : COLORS.blueLight);
    if (!isFail && i < tol) {
      rect.setAttribute('stroke', COLORS.goal);
      rect.setAttribute('stroke-width', '1');
    } else if (isFail && i >= tol) {
      rect.setAttribute('fill', '#c2410c');
    }
    svg.append(rect);
  }
  return svg;
}

export function ageAxis(g, x, innerH) {
  g.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${innerH})`)
    .call(d3.axisBottom(x).ticks(7).tickFormat((d) => `${d}`))
    .call((s) => s.append('text').attr('x', x.range()[1]).attr('y', 30).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('年齡'));
}

export function shadeSpans(g, x, innerH, { incomeAge, uplift, startAge }) {
  if (incomeAge !== null && incomeAge !== undefined && incomeAge > startAge) {
    g.append('rect').attr('x', x(startAge)).attr('width', Math.max(0, x(Math.min(incomeAge, x.domain()[1])) - x(startAge)))
      .attr('y', 0).attr('height', innerH).attr('fill', COLORS.shade);
    if (incomeAge <= x.domain()[1]) {
      g.append('line').attr('x1', x(incomeAge)).attr('x2', x(incomeAge)).attr('y1', 0).attr('y2', innerH)
        .attr('stroke', COLORS.axis).attr('stroke-dasharray', '3 3');
      g.append('text').attr('x', x(incomeAge) + 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.quiet).text(`${incomeAge} 歲起領年金`);
      g.append('text').attr('x', x(startAge) + 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.quiet).text('過渡期');
    }
  }
  if (uplift?.length) {
    const [lo, hi] = x.domain();
    uplift.forEach((t, i) => {
      const a = Math.max(t.age, lo);
      const b = Math.min(uplift[i + 1]?.age ?? hi, hi);
      if (b <= a) return;
      g.append('rect').attr('x', x(a)).attr('width', x(b) - x(a)).attr('y', 0).attr('height', innerH)
        .attr('fill', COLORS.ruin).attr('opacity', 0.04 * (i + 1));
      g.append('text').attr('x', x(a) + 4).attr('y', innerH - 6).attr('font-size', 11).attr('fill', COLORS.quiet).text(`支出 +${t.pct}%`);
    });
  }
}

/**
 * "Before" comparison for V1/V4: keep the previous result only when the new
 * one is drawn on the same footing (same data set and money display), so a
 * grey line shows what the last change did.
 */
export function previousOf(prevVm, nextVm, pick) {
  if (!prevVm || prevVm === nextVm) return null;
  if (prevVm.dataset?.id !== nextVm.dataset?.id || prevVm.inputs?.display !== nextVm.inputs?.display) return null;
  return pick(prevVm);
}

export const GHOST = '#9aa1ab';

/**
 * The simulated path whose value at `age` is closest to the band's quantile
 * `key` (p5…p95): the median line is a statistic per age, not a path anyone
 * lives, so a click on it shows a real path that passes near it.
 */
export function pathNearQuantile(fan, age, key) {
  const t = age - fan.startAge;
  const band = fan.bands[t];
  if (!band) return null;
  const target = band[key];
  let best = null;
  let bestD = Infinity;
  for (const p of fan.paths) {
    const d = Math.abs(p.values[t] - target);
    if (d < bestD) { bestD = d; best = p.id; }
  }
  return best;
}

/** Small segmented control for a card: [[value, label], …]. */
export function segmented(options, current, onPick, label = '') {
  const wrap = document.createElement('span');
  wrap.className = 'view-modes';
  if (label) wrap.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg';
    b.textContent = text;
    b.setAttribute('aria-pressed', String(current === value));
    b.addEventListener('click', () => onPick(value));
    wrap.append(b);
  }
  return wrap;
}

/** Placeholder while the second computation step runs (keeps the old drawing, dimmed). */
export function markStale(root, stale) {
  root.classList.toggle('stale', stale);
  if (stale && !root.hasChildNodes()) root.innerHTML = '<p class="hint">計算中…</p>';
}

/**
 * Axis-break mark (≈) where a percentage axis does not start at 0, so a
 * steep-looking slope is not read as a bigger change than it is.
 */
export function axisBreak(g, { vertical = true, at, label = '' }) {
  const m = g.append('g').attr('class', 'axis-break').attr('pointer-events', 'none');
  const path = 'M-6,3 L-2,-3 L2,3 L6,-3';
  if (vertical) {
    m.attr('transform', `translate(0,${at - 6})`);
    m.append('rect').attr('x', -7).attr('y', -6).attr('width', 14).attr('height', 9).attr('fill', '#fff');
    m.append('path').attr('d', path).attr('fill', 'none').attr('stroke', COLORS.ink).attr('stroke-width', 1.2);
    if (label) m.append('text').attr('x', 8).attr('y', 4).attr('font-size', 10.5).attr('fill', COLORS.quiet).text(label);
  } else {
    m.attr('transform', `translate(6,${at}) rotate(90)`);
    m.append('rect').attr('x', -7).attr('y', -6).attr('width', 14).attr('height', 9).attr('fill', '#fff');
    m.append('path').attr('d', path).attr('fill', 'none').attr('stroke', COLORS.ink).attr('stroke-width', 1.2);
  }
  return m;
}

/**
 * Hide X-axis tick labels that would collide horizontally with the previous
 * visible label. Uses SVG glyph metrics when available and falls back to a
 * conservative character-width estimate in headless/test environments.
 */
export function pruneOverlappingTicks(axisG, minGap = 8) {
  let lastRight = -Infinity;
  axisG.selectAll('.tick').each(function () {
    const tick = d3.select(this);
    const texts = tick.selectAll('text');
    if (texts.empty()) return;
    const match = /translate\(\s*([-\d.]+)/.exec(tick.attr('transform') || '');
    const cx = match ? Number(match[1]) : 0;
    let maxW = 0;
    let anchor = 'middle';
    texts.each(function () {
      const node = this;
      const str = node.textContent || '';
      const est = [...str].reduce((s, ch) => s + (ch.charCodeAt(0) > 127 ? 11 : 6.5), 0);
      const measured = typeof node.getComputedTextLength === 'function' ? node.getComputedTextLength() : 0;
      const w = measured > 0 ? measured : est;
      if (w > maxW) {
        maxW = w;
        anchor = node.getAttribute('text-anchor') || 'middle';
      }
    });
    const left = anchor === 'start' ? cx : anchor === 'end' ? cx - maxW : cx - maxW / 2;
    const right = left + maxW;
    if (left < lastRight + minGap) {
      texts.style('display', 'none');
    } else {
      lastRight = right;
    }
  });
}
