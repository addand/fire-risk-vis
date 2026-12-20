import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, shadeSpans } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V3: Cumulative Failure Share by Age.
 * - Direct Manipulation #1: drag the purple goal threshold line vertically
 *   to adjust the allowable failure rate (target = 65%–99%) directly on canvas.
 * - Direct Manipulation #2: drag the dark vertical cursor to inspect any checkAge.
 * - Zero-teardown CMV linking: V6 brush updates only `.group-layer` in place.
 */
export function createFailureCurve(root, controller, highlight) {
  let last = null;
  let state = null;

  function drawGroupLayer() {
    if (!state || !last) return;
    const { groupLayer, x, y } = state;
    const f = last.failure;
    groupLayer.selectAll('*').remove();
    const group = highlight.group;
    if (!group || !group.ids.size) return;

    const groupRuin = f.failures.filter((r) => group.ids.has(r.pathIndex)).map((r) => r.ruinAge);
    const gp = f.points.map((p) => ({ age: p.age, share: groupRuin.filter((a) => a <= p.age).length / group.ids.size }));
    const yTop = y.domain()[1];
    groupLayer.append('path').datum(gp)
      .attr('fill', 'none')
      .attr('stroke', COLORS.goal)
      .attr('stroke-width', 2.2)
      .attr('stroke-dasharray', '5 2.5')
      .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(Math.min(yTop, d.share))));
    const endShare = gp.at(-1)?.share ?? 0;
    groupLayer.append('text').attr('x', 4).attr('y', 13).attr('font-size', 11).attr('font-weight', 600).attr('fill', COLORS.goal)
      .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3)
      .text(`V6 選取群組（${group.ids.size} 條）：期末耗盡 ${(endShare * 100).toFixed(1)}%`);
  }

  highlight.onGroup(() => drawGroupLayer());

  function draw(vm, animate = false) {
    if (!vm || root.offsetParent === null) return;
    const f = vm.failure;
    const details =
      `${f.sentence} 紫色虛線是可容許失敗上限（${Math.round(f.threshold * 100)}%），可直接上下拖曳改目標。` +
      `${f.longevity ? '橘色虛線將內政部 114 年生命表納入，計算「錢用完時人還在世」的機率。' : ''}底部每條短線代表一條失敗路徑的耗盡年齡（不取樣）。`;

    const height = 275;
    const { svg, width } = card(root, {
      eyebrow: vm.titles?.v3.eyebrow ?? 'V3　累積耗盡比例',
      title: vm.titles?.v3.title ?? 'V3　累積耗盡比例：到幾歲為止，有多少比例用完錢？',
      hint: '可上下拖曳紫色上限線調整安全目標，或左右拖曳黑色游標查看任意年齡。',
      details,
      height,
    });
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
    const yTop = Math.max(f.threshold * 2.2, d3.max(f.points, (d) => d.share) * 1.2, 0.15);
    const y = d3.scaleLinear().domain([0, Math.min(1, yTop)]).nice().range([ih, 0]);

    shadeSpans(g, x, ih, { incomeAge: f.incomeAge, uplift: vm.fan.uplift, startAge: f.startAge });
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));

    // Main cumulative ruin curve (subtle reveal transition)
    const mainPath = g.append('path').datum(f.points)
      .attr('fill', 'none').attr('stroke', COLORS.ruin).attr('stroke-width', 2.2)
      .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
    if (animate) {
      mainPath.attr('opacity', 0.35).transition().duration(240).attr('opacity', 1);
    }

    if (f.longevity) {
      const L = f.longevity;
      g.append('path').datum(L.curve).attr('fill', 'none').attr('stroke', COLORS.ruin).attr('stroke-width', 1.5).attr('stroke-dasharray', '5 3')
        .attr('d', d3.line().curve(d3.curveStepAfter).x((d) => x(d.age)).y((d) => y(d.share)));
      const lastPt = L.curve.at(-1);
      g.append('text').attr('x', iw - 2).attr('y', Math.min(ih - 14, y(lastPt.share) + 14)).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.ruin)
        .text(`錢比人先走 ${(L.outliveShare * 100).toFixed(1)}%`);
      if (L.age5 <= f.endAge) {
        g.append('line').attr('x1', x(L.age5)).attr('x2', x(L.age5)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.quiet).attr('stroke-dasharray', '1 3');
        g.append('text').attr('x', x(L.age5) - 4).attr('y', 26).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.quiet).text(`只剩 5% 在世：${L.age5} 歲`);
      }
    }

    // Earliest / median ruin-age annotations
    if (f.earliestRuinAge !== null) {
      const xe = x(f.earliestRuinAge);
      const xm = x(f.medianRuinAge);
      const ann = g.append('g').attr('font-size', 10.5).attr('fill', COLORS.ink);
      const mark = (xx) => ann.append('line').attr('x1', xx).attr('x2', xx).attr('y1', ih - 44).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-dasharray', '2 2');
      const fmt = (v) => (Number.isInteger(v) ? v : v.toFixed(1));
      mark(xe);
      if (Math.abs(xm - xe) < 42) {
        ann.append('text').attr('x', Math.max(4, xe - 4)).attr('y', ih - 48).attr('text-anchor', xe < 70 ? 'start' : 'end').text(`最早 ${fmt(f.earliestRuinAge)}｜中位 ${fmt(f.medianRuinAge)} 歲`);
        if (xm !== xe) mark(xm);
      } else {
        ann.append('text').attr('x', Math.max(4, xe - 4)).attr('y', ih - 48).attr('text-anchor', xe < 50 ? 'start' : 'end').text(`最早 ${fmt(f.earliestRuinAge)} 歲`);
        mark(xm);
        ann.append('text').attr('x', Math.min(iw - 4, xm + 4)).attr('y', ih - 48).attr('text-anchor', xm > iw - 55 ? 'end' : 'start').text(`中位 ${fmt(f.medianRuinAge)} 歲`);
      }
    }

    // Rug: unsampled ruin ticks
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

    // Dedicated group layer for zero-teardown V6 brushing updates
    const groupLayer = g.append('g').attr('class', 'group-layer');

    // Hover area behind handles
    const shareAt = (age) => (f.points.find((p) => p.age === age) ?? f.points.at(-1)).share;
    g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent').lower()
      .on('mousemove', (e) => {
        const age = Math.round(x.invert(d3.pointer(e)[0]));
        const alive = f.longevity?.curve.find((p) => p.age === age);
        showTooltip(e, `到 ${age} 歲（含）已耗盡：${(shareAt(age) * 100).toFixed(1)}%` +
          (alive ? `<br>錢用完時仍在世：${(alive.share * 100).toFixed(1)}%<br>活到 ${age} 歲的機率：${(alive.alive * 100).toFixed(0)}%` : ''));
      })
      .on('mouseleave', hideTooltip);

    // Direct Manipulation #1: draggable goal failure threshold line
    const threshG = g.append('g').attr('class', 'direct-handle').style('cursor', 'ns-resize');
    const threshLine = threshG.append('line').attr('x1', 0).attr('x2', iw)
      .attr('stroke', COLORS.goal).attr('stroke-dasharray', '6 4').attr('stroke-width', 1.8);
    const threshHit = threshG.append('line').attr('x1', 0).attr('x2', iw).attr('stroke', 'transparent').attr('stroke-width', 14);
    const threshPill = threshG.append('g');
    threshPill.append('rect').attr('x', iw - 92).attr('y', -10).attr('width', 92).attr('height', 19).attr('rx', 9.5)
      .attr('fill', COLORS.goal).attr('stroke', '#fff').attr('stroke-width', 1.2);
    const threshText = threshPill.append('text').attr('x', iw - 46).attr('y', 3.5).attr('text-anchor', 'middle')
      .attr('font-size', 10).attr('font-weight', 600).attr('fill', '#fff');

    let dragFailPct = Math.round(f.threshold * 100);
    const placeThreshold = (failShare) => {
      const clamped = Math.max(0.01, Math.min(Math.min(0.4, y.domain()[1]), failShare));
      const yy = y(clamped);
      threshLine.attr('y1', yy).attr('y2', yy);
      threshHit.attr('y1', yy).attr('y2', yy);
      threshPill.attr('transform', `translate(0,${yy})`);
      dragFailPct = Math.round(clamped * 100);
      threshText.text(`⇅ 上限 ${dragFailPct}%`);
    };
    placeThreshold(f.threshold);
    threshG.call(
      d3.drag()
        .on('drag', (e) => {
          const share = y.invert(Math.max(0, Math.min(ih, e.y)));
          placeThreshold(share);
        })
        .on('end', () => {
          const nextTarget = Math.max(0.6, Math.min(0.99, (100 - dragFailPct) / 100));
          if (Math.abs(nextTarget - vm.inputs.target) > 0.004) {
            controller.update({ target: nextTarget });
          }
        }),
    );

    // Direct Manipulation #2: draggable check-age cursor
    const cursor = g.append('g').style('cursor', 'ew-resize');
    const place = (age) => {
      cursor.attr('transform', `translate(${x(age)},0)`);
      cursor.select('circle').attr('cy', y(shareAt(age)));
      const leftSide = x(age) > iw * 0.55;
      cursor.select('text')
        .attr('x', leftSide ? -8 : 8)
        .attr('text-anchor', leftSide ? 'end' : 'start')
        .text(`到 ${age} 歲 ${(shareAt(age) * 100).toFixed(1)}%`);
    };
    cursor.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-width', 1.4);
    cursor.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', 'transparent').attr('stroke-width', 14);
    cursor.append('circle').attr('r', 5.5).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 1.5);
    cursor.append('text').attr('y', 28).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', COLORS.ink)
      .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5);
    place(Math.min(f.checkAge, f.endAge));
    cursor.call(
      d3.drag()
        .on('drag', (e) => place(Math.max(f.startAge, Math.min(f.endAge, Math.round(x.invert(e.x))))))
        .on('end', (e) => controller.update({ checkAge: Math.max(f.startAge, Math.min(f.endAge, Math.round(x.invert(e.x)))) })),
    );

    ageAxis(g, x, ih);
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')));

    state = { groupLayer, x, y };
    drawGroupLayer();
  }

  return {
    update(vm) {
      const isNew = last !== vm;
      last = vm;
      draw(vm, isNew);
    },
  };
}
