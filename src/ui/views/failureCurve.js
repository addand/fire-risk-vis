import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V3: cumulative failure share by age, with goal threshold and draggable
 * check-age cursor. In Taiwan mode a dashed line adds the life table: the
 * share of paths whose money runs out while the retiree is still alive.
 */
export function createFailureCurve(root, controller, highlight) {
  let last = null;
  highlight.onGroup(() => { if (last) draw(last); });
  return {
    update(vm) {
      last = vm;
      draw(vm);
    },
  };
  function draw(vm) {
    {
      const f = vm.failure;
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v3.eyebrow ?? '',
        title: vm.titles?.v3.title ?? 'V3　累積耗盡比例：到幾歲為止，有多少比例用完錢？',
        hint: `${f.sentence}　紫色虛線是可容許的上限（${Math.round(f.threshold * 100)}%）。${f.longevity ? '橘色虛線把壽命算進來：錢用完時人還在世，才算「錢比人先走」。' : ''}拖動黑色游標查看任一年齡。`,
          height: 260,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
      const group = highlight.group;
      let gp = null;
      if (group) {
        const groupRuin = f.failures.filter((r) => group.ids.has(r.pathIndex)).map((r) => r.ruinAge);
        gp = f.points.map((p) => ({ age: p.age, share: groupRuin.filter((a) => a <= p.age).length / group.ids.size }));
      }
      const yTop = Math.max(f.threshold * 2, d3.max(f.points, (d) => d.share) * 1.15, gp ? d3.max(gp, (d) => d.share) * 1.1 : 0, 0.1);
      const y = d3.scaleLinear().domain([0, Math.min(1, yTop)]).nice().range([ih, 0]);
      shadeSpans(g, x, ih, { incomeAge: f.incomeAge, uplift: vm.fan.uplift, startAge: f.startAge });
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
      g.append('path').datum(f.points).attr('fill', 'none').attr('stroke', COLORS.ruin).attr('stroke-width', 2)
        .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
      if (gp) {
        // failure curve of the paths brushed in V6
        g.append('path').datum(gp).attr('fill', 'none').attr('stroke', COLORS.goal).attr('stroke-width', 2).attr('stroke-dasharray', '4 2')
          .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
        g.append('text').attr('x', 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.goal).text(`紫色虛線：V6 選取的 ${group.ids.size.toLocaleString('en-US')} 條`);
      }
      if (f.longevity) {
        const L = f.longevity;
        g.append('path').datum(L.curve).attr('fill', 'none').attr('stroke', COLORS.ruin).attr('stroke-width', 1.5).attr('stroke-dasharray', '5 3')
          .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
        const last = L.curve.at(-1);
        g.append('text').attr('x', iw - 2).attr('y', y(last.share) + 14).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.ruin)
          .text(`錢比人先走 ${(L.outliveShare * 100).toFixed(1)}%`);
        if (L.age5 <= f.endAge) {
          g.append('line').attr('x1', x(L.age5)).attr('x2', x(L.age5)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.quiet).attr('stroke-dasharray', '1 3');
          g.append('text').attr('x', x(L.age5) - 4).attr('y', 26).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.quiet).text(`只剩 5% 在世：${L.age5} 歲`);
        }
      }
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
          const alive = f.longevity?.curve.find((p) => p.age === age);
          showTooltip(e, `到 ${age} 歲（含）已耗盡：${(shareAt(age) * 100).toFixed(1)}%` +
            (alive ? `<br>錢用完時仍在世：${(alive.share * 100).toFixed(1)}%<br>活到 ${age} 歲的機率：${(alive.alive * 100).toFixed(0)}%` : ''));
        })
        .on('mouseleave', hideTooltip);
      ageAxis(g, x, ih);
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')));
    }
  }
}
