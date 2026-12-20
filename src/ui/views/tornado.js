import * as d3 from 'd3';
import { card, COLORS, MARGIN, markStale, pruneOverlappingTicks } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V9: sensitivity (tornado). Each row moves one assumption to a lower and a
 * higher setting and shows the success rate at today's spending. Rows are
 * sorted by how much they move it; "你能決定" marks what the person chooses.
 */
export function createTornado(root) {
  return {
    update(vm) {
      const t = vm.explore?.tornado;
      markStale(root, !vm.explore);
      if (root.offsetParent === null) return;
      if (vm.explore && !t) {
        card(root, { eyebrow: '敏感度分析', title: '這個設定下算不出敏感度', hint: '常見原因是歷史資料不夠長：可改用區塊拔靴或縮短規劃年齡。' });
        return;
      }
      if (!t) return;
      const narrow = root.clientWidth < 480;
      // on a phone the factor name goes on its own line above the bar, so the bars get the full width
      const rowH = narrow ? 46 : 30;
      const { svg, width } = card(root, {
        eyebrow: '敏感度分析',
        title: t.conclusion,
        hint: `中線 = 目前成功率 ${(t.base * 100).toFixed(1)}%，條越長影響越大；藍色標記為你能主動決定的槓桿。`,
        details: '單因子敏感度（Tornado chart）：每一列只變動一個假設至較不利（左橘）與較有利（右藍）水準，其餘固定不變，依對成功率的總擺幅由大到小排序。',
        height: MARGIN.top + t.factors.length * rowH + 40,
      });
      const W = width();
      svg.attr('width', W);
      const labelW = narrow ? 56 : Math.min(170, W * 0.34);
      const iw = W - labelW - MARGIN.right - 8;
      const g = svg.append('g').attr('transform', `translate(${labelW},${MARGIN.top})`);
      const lo = d3.min(t.factors, (f) => Math.min(f.low.rate, f.high.rate, t.base));
      const hi = d3.max(t.factors, (f) => Math.max(f.low.rate, f.high.rate, t.base));
      const x = d3.scaleLinear().domain([Math.max(0, lo - 0.03), Math.min(1, hi + 0.03)]).nice().range([0, iw]);
      const y = d3.scaleBand().domain(t.factors.map((f) => f.id)).range([0, t.factors.length * rowH]).paddingInner(narrow ? 0.05 : 0.3).paddingOuter(narrow ? 0 : 0.3);
      const barY = narrow ? 18 : 0;
      const barH = narrow ? 16 : y.bandwidth();
      const xTicks = Math.max(3, Math.min(5, Math.floor(iw / 52)));
      g.append('g').attr('class', 'grid').attr('transform', `translate(0,${t.factors.length * rowH})`)
        .call(d3.axisBottom(x).ticks(xTicks).tickSize(-t.factors.length * rowH).tickFormat(''));
      const rows = g.selectAll('g.row').data(t.factors).join('g').attr('class', 'row').attr('transform', (f) => `translate(0,${y(f.id) + barY})`)
        .on('mouseenter', (e, f) => showTooltip(e, `${f.label}<br>${f.lowText}<br>${f.highText}`))
        .on('mouseleave', hideTooltip);
      // unfavourable side (orange) and favourable side (blue) of the base line
      rows.append('rect').attr('x', (f) => x(Math.min(f.low.rate, t.base))).attr('width', (f) => Math.abs(x(t.base) - x(f.low.rate)))
        .attr('height', barH).attr('fill', COLORS.ruin).attr('opacity', 0.75);
      rows.append('rect').attr('x', (f) => x(Math.min(f.high.rate, t.base))).attr('width', (f) => Math.abs(x(f.high.rate) - x(t.base)))
        .attr('height', barH).attr('fill', COLORS.blue).attr('opacity', 0.75);
      rows.append('text').attr('x', (f) => x(Math.min(f.low.rate, f.high.rate)) - 4).attr('y', barH / 2 + 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.quiet)
        .text((f) => (f.low.rate <= f.high.rate ? f.low.label : f.high.label));
      rows.append('text').attr('x', (f) => x(Math.max(f.low.rate, f.high.rate)) + 4).attr('y', barH / 2 + 4).attr('font-size', 11).attr('fill', COLORS.quiet)
        .text((f) => (f.low.rate <= f.high.rate ? f.high.label : f.low.label));
      const labels = svg.append('g').attr('transform', `translate(0,${MARGIN.top})`);
      t.factors.forEach((f) => {
        if (narrow) {
          const ty = y(f.id) + 12;
          const name = labels.append('text').attr('x', 4).attr('y', ty).attr('font-size', 12.5).attr('fill', COLORS.ink).text(f.label);
          if (f.controllable) name.append('tspan').attr('fill', COLORS.blue).attr('font-size', 10.5).text('　你能決定');
          return;
        }
        const ty = y(f.id) + y.bandwidth() / 2 + 4;
        labels.append('text').attr('x', 4).attr('y', ty).attr('font-size', 12.5).attr('fill', COLORS.ink).text(f.label);
        if (f.controllable) labels.append('text').attr('x', 4).attr('y', ty + 13).attr('font-size', 10.5).attr('fill', COLORS.blue).text('你能決定');
      });
      g.append('line').attr('x1', x(t.base)).attr('x2', x(t.base)).attr('y1', -4).attr('y2', t.factors.length * rowH).attr('stroke', COLORS.ink).attr('stroke-width', 1.5);
      const xAxis = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${t.factors.length * rowH})`)
        .call(d3.axisBottom(x).ticks(xTicks).tickFormat(d3.format('.0%')));
      pruneOverlappingTicks(xAxis, 8);
      xAxis.append('text').attr('x', iw).attr('y', 30).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('照目前支出的成功率');
    },
  };
}
