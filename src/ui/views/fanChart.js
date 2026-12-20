import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans, previousOf, GHOST, pathNearQuantile } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V1: asset fan chart — 50% and 90% bands, median line, optional highlighted path.
 * The original site's "all cycles" spaghetti plot is kept only as an opt-in overlay
 * (deck v3, slide 4: 多線圖退為選項).
 */
export function createFanChart(root, highlight) {
  let vm = null;
  let prev = null; // previous setting's median, for the grey comparison line
  let highlighted = null;
  let showAll = false;
  let mode = 'focus'; // 'focus' = downside view (axis capped near the starting balance) | 'full'
  let picked = null; // {id, key, age} when the user clicked a quantile
  highlight.on((id) => { highlighted = id; if (!picked || picked.id !== id) picked = null; draw(); });
  highlight.onGroup(() => draw());

  function draw() {
    if (!vm) return;
    const f = vm.fan;
    const { svg, width, height, hintEl } = card(root, {
      eyebrow: vm.titles?.v1.eyebrow ?? '',
        title: vm.titles?.v1.title ?? 'V1　資產區間帶：各年齡的資產分布',
      hint: (showAll
        ? `深色帶 = 中間 50% 的路徑，淺色帶 = 中間 90%，粗線 = 中位數；細線 = 全部 ${f.paths.length.toLocaleString('en-US')} 條路徑，橘色 = 耗盡。`
        : `深色帶 = 中間 50% 的路徑，淺色帶 = 中間 90%，粗線 = 中位數。碰到 0 就是資金耗盡。${prev ? '灰色虛線 = 改設定之前的中位數。' : ''}`)
        + (f.accumulating ? `紫色區域是存錢期（${f.startAge}–${f.retireAge - 1} 歲每年存入），之後開始提領。` : '')
        + '中位數線是每個年齡的中位數，不是某一條真實的人生軌跡；點圖上任一處，會畫出最接近那個分位數的一條實際路徑。',
      height: 300,
    });
    const toggle = document.createElement('label');
    toggle.className = 'view-option';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = showAll;
    box.addEventListener('change', () => { showAll = box.checked; draw(); });
    toggle.append(box, ' 顯示所有路徑（原站的多線圖）');
    const modes = document.createElement('div');
    modes.className = 'view-modes';
    for (const [m, text] of [['focus', '放大下行風險'], ['full', '完整金額']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg';
      b.textContent = text;
      b.setAttribute('aria-pressed', String(mode === m));
      b.addEventListener('click', () => { mode = m; draw(); });
      modes.append(b);
    }
    hintEl.after(modes, toggle);
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
    const fullMax = d3.max(f.bands, (d) => d.p95) || 1;
    // downside view: the axis stops at twice the starting balance so the years near ruin are readable
    const focusMax = Math.max(f.savings * 2, f.firstWithdrawal * 6, 1);
    const capped = mode === 'focus' && fullMax > focusMax;
    const yMax = capped ? focusMax : fullMax;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]).clamp(true);

    shadeSpans(g, x, ih, { incomeAge: f.incomeAge, uplift: f.uplift, startAge: f.retireAge ?? f.startAge });
    if (f.accumulating) {
      // saving years: from today to the retirement day
      g.append('rect').attr('x', 0).attr('width', x(f.retireAge) - x(f.startAge)).attr('y', 0).attr('height', ih)
        .attr('fill', COLORS.goal).attr('opacity', 0.05);
      g.append('line').attr('x1', x(f.retireAge)).attr('x2', x(f.retireAge)).attr('y1', 0).attr('y2', ih)
        .attr('stroke', COLORS.goal).attr('stroke-width', 1.5);
      g.append('text').attr('x', x(f.startAge) + 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.goal).text('存錢期');
      g.append('text').attr('x', x(f.retireAge) + 4).attr('y', ih - 6).attr('font-size', 11).attr('fill', COLORS.goal).text(`${f.retireAge} 歲退休`);
    }
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    const area = (lo, hi) => d3.area().x((d) => x(d.age)).y0((d) => y(d[lo])).y1((d) => y(d[hi]));
    g.append('path').datum(f.bands).attr('fill', COLORS.blueLight).attr('d', area('p5', 'p95'));
    g.append('path').datum(f.bands).attr('fill', COLORS.blueMid).attr('d', area('p25', 'p75'));
    if (showAll) {
      const clipId = `v1-clip-${Math.random().toString(36).slice(2, 8)}`;
      svg.append('defs').append('clipPath').attr('id', clipId).append('rect').attr('width', iw).attr('height', ih + 1);
      const lines = g.append('g').attr('class', 'all-paths').attr('clip-path', `url(#${clipId})`).attr('fill', 'none');
      // survivors first, ruined paths on top so the failures stay visible
      const ordered = [...f.paths].sort((a, b) => (a.ruinAge ? 1 : 0) - (b.ruinAge ? 1 : 0));
      const opacity = f.paths.length > 300 ? 0.12 : 0.35;
      for (const p of ordered) {
        const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.max(0, v))]);
        lines.append('path').attr('d', d3.line()(pts))
          .attr('stroke', p.ruinAge ? COLORS.ruin : COLORS.ink)
          .attr('stroke-width', p.ruinAge ? 1.2 : 0.8)
          .attr('stroke-opacity', p.ruinAge ? 0.8 : opacity);
      }
    }
    if (prev) {
      const [lo, hi] = x.domain();
      const pts = prev.filter((d) => d.age >= lo && d.age <= hi);
      if (pts.length > 1) {
        const top = y.domain()[1];
        g.append('path').datum(pts).attr('fill', 'none').attr('stroke', GHOST).attr('stroke-width', 2).attr('stroke-dasharray', '5 4')
          .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(Math.min(d.p50, top))));
        const last = pts.at(-1);
        g.append('text').attr('x', x(last.age) - 4).attr('y', y(Math.min(last.p50, top)) - 6).attr('text-anchor', 'end')
          .attr('font-size', 11).attr('fill', GHOST).text('改之前');
      }
    }
    g.append('path').datum(f.bands).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2.5)
      .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(d.p50)));
    if (capped) {
      g.append('text').attr('x', iw).attr('y', 12).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.quiet)
        .text(`↑ 超過 ${vm.compact(y.domain()[1])} 的部分沒畫出（最高 P95 ${vm.compact(fullMax)}）`);
    }
    if (f.display === 'real') {
      const refs = [
        { v: f.savings, text: f.accumulating ? '退休時資產中位數' : '退休時資產' },
        { v: f.firstWithdrawal * 5, text: '約 5 年的提領' },
        { v: f.firstWithdrawal * 2, text: '約 2 年的提領' },
      ].filter((r) => r.v > 0 && r.v < y.domain()[1]);
      for (const r of refs) {
        g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(r.v)).attr('y2', y(r.v))
          .attr('stroke', r.text.startsWith('退休時資產') ? COLORS.ink : COLORS.ruin).attr('stroke-opacity', 0.45).attr('stroke-dasharray', '2 4');
        g.append('text').attr('x', 4).attr('y', y(r.v) - 3).attr('font-size', 10.5).attr('fill', COLORS.quiet).text(r.text);
      }
    }
    g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.ruin).attr('stroke-width', 1.5);
    g.append('text').attr('x', iw).attr('y', y(0) - 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.ruin).text('資金耗盡');

    const group = highlight.group;
    if (group) {
      // the paths brushed in V6 (at most 150 drawn, evenly spaced, so the chart stays readable)
      const members = f.paths.filter((p) => group.ids.has(p.id));
      const every = Math.max(1, Math.ceil(members.length / 150));
      const gg = g.append('g').attr('pointer-events', 'none');
      members.filter((_, i) => i % every === 0).forEach((p) => {
        const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.min(v, y.domain()[1]))]);
        gg.append('path').attr('d', d3.line()(pts)).attr('fill', 'none')
          .attr('stroke', p.ruinAge ? COLORS.ruin : COLORS.goal).attr('stroke-opacity', 0.35).attr('stroke-width', 1);
      });
      g.append('text').attr('x', 6).attr('y', 44).attr('font-size', 11.5).attr('fill', COLORS.goal)
        .text(`${group.label}${every > 1 ? `（畫出其中 ${Math.ceil(members.length / every)} 條）` : ''}`);
    }
    if (highlighted !== null && f.paths[highlighted]) {
      const p = f.paths[highlighted];
      const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.min(v, y.domain()[1]))]);
      g.append('path').attr('d', d3.line()(pts)).attr('fill', 'none').attr('stroke', p.ruinAge ? COLORS.ruin : COLORS.ink).attr('stroke-width', 2);
      g.append('text').attr('x', 6).attr('y', 28).attr('font-size', 12).attr('font-weight', 700).attr('fill', COLORS.ink)
        .text((picked && picked.id === highlighted ? `最接近 ${picked.age} 歲 ${picked.key.toUpperCase()} 的一條實際路徑` : p.startYear ? `${p.startYear} 年退休` : '選取的模擬路徑') + (p.ruinAge ? `，${p.ruinAge} 歲耗盡` : '，撐過全期'));
    }
    if (group || (highlighted !== null && f.paths[highlighted])) {
      // one tap to drop the brushed group or the picked path
      const btn = g.append('g').attr('class', 'clear-sel').attr('role', 'button').attr('tabindex', 0)
        .attr('transform', `translate(${iw - 74},${-4})`).style('cursor', 'pointer');
      btn.append('rect').attr('width', 74).attr('height', 22).attr('rx', 11).attr('fill', '#fff').attr('stroke', COLORS.axis);
      btn.append('text').attr('x', 37).attr('y', 15).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('fill', COLORS.ink).text('清除選取');
      const clear = () => { picked = null; highlight.setGroup(null); highlight.set(null); };
      btn.on('click', clear).on('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clear(); } });
    }
    if (f.checkAge) {
      g.append('line').attr('x1', x(f.checkAge)).attr('x2', x(f.checkAge)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-dasharray', '2 3');
    }

    ageAxis(g, x, ih);
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));

    // crosshair tooltip
    const cross = g.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.axis).attr('visibility', 'hidden');
    g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
      .on('mousemove', (e) => {
        const age = Math.round(x.invert(d3.pointer(e)[0]));
        const b = f.bands.find((d) => d.age === age);
        if (!b) return;
        cross.attr('x1', x(age)).attr('x2', x(age)).attr('visibility', 'visible');
        showTooltip(e, `<strong>${age} 歲</strong><br>中位數 ${vm.money(b.p50)}<br>50% 區間 ${vm.money(b.p25)} – ${vm.money(b.p75)}<br>90% 區間 ${vm.money(b.p5)} – ${vm.money(b.p95)}`);
      })
      .on('mouseleave', () => { cross.attr('visibility', 'hidden'); hideTooltip(); })
      .on('click', (e) => {
        const [mx, my] = d3.pointer(e);
        const age = Math.round(x.invert(mx));
        const b = f.bands.find((d) => d.age === age);
        if (!b) return;
        const v = y.invert(my);
        const key = ['p5', 'p25', 'p50', 'p75', 'p95'].reduce((a, k) => (Math.abs(b[k] - v) < Math.abs(b[a] - v) ? k : a), 'p50');
        const id = pathNearQuantile(f, age, key);
        if (id === null) return;
        picked = { id, key, age };
        highlight.set(id);
      });
  }

  const sameMedian = (a, b) => a.length === b.length && a.every((d, i) => d.age === b[i].age && d.p50 === b[i].p50);
  return {
    update(next) {
      const before = previousOf(vm, next, (v) => v.fan.bands);
      if (before && !sameMedian(before, next.fan.bands)) prev = before;
      else if (!before && vm !== next) prev = null;
      vm = next;
      draw();
    },
  };
}
