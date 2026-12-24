import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';
import { tailLensSelection } from '../../adapters/presenters/chartViewModels.js';

/**
 * V2 Tail Lens: V1's 90%/50% bands as faint context, plus every worst/ruined
 * tail path drawn individually (unsampled). Synchronizes smoothly on both
 * single-path hover and V6 brush group selection without SVG teardown.
 */
export function createTailLens(root, highlight) {
  let vm = null;
  let highlighted = null;
  let lines = null;
  let crosses = null;
  let groupNote = null;
  let crowded = false;
  let selLayer = null;
  let geom = null; // { x, y, iw, startAge }

  function restyle() {
    if (!lines) return;
    const grp = highlight.group;
    lines
      .attr('stroke-width', (d) => {
        if (d.pathIndex === highlighted) return 3;
        if (grp && grp.ids.has(d.pathIndex)) return d.isWorst ? 3 : 2;
        return d.isWorst ? 2.8 : 1.2;
      })
      .attr('stroke-opacity', (d) => {
        if (highlighted !== null) return d.pathIndex === highlighted ? 1 : 0.16;
        if (grp) return grp.ids.has(d.pathIndex) ? 0.92 : 0.1;
        if (d.ruinAge === null) return 0.55;
        return d.isWorst || !crowded ? 0.95 : 0.35;
      });
    if (crosses) {
      crosses.attr('opacity', (d) => {
        if (highlighted !== null) return d.pathIndex === highlighted ? 1 : 0.18;
        if (grp) return grp.ids.has(d.pathIndex) ? 1 : 0.12;
        return 1;
      });
    }
    drawSelection();
    if (groupNote && vm) {
      if (grp) {
        const matched = vm.tail.tail.filter((p) => grp.ids.has(p.pathIndex)).length;
        groupNote.text(`刷選群組中包含 ${matched} 條尾端路徑`);
      } else {
        groupNote.text('');
      }
    }
  }

  /**
   * The lens plots only the worst paths. A path selected in another chart is
   * usually not one of them, so draw it here as its own line; otherwise the
   * lens just dims everything and the link looks broken.
   */
  function drawSelection() {
    if (!selLayer || !geom || !vm) return;
    selLayer.selectAll('*').remove();
    const sel = tailLensSelection(vm.tail, vm.fan?.paths, highlighted);
    if (!sel) return;
    const { x, y, startAge } = geom;
    const yTop = y.domain()[1];
    const color = sel.ruinAge !== null ? COLORS.ruin : COLORS.ink;
    if (!sel.inTail) {
      const end = sel.ruinAge === null ? sel.values.length - 1 : sel.ruinAge - startAge;
      const pts = [];
      for (let k = 0; k <= end && k < sel.values.length; k++) {
        pts.push([x(startAge + k), y(Math.max(0, Math.min(sel.values[k], yTop)))]);
      }
      selLayer.append('path')
        .attr('d', d3.line()(pts))
        .attr('fill', 'none')
        .attr('stroke', '#fff').attr('stroke-width', 5).attr('stroke-opacity', 0.85)
        .attr('stroke-linejoin', 'round');
      selLayer.append('path')
        .attr('d', d3.line()(pts))
        .attr('fill', 'none')
        .attr('stroke', color).attr('stroke-width', 2.4)
        .attr('stroke-linejoin', 'round');
      if (sel.ruinAge !== null) {
        selLayer.append('path')
          .attr('d', d3.symbol().type(d3.symbolCross).size(90))
          .attr('transform', `translate(${x(sel.ruinAge)},${y(0)}) rotate(45)`)
          .attr('fill', COLORS.ruin).attr('stroke', '#fff').attr('stroke-width', 1);
      }
    }
    const clipped = !sel.inTail && sel.values.some((v) => v > yTop);
    selLayer.append('text')
      .attr('x', 4).attr('y', 30)
      .attr('font-size', 11.5).attr('font-weight', 700).attr('fill', color)
      .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5)
      .text(sel.label + (clipped ? '・高於上緣部分已裁切' : ''));
  }

  highlight.on((id) => {
    highlighted = id;
    restyle();
  });
  highlight.onGroup(() => restyle());

  function draw() {
    if (!vm || root.offsetParent === null) return;
    const t = vm.tail;
    const { svg, width, height } = card(root, {
      eyebrow: vm.titles?.v2.eyebrow ?? '尾端放大鏡',
      title: vm.titles?.v2.title ?? '最壞的情況長什麼樣子？',
      hint: '聚焦區間外最差路徑，橘色 ✕ = 資金耗盡年齡；移到線上可與其他圖表同步高光。',
      details: '背景淡色帶沿用資產區間帶的 90%/50% 區間與中位數，縱軸改以最差路徑的範圍為主，避免右尾極高資產壓扁下行風險。所有耗盡路徑皆不取樣逐條繪製。',
      height: 290,
    });
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([t.startAge, t.endAge]).range([0, iw]);

    const tailMax = d3.max(t.tail, (p) => d3.max(p.values)) ?? 0;
    const startBal = t.tail[0]?.values[0] ?? 0;
    const yMax = Math.max(tailMax, startBal * 1.2) * 1.1 || 1;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]);
    const clipId = `v2clip-${Math.random().toString(36).slice(2, 8)}`;
    svg.append('defs').append('clipPath').attr('id', clipId).append('rect').attr('width', iw).attr('height', ih);
    const bandsCut = d3.max(t.bands, (b) => b.p95) > y.domain()[1];

    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    const area = (lo, hi) => d3.area().x((d) => x(d.age)).y0((d) => y(d[lo])).y1((d) => y(d[hi]));
    const bg = g.append('g').attr('clip-path', `url(#${clipId})`);
    bg.append('path').datum(t.bands).attr('fill', COLORS.blueLight).attr('opacity', 0.5).attr('d', area('p5', 'p95'));
    bg.append('path').datum(t.bands).attr('fill', COLORS.blueMid).attr('opacity', 0.4).attr('d', area('p25', 'p75'));
    bg.append('path').datum(t.bands).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-opacity', 0.65).attr('stroke-width', 1.8)
      .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(d.p50)));
    g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.ruin).attr('stroke-width', 1);

    const worstId = t.worst?.pathIndex ?? null;
    crowded = t.failedCount > 30;
    const rank = (d) => (d.isWorst ? 2 : d.ruinAge !== null ? 1 : 0);
    const data = t.tail
      .map((p) => {
        const end = p.ruinAge === null ? p.values.length - 1 : p.ruinAge - t.startAge;
        const pts = [];
        for (let k = 0; k <= end; k++) pts.push([x(t.startAge + k), y(p.values[k])]);
        return { ...p, pts, isWorst: p.pathIndex === worstId };
      })
      .sort((a, b) => rank(a) - rank(b));

    const layer = g.append('g');
    lines = layer.selectAll('path.tail').data(data).join('path')
      .attr('class', 'tail')
      .attr('d', (d) => d3.line()(d.pts))
      .attr('fill', 'none')
      .attr('stroke', (d) => (d.ruinAge === null ? COLORS.quiet : COLORS.ruin))
      .attr('stroke-linejoin', 'round')
      .attr('pointer-events', 'none');

    const cross = d3.symbol().type(d3.symbolCross).size(65);
    crosses = layer.selectAll('path.x').data(data.filter((d) => d.ruinAge !== null)).join('path')
      .attr('class', 'x')
      .attr('d', cross)
      .attr('transform', (d) => `translate(${x(d.ruinAge)},${y(0)}) rotate(45)`)
      .attr('fill', COLORS.ruin)
      .attr('stroke', '#fff').attr('stroke-width', 0.75)
      .attr('pointer-events', 'none');

    layer.selectAll('path.hit').data(data).join('path')
      .attr('class', 'hit')
      .attr('d', (d) => d3.line()(d.pts))
      .attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 10)
      .style('cursor', 'pointer')
      .on('mouseenter', (e, d) => {
        highlight.set(d.pathIndex);
        showTooltip(e, `<strong>${d.label}</strong><br>${d.ruinAge !== null ? `${d.ruinAge} 歲耗盡` : `期末資產 ${vm.money(d.terminal)}`}`);
      })
      .on('mousemove', (e, d) => showTooltip(e, `<strong>${d.label}</strong><br>${d.ruinAge !== null ? `${d.ruinAge} 歲耗盡` : `期末資產 ${vm.money(d.terminal)}`}`))
      .on('mouseleave', (_, d) => {
        if (highlighted === d.pathIndex) highlight.set(null);
        hideTooltip();
      });

    if (t.worst) {
      const w = data.find((d) => d.isWorst);
      const [ex, ey] = w.pts[w.pts.length - 1];
      const fate = t.worst.ruinAge !== null ? `${t.worst.ruinAge} 歲耗盡` : `期末 ${vm.money(w.terminal)}`;
      const ret = t.worst.firstDecadeReturn;
      const retTxt = ret === null || Number.isNaN(ret) ? '' : `｜頭10年 ${(ret * 100).toFixed(1)}%`;
      const text = `${t.worst.label}：${fate}${retTxt}`;
      const label = g.append('text').attr('font-size', 11.5).attr('font-weight', 700).attr('fill', COLORS.ink).attr('pointer-events', 'none').text(text);
      const tw = label.node()?.getComputedTextLength?.() ?? 180;
      const lx = Math.max(4, Math.min(iw - tw - 4, ex - tw / 2));
      const ly = Math.max(28, Math.min(ey, y(y.domain()[1] * 0.25)) - 22);
      g.insert('line', () => label.node())
        .attr('x1', ex).attr('y1', ey).attr('x2', ex).attr('y2', ly + 4)
        .attr('stroke', COLORS.ink).attr('stroke-width', 1)
        .attr('pointer-events', 'none');
      label
        .attr('x', lx).attr('y', ly)
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 4);
    }

    g.append('text').attr('x', 4).attr('y', 12).attr('font-size', 10.5).attr('fill', COLORS.quiet).attr('pointer-events', 'none')
      .text(`最差 ${t.tail.length} 條（共 ${t.pathCount.toLocaleString('en-US')} 條，耗盡 ${t.failedCount.toLocaleString('en-US')} 條）${bandsCut ? '・上方已裁切' : ''}`);

    groupNote = g.append('text').attr('x', iw - 2).attr('y', 12).attr('text-anchor', 'end')
      .attr('font-size', 11).attr('font-weight', 600).attr('fill', COLORS.goal).attr('pointer-events', 'none');

    // selected path from other charts: drawn above the tail lines, under the clip
    selLayer = g.append('g').attr('class', 'tail-selection').attr('clip-path', `url(#${clipId})`).attr('pointer-events', 'none');
    geom = { x, y, iw, startAge: t.startAge };

    restyle();
    ageAxis(g, x, ih);
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));
  }

  return {
    update(next) {
      vm = next;
      draw();
    },
  };
}
