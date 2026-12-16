import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans, previousOf, GHOST } from './common.js';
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
  highlight.on((id) => { highlighted = id; draw(); });

  function draw() {
    if (!vm) return;
    const f = vm.fan;
    const { svg, width, height, hintEl } = card(root, {
      eyebrow: vm.titles?.v1.eyebrow ?? '',
        title: vm.titles?.v1.title ?? 'V1　資產區間帶：各年齡的資產分布',
      hint: showAll
        ? `深色帶 = 中間 50% 的路徑，淺色帶 = 中間 90%，粗線 = 中位數；細線 = 全部 ${f.paths.length.toLocaleString('en-US')} 條路徑，橘色 = 耗盡。`
        : `深色帶 = 中間 50% 的路徑，淺色帶 = 中間 90%，粗線 = 中位數。碰到 0 就是資金耗盡。${prev ? '灰色虛線 = 改設定之前的中位數。' : ''}`,
      height: 300,
    });
    const toggle = document.createElement('label');
    toggle.className = 'view-option';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = showAll;
    box.addEventListener('change', () => { showAll = box.checked; draw(); });
    toggle.append(box, ' 顯示所有路徑（原站的多線圖）');
    hintEl.after(toggle);
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
    const yMax = d3.max(f.bands, (d) => d.p95) || 1;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]);

    shadeSpans(g, x, ih, { incomeAge: f.incomeAge, uplift: f.uplift, startAge: f.startAge });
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
    g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.ruin).attr('stroke-width', 1.5);
    g.append('text').attr('x', iw).attr('y', y(0) - 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.ruin).text('資金耗盡');

    if (highlighted !== null && f.paths[highlighted]) {
      const p = f.paths[highlighted];
      const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.min(v, y.domain()[1]))]);
      g.append('path').attr('d', d3.line()(pts)).attr('fill', 'none').attr('stroke', p.ruinAge ? COLORS.ruin : COLORS.ink).attr('stroke-width', 2);
      g.append('text').attr('x', 6).attr('y', 28).attr('font-size', 12).attr('font-weight', 700).attr('fill', COLORS.ink)
        .text(p.startYear ? `${p.startYear} 年退休${p.ruinAge ? `，${p.ruinAge} 歲耗盡` : '，撐過全期'}` : '選取的模擬路徑');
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
      .on('mouseleave', () => { cross.attr('visibility', 'hidden'); hideTooltip(); });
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
