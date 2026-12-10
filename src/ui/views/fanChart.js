import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V1: asset fan chart — 50% and 90% bands, median line, optional highlighted path. */
export function createFanChart(root, highlight) {
  let vm = null;
  let highlighted = null;
  highlight.on((id) => { highlighted = id; draw(); });

  function draw() {
    if (!vm) return;
    const f = vm.fan;
    const { svg, width, height } = card(root, {
      title: 'V1　資產區間帶：各年齡的資產分布',
      hint: '深色帶 = 中間 50% 的路徑，淺色帶 = 中間 90%，粗線 = 中位數。碰到 0 就是資金耗盡。',
      height: 300,
    });
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
    const yMax = d3.max(f.bands, (d) => d.p95) || 1;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]);

    shadeSpans(g, x, ih, { incomeAge: f.incomeAge, ltc: f.ltc, startAge: f.startAge });
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    const area = (lo, hi) => d3.area().x((d) => x(d.age)).y0((d) => y(d[lo])).y1((d) => y(d[hi]));
    g.append('path').datum(f.bands).attr('fill', COLORS.blueLight).attr('d', area('p5', 'p95'));
    g.append('path').datum(f.bands).attr('fill', COLORS.blueMid).attr('d', area('p25', 'p75'));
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

  return { update(next) { vm = next; draw(); } };
}
