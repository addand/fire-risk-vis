import * as d3 from 'd3';
import { card, COLORS, MARGIN, previousOf, GHOST, axisBreak, pruneOverlappingTicks } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * Find the interpolated rate & spending where the curve crosses `target`.
 */
function crossingAt(points, target) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.successRate >= target && b.successRate <= target && a.successRate !== b.successRate) {
      const f = (a.successRate - target) / (a.successRate - b.successRate);
      return {
        rate: a.rate + f * (b.rate - a.rate),
        spending: a.spending + f * (b.spending - a.spending),
      };
    }
  }
  return null;
}

/**
 * V4: Success Rate vs Withdrawal Rate.
 * Supports Direct Manipulation: drag the purple goal target line vertically to
 * see the maximum feasible spending slide along the curve in real time.
 */
export function createWithdrawalCurve(root, controller = null) {
  let last = null;
  let prev = null;
  const same = (a, b) => a.length === b.length && a.every((p, i) => p.spending === b[i].spending && p.successRate === b[i].successRate);

  return {
    update(vm) {
      const isNew = last !== vm;
      const before = previousOf(last, vm, (v) => v.curve.points);
      if (before && !same(before, vm.curve.points)) prev = before;
      else if (!before && isNew) prev = null;
      last = vm;
      if (root.offsetParent === null) return;

      const c = vm.curve;
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v4.eyebrow ?? '提領額與成功率',
        title: vm.titles?.v4.title ?? '每年最多能花多少？',
        hint: '上下拖曳紫色目標線，即時反推該成功率下的最高基本支出；黑點為目前設定。',
        details: `橫軸為基本支出率（每年基本支出 ÷ ${c.basisLabel ?? '退休時資產'}），不含保費與老年加成。淺藍帶為 Monte Carlo 90% Wilson 信賴區間；${prev ? '灰色虛線為改設定之前的曲線。' : ''}縱軸不從 0 開始（以斷軸記號標示），以便看清目標附近的斜率變化。`,
        height: 290,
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
        const lastPt = c.noIncomePoints.at(-1);
        g.append('text').attr('x', x(lastPt.rate)).attr('y', y(lastPt.successRate) + 14).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.quiet).text('沒有年金');
      }
      if (prev) {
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

      const mainCurve = g.append('path').datum(c.points).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2.4)
        .attr('d', d3.line().x((p) => x(p.rate)).y((p) => y(p.successRate)));
      if (isNew) {
        mainCurve.attr('opacity', 0.35).transition().duration(240).attr('opacity', 1);
      }

      // Drop-line & readout for max feasible spending (moves live during goal drag!)
      const dropLine = g.append('line').attr('stroke', COLORS.goal).attr('stroke-width', 1.6);
      const dropLabel = g.append('text').attr('y', ih - 6).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', COLORS.ink)
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5);

      const updateDrop = (rate, spending, targetVal) => {
        if (rate !== null && rate >= x.domain()[0] && rate <= x.domain()[1]) {
          const xx = x(rate);
          dropLine.attr('visibility', 'visible').attr('x1', xx).attr('x2', xx).attr('y1', y(targetVal)).attr('y2', ih);
          const rightAlign = xx > iw * 0.58;
          dropLabel.attr('visibility', 'visible')
            .attr('x', rightAlign ? xx - 6 : xx + 6)
            .attr('text-anchor', rightAlign ? 'end' : 'start')
            .text(`最高 ${vm.money(spending)}（${(rate * 100).toFixed(2)}%）`);
        } else {
          dropLine.attr('visibility', 'hidden');
          dropLabel.attr('visibility', 'hidden');
        }
      };
      updateDrop(c.maxRate, c.maxSpending, c.target);

      const cur = c.points.reduce((a, b) => (Math.abs(b.rate - c.currentRate) < Math.abs(a.rate - c.currentRate) ? b : a));
      if (c.currentRate >= x.domain()[0] && c.currentRate <= x.domain()[1]) {
        g.append('circle').attr('cx', x(c.currentRate)).attr('cy', y(cur.successRate)).attr('r', 6)
          .attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2);
      }

      const savings = vm.basis ?? vm.inputs.savings;
      const xAxis = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
        .call(d3.axisBottom(x).ticks(Math.max(3, Math.min(6, Math.floor(iw / 62)))).tickFormat((r) => `${(r * 100).toFixed(1)}%`))
        .call((s) => s.selectAll('.tick').append('text').attr('y', 28).attr('fill', COLORS.quiet).text((r) => vm.compact(r * savings)));
      pruneOverlappingTicks(xAxis, 8);
      xAxis.append('text').attr('x', iw).attr('y', 44).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('基本支出率／每年基本支出');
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

      // Direct Manipulation: draggable purple goal target line
      const goalG = g.append('g').attr('class', 'direct-handle').style('cursor', controller ? 'ns-resize' : 'default');
      const goalLine = goalG.append('line').attr('x1', 0).attr('x2', iw)
        .attr('stroke', COLORS.goal).attr('stroke-dasharray', '6 4').attr('stroke-width', 1.8);
      const goalHit = goalG.append('line').attr('x1', 0).attr('x2', iw).attr('stroke', 'transparent').attr('stroke-width', 14);
      const pill = goalG.append('g');
      pill.append('rect').attr('x', 2).attr('y', -10).attr('width', 84).attr('height', 19).attr('rx', 9.5)
        .attr('fill', COLORS.goal).attr('stroke', '#fff').attr('stroke-width', 1.2);
      const pillText = pill.append('text').attr('x', 44).attr('y', 3.5).attr('text-anchor', 'middle')
        .attr('font-size', 10).attr('font-weight', 600).attr('fill', '#fff');

      let dragTarget = c.target;
      const placeGoal = (tv) => {
        const clamped = Math.max(Math.max(0.55, y.domain()[0]), Math.min(0.99, tv));
        const yy = y(clamped);
        goalLine.attr('y1', yy).attr('y2', yy);
        goalHit.attr('y1', yy).attr('y2', yy);
        pill.attr('transform', `translate(0,${yy})`);
        dragTarget = Math.round(clamped * 100) / 100;
        pillText.text(`⇅ 目標 ${Math.round(dragTarget * 100)}%`);
      };
      placeGoal(c.target);

      if (controller) {
        goalG.call(
          d3.drag()
            .on('drag', (e) => {
              const tv = y.invert(Math.max(0, Math.min(ih, e.y)));
              placeGoal(tv);
              const cross = crossingAt(c.points, dragTarget);
              if (cross) updateDrop(cross.rate, cross.spending, dragTarget);
            })
            .on('end', () => {
              if (Math.abs(dragTarget - vm.inputs.target) > 0.004) {
                controller.update({ target: dragTarget });
              }
            }),
        );
      }
    },
  };
}
