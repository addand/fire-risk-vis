import * as d3 from 'd3';
import { card, COLORS, MARGIN } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V6: sequence-of-returns risk — first-10-year real return vs terminal balance. */
export function createSequenceRisk(root, highlight) {
  let dots = null;
  let clearBrush = null;
  highlight.onGroup((sel) => {
    if (dots) dots.attr('opacity', (p) => (!sel || sel.ids.has(p.id) ? 1 : 0.25));
    if (!sel && clearBrush) clearBrush();
  });
  highlight.on((id) => {
    if (!dots) return;
    dots.attr('stroke', (p) => (p.id === id ? COLORS.ink : 'none')).attr('stroke-width', 2)
      .filter((p) => p.id === id).raise();
  });
  return {
    update(vm) {
      const pts = vm.sequenceRisk.points;
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v6.eyebrow ?? '',
        title: vm.titles?.v6.title ?? 'V6　報酬順序風險：退休頭 10 年的報酬決定結局',
        hint: `${vm.sequenceRisk.hint ?? ''}在空白處左右拖曳，可以選出一群路徑，上方的資產區間帶和耗盡比例圖會一起顯示這一群。`,
        height: 300,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom - 6;
      const ruinBand = 28;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.earlyReturn)).nice().range([0, iw]);
      // cap at the 98th percentile so a few extreme paths don't flatten the rest; they sit on the top edge
      const yCap = d3.quantile(pts.map((p) => p.terminal).sort(d3.ascending), 0.98) || 1;
      const y = d3.scaleLinear().domain([0, yCap]).nice().range([ih - ruinBand, 0]).clamp(true);
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
      g.append('rect').attr('x', 0).attr('y', ih - ruinBand + 6).attr('width', iw).attr('height', ruinBand - 6).attr('fill', COLORS.ruin).attr('opacity', 0.07);
      g.append('text').attr('x', iw - 4).attr('y', ih - 6).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.ruin).text('耗盡');
      if (x.domain()[0] < 0) {
        g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.axis).attr('stroke-dasharray', '3 3');
      }
      // brush along the x axis: pick the paths with a given early return, see them in V1 and V3
      const brushG = g.append('g').attr('class', 'brush');
      const brush = d3.brushX().extent([[0, 0], [iw, ih]]).on('end', (e) => {
        if (!e.sourceEvent) return;
        if (!e.selection) { highlight.setGroup(null); return; }
        const [a, b] = e.selection.map(x.invert);
        const ids = new Set(pts.filter((p) => p.earlyReturn >= a && p.earlyReturn <= b).map((p) => p.id));
        if (!ids.size) { highlight.setGroup(null); return; }
        const sel = pts.filter((p) => ids.has(p.id));
        const ruined = sel.filter((p) => p.ruined).length;
        highlight.setGroup({
          ids,
          label: `選取頭 10 年年化 ${(a * 100).toFixed(1)}%～${(b * 100).toFixed(1)}% 的 ${ids.size.toLocaleString('en-US')} 條，${ruined === 0 ? '沒有一條用完錢' : `${((ruined / ids.size) * 100).toFixed(0)}% 用完錢`}`,
        });
      });
      brushG.call(brush);
      clearBrush = () => brushG.call(brush.move, null);
      brushG.select('.selection').attr('fill', COLORS.goal).attr('fill-opacity', 0.12).attr('stroke', COLORS.goal);
      const jitter = d3.randomLcg(42);
      const r = pts.length > 500 ? 2.5 : 4;
      dots = g.selectAll('circle').data(pts).join('circle')
        .attr('cx', (p) => x(p.earlyReturn))
        .attr('cy', (p) => (p.ruined ? ih - ruinBand + 10 + jitter() * (ruinBand - 14) : y(p.terminal)))
        .attr('r', r)
        .attr('fill', (p) => (p.ruined ? COLORS.ruin : COLORS.blue))
        .attr('fill-opacity', pts.length > 500 ? 0.5 : 0.8)
        .on('mouseenter', (e, p) => {
          highlight.set(p.id);
          showTooltip(e, `${p.startYear ? `${p.startYear} 年退休<br>` : ''}頭 10 年年化實質報酬 ${(p.earlyReturn * 100).toFixed(1)}%<br>${p.ruined ? '資金耗盡' : `期末資產 ${vm.money(p.terminal)}`}`);
        })
        .on('mouseleave', () => { highlight.set(null); hideTooltip(); });
      const sel = highlight.group;
      if (sel) dots.attr('opacity', (p) => (sel.ids.has(p.id) ? 1 : 0.25));
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('.0%')))
        .call((s) => s.append('text').attr('x', iw).attr('y', 32).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('退休後前 10 年的年化實質報酬'));
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));
    },
  };
}
