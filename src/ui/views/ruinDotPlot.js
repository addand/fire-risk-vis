import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V2: quantile dot plot of ruin ages (50 dots, each 2% of paths). */
export function createRuinDots(root, highlight) {
  return {
    update(vm) {
      const d = vm.dots;
      const { svg, width, height } = card(root, {
        title: 'V2　耗盡年齡：失敗通常在幾歲發生？',
        hint: d.perCycle
          ? `每個點代表 1 個歷史循環（共 ${d.dots.length} 個；循環少，不做分位數）。橘點堆在耗盡年齡，灰點是撐過全期的循環。`
          : `每個點代表 ${Math.round(d.perDot * 100)}% 的模擬。橘點堆在耗盡年齡，灰點是撐過全期的路徑。`,
        height: 200,
      });
      const W = width();
      svg.attr('width', W);
      const extra = 50; // room for the "撐過" column
      const iw = W - MARGIN.left - MARGIN.right - extra;
      const ih = height - MARGIN.top - MARGIN.bottom;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain([d.startAge, d.endAge]).range([0, iw]);
      const r = Math.max(3, Math.min(6, iw / (d.endAge - d.startAge) / 2.4));
      const stacks = new Map();
      const placed = d.dots.map((dot) => {
        const key = dot.ruinAge ?? 'survive';
        const k = stacks.get(key) ?? 0;
        stacks.set(key, k + 1);
        return { ...dot, k };
      });
      const survivorsX = iw + extra / 2;
      const perCol = Math.max(1, Math.floor(ih / (2 * r + 1)));
      g.selectAll('circle').data(placed).join('circle')
        .attr('r', r)
        .attr('cx', (p) => (p.ruinAge === null ? survivorsX + (Math.floor(p.k / perCol) - 1) * (2 * r + 1) : x(p.ruinAge)))
        .attr('cy', (p) => ih - r - (p.ruinAge === null ? p.k % perCol : p.k) * (2 * r + 1))
        .attr('fill', (p) => (p.ruinAge === null ? COLORS.survive : COLORS.ruin))
        .attr('stroke', '#fff').attr('stroke-width', 1)
        .style('cursor', 'pointer')
        .on('mouseenter', (e, p) => {
          highlight.set(p.pathIndex);
          showTooltip(e, p.ruinAge === null ? '撐過全期' : `${p.ruinAge} 歲耗盡`);
        })
        .on('mouseleave', () => { highlight.set(null); hideTooltip(); });
      if (d.medianRuinAge !== null) {
        g.append('line').attr('x1', x(d.medianRuinAge)).attr('x2', x(d.medianRuinAge)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-width', 1.5);
        g.append('text').attr('x', x(d.medianRuinAge) + 4).attr('y', 10).attr('font-size', 11).attr('fill', COLORS.ink).text(`失敗者中位耗盡年齡 ${d.medianRuinAge} 歲`);
      }
      g.append('text').attr('x', survivorsX).attr('y', ih + 18).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', COLORS.quiet).text('撐過');
      ageAxis(g, x, ih);
    },
  };
}
