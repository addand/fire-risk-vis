import * as d3 from 'd3';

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

/** Card scaffolding: title, one-line reading hint, svg. */
export function card(root, { title, hint, height = 260, eyebrow = '' }) {
  root.innerHTML = '';
  if (eyebrow) {
    const e = document.createElement('div');
    e.className = 'eyebrow';
    e.textContent = eyebrow;
    root.append(e);
  }
  const h = document.createElement('h3');
  h.textContent = title;
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = hint;
  root.append(h, p);
  const width = () => Math.max(280, root.clientWidth - 32);
  const svg = d3.select(root).append('svg').attr('height', height).attr('role', 'img').attr('aria-label', title);
  return { svg, width, height, hintEl: p };
}

export function ageAxis(g, x, innerH) {
  g.append('g')
    .attr('class', 'axis')
    .attr('transform', `translate(0,${innerH})`)
    .call(d3.axisBottom(x).ticks(8).tickFormat((d) => `${d}`))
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
 * vertical: mark at the bottom of a y axis at (0, ih); otherwise at the left
 * end of an x axis at (0, y0).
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
