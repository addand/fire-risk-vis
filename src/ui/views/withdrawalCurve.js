import * as d3 from 'd3';
import { card, COLORS, MARGIN, previousOf, GHOST, axisBreak } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V4: success rate vs withdrawal rate, with goal line and the max feasible spending. */
export function createWithdrawalCurve(root) {
  let last = null;
  let prev = null; // previous setting's curve, for the grey comparison line
  const same = (a, b) => a.length === b.length && a.every((p, i) => p.spending === b[i].spending && p.successRate === b[i].successRate);
  return {
    update(vm) {
      const before = previousOf(last, vm, (v) => v.curve.points);
      if (before && !same(before, vm.curve.points)) prev = before;
      else if (!before && last !== vm) prev = null;
      last = vm;
      const c = vm.curve;
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v4.eyebrow ?? '',
        title: vm.titles?.v4.title ?? 'V4　提領率與成功率：每年最多能花多少？',
        hint: `橫軸是基本支出率（每年基本支出 ÷ ${c.basisLabel ?? "退休時資產"}），不含保費與老年加成。曲線跌破紫色目標線的位置，就是在你的風險偏好下最高可行的基本支出。實心點是目前設定。橫軸範圍跟著答案調整。${prev ? '灰色虛線 = 改設定之前的曲線。' : ''}${c.maxSpending <= 0 ? '目前的設定下，就算完全不花也達不到目標。' : ''}縱軸不從 0 開始，是為了看清楚目標附近的變化。`,
        height: 280,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom - 10;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain(d3.extent(c.points, (p) => p.rate)).range([0, iw]);
      const yMin = Math.min(0.5, d3.min(c.points, (p) => p.successRate), c.noIncomePoints ? d3.min(c.noIncomePoints, (p) => p.successRate) : 1);
      const y = d3.scaleLinear().domain([Math.floor(yMin * 10) / 10, 1]).range([ih, 0]);
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));

      if (c.points[0].interval) {
        g.append('path').datum(c.points).attr('fill', COLORS.blueLight)
          .attr('d', d3.area().x((p) => x(p.rate)).y0((p) => y(p.interval[0])).y1((p) => y(p.interval[1])));
      }
      if (c.noIncomePoints) {
        g.append('path').datum(c.noIncomePoints).attr('fill', 'none').attr('stroke', COLORS.survive).attr('stroke-width', 2)
          .attr('d', d3.line().x((p) => x(p.rate)).y((p) => y(p.successRate)));
        const last = c.noIncomePoints.at(-1);
        g.append('text').attr('x', x(last.rate)).attr('y', y(last.successRate) + 14).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.quiet).text('沒有年金');
      }
      if (prev) {
        // the x axis is the withdrawal rate of today's savings; place the old curve by its spending
        const savings = vm.basis ?? vm.inputs.savings;
        const [lo, hi] = x.domain();
        const [yLo] = y.domain();
        const pts = prev.map((p) => ({ rate: p.spending / savings, s: Math.max(yLo, p.successRate) })).filter((p) => p.rate >= lo && p.rate <= hi);
        if (pts.length > 1) {
          g.append('path').datum(pts).attr('fill', 'none').attr('stroke', GHOST).attr('stroke-width', 2).attr('stroke-dasharray', '5 4')
            .attr('d', d3.line().x((p) => x(p.rate)).y((p) => y(p.s)));
          const mid = pts[Math.floor(pts.length / 3)];
          g.append('text').attr('x', x(mid.rate) + 4).attr('y', y(mid.s) - 6).attr('font-size', 11).attr('fill', GHOST).text('改之前');
        }
      }
      g.append('path').datum(c.points).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2)
        .attr('d', d3.line().x((p) => x(p.rate)).y((p) => y(p.successRate)));
      g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(c.target)).attr('y2', y(c.target))
        .attr('stroke', COLORS.goal).attr('stroke-dasharray', '6 4').attr('stroke-width', 1.5);
      g.append('text').attr('x', 4).attr('y', y(c.target) - 5).attr('font-size', 11).attr('fill', COLORS.goal).text(`目標 ${Math.round(c.target * 100)}%`);

      if (c.maxRate >= x.domain()[0] && c.maxRate <= x.domain()[1]) {
        g.append('line').attr('x1', x(c.maxRate)).attr('x2', x(c.maxRate)).attr('y1', y(c.target)).attr('y2', ih).attr('stroke', COLORS.goal).attr('stroke-width', 1.5);
        g.append('text').attr('x', x(c.maxRate) + 5).attr('y', ih - 6).attr('font-size', 12).attr('font-weight', 700).attr('fill', COLORS.ink)
          .text(`最高可行 ${vm.money(c.maxSpending)}（${(c.maxRate * 100).toFixed(2)}%）`);
      }
      const cur = c.points.reduce((a, b) => (Math.abs(b.rate - c.currentRate) < Math.abs(a.rate - c.currentRate) ? b : a));
      if (c.currentRate >= x.domain()[0] && c.currentRate <= x.domain()[1]) {
        g.append('circle').attr('cx', x(c.currentRate)).attr('cy', y(cur.successRate)).attr('r', 6)
          .attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2);
      }
      const savings = vm.basis ?? vm.inputs.savings;
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
        .call(d3.axisBottom(x).ticks(6).tickFormat((r) => `${(r * 100).toFixed(1)}%`))
        .call((s) => s.selectAll('.tick').append('text').attr('y', 28).attr('fill', COLORS.quiet).text((r) => vm.compact(r * savings)))
        .call((s) => s.append('text').attr('x', iw).attr('y', 44).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('基本支出率／每年基本支出'));
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')));
      if (y.domain()[0] > 0) axisBreak(g, { at: ih, label: `縱軸從 ${Math.round(y.domain()[0] * 100)}% 起，不是 0` });
      g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
        .on('mousemove', (e) => {
          const r = x.invert(d3.pointer(e)[0]);
          const p = c.points.reduce((a, b) => (Math.abs(b.rate - r) < Math.abs(a.rate - r) ? b : a));
          const ci = p.interval ? `<br>90% 區間 ${(p.interval[0] * 100).toFixed(1)}–${(p.interval[1] * 100).toFixed(1)}%` : '';
          showTooltip(e, `基本支出率 ${(p.rate * 100).toFixed(2)}%（每年 ${vm.money(p.spending)}）<br>成功率 <strong>${(p.successRate * 100).toFixed(1)}%</strong>${ci}`);
        })
        .on('mouseleave', hideTooltip);
    },
  };
}
