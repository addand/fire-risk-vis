import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * TODO(Phase 2): overlay life-table survival probability (錢比人先走), meaningful for 50+ year horizons.
 */
/** V3: cumulative failure share by age, with goal threshold and draggable check-age cursor. */
export function createFailureCurve(root, controller, highlight) {
  return {
    update(vm) {
      const f = vm.failure;
      const { svg, width, height } = card(root, {
        title: 'V3　累積耗盡比例：到幾歲為止，有多少比例用完錢？',
        hint: `${f.sentence}　虛線是可容許的上限（${Math.round(f.threshold * 100)}%）。拖動黑色游標查看任一年齡。`,
          height: 260,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
      const yTop = Math.max(f.threshold * 2, d3.max(f.points, (d) => d.share) * 1.15, 0.1);
      const y = d3.scaleLinear().domain([0, Math.min(1, yTop)]).nice().range([ih, 0]);
      shadeSpans(g, x, ih, { incomeAge: f.incomeAge, ltc: vm.fan.ltc, startAge: f.startAge });
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
      g.append('path').datum(f.points).attr('fill', 'none').attr('stroke', COLORS.ruin).attr('stroke-width', 2)
        .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
      g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(f.threshold)).attr('y2', y(f.threshold))
        .attr('stroke', COLORS.goal).attr('stroke-dasharray', '6 4').attr('stroke-width', 1.5);
      g.append('text').attr('x', iw).attr('y', y(f.threshold) - 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.goal)
        .text(`目標上限 ${Math.round(f.threshold * 100)}%`);

      // earliest / median ruin-age annotations
      if (f.earliestRuinAge !== null) {
        const xe = x(f.earliestRuinAge);
        const xm = x(f.medianRuinAge);
        const ann = g.append('g').attr('font-size', 11).attr('fill', COLORS.ink);
        const mark = (xx) => ann.append('line').attr('x1', xx).attr('x2', xx).attr('y1', ih - 46).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-dasharray', '2 2');
        const fmt = (v) => (Number.isInteger(v) ? v : v.toFixed(1));
        mark(xe);
        if (Math.abs(xm - xe) < 40) {
          ann.append('text').attr('x', xe - 4).attr('y', ih - 50).attr('text-anchor', 'end').text(`最早 ${fmt(f.earliestRuinAge)}｜中位 ${fmt(f.medianRuinAge)} 歲`);
          if (xm !== xe) mark(xm);
        } else {
          ann.append('text').attr('x', xe - 4).attr('y', ih - 50).attr('text-anchor', 'end').text(`最早 ${fmt(f.earliestRuinAge)} 歲`);
          mark(xm);
          ann.append('text').attr('x', xm + 4).attr('y', ih - 50).text(`中位 ${fmt(f.medianRuinAge)} 歲`);
        }
      }

      // rug: one tick per ruined path at its ruin age, unsampled
      const rug = g.append('g');
      const tip = (e, r) => {
        highlight.set(r.pathIndex);
        showTooltip(e, `${r.label}｜${r.ruinAge} 歲耗盡`);
      };
      if (f.failures.length > 60) {
        rug.selectAll('line').data(f.failures).join('line')
          .attr('x1', (r) => x(r.ruinAge)).attr('x2', (r) => x(r.ruinAge))
          .attr('y1', ih - 10).attr('y2', ih)
          .attr('stroke', COLORS.ruin).attr('stroke-opacity', 0.25).attr('stroke-width', 1);
      } else {
        const seen = new Map();
        const stacked = f.failures.map((r) => {
          const k = seen.get(r.ruinAge) ?? 0;
          seen.set(r.ruinAge, k + 1);
          return { ...r, k };
        });
        rug.selectAll('rect').data(stacked).join('rect')
          .attr('x', (r) => x(r.ruinAge) - 1.5).attr('width', 3)
          .attr('y', (r) => ih - 4 * (r.k + 1)).attr('height', 3)
          .attr('fill', COLORS.ruin)
          .style('cursor', 'pointer')
          .on('mouseenter', tip)
          .on('mouseleave', () => { highlight.set(null); hideTooltip(); });
      }

      const shareAt = (age) => (f.points.find((p) => p.age === age) ?? f.points.at(-1)).share;
      const cursor = g.append('g').style('cursor', 'ew-resize');
      const place = (age) => {
        cursor.attr('transform', `translate(${x(age)},0)`);
        cursor.select('circle').attr('cy', y(shareAt(age)));
        cursor.select('text').text(`到 ${age} 歲 ${(shareAt(age) * 100).toFixed(1)}%`);
      };
      cursor.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink);
      cursor.append('circle').attr('r', 5).attr('fill', COLORS.ink);
      cursor.append('text').attr('x', -6).attr('y', 30).attr('text-anchor', 'end').attr('font-size', 12).attr('font-weight', 700).attr('fill', COLORS.ink);
      place(Math.min(f.checkAge, f.endAge));
      cursor.call(d3.drag()
        .on('drag', (e) => place(Math.max(f.startAge, Math.min(f.endAge, Math.round(x.invert(e.x))))))
        .on('end', (e) => controller.update({ checkAge: Math.max(f.startAge, Math.min(f.endAge, Math.round(x.invert(e.x)))) })));

      g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent').lower()
        .on('mousemove', (e) => {
          const age = Math.round(x.invert(d3.pointer(e)[0]));
          showTooltip(e, `到 ${age} 歲（含）已耗盡：${(shareAt(age) * 100).toFixed(1)}%`);
        })
        .on('mouseleave', hideTooltip);
      ageAxis(g, x, ih);
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')));
    },
  };
}
