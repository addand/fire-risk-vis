import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V2 tail lens: V1's 90%/50% bands and median as a faint background, then every
 * tail path drawn individually (no sampling, no smoothing), like box-plot outliers.
 * Ruined paths are orange and end in a ✕ at the ruin age; the worst path is bold
 * and labelled.
 *
 * TODO(Phase 2): scenario small multiples (一般／股災重演／波動 ×1.5), one panel each,
 * shared y axis and the same encoding, fed by compareScenarios.
 */
export function createTailLens(root, highlight) {
  let vm = null;
  let highlighted = null;
  let lines = null;
  let crowded = false;
  highlight.on((id) => {
    highlighted = id;
    restyle();
  });

  function restyle() {
    if (!lines) return;
    lines
      .attr('stroke-width', (d) => (d.pathIndex === highlighted ? 3 : d.isWorst ? 3 : 1.25))
      .attr('stroke-opacity', (d) => {
        if (highlighted !== null && d.pathIndex !== highlighted) return 0.2;
        if (d.ruinAge === null) return 0.6;
        // many failures (Monte Carlo): thin them so the worst path still reads
        return d.isWorst || d.pathIndex === highlighted || !crowded ? 1 : 0.35;
      });
  }

  function draw() {
    const t = vm.tail;
    const { svg, width, height } = card(root, {
      eyebrow: vm.titles?.v2.eyebrow ?? '',
        title: vm.titles?.v2.title ?? 'V2　尾端放大鏡：最壞的情況長什麼樣子？',
      hint: '淡色帶是 90%/50% 區間、粗線是中位數；區間外逐條畫出最差的路徑，橘色 ✕ 代表在那個年齡耗盡。',
      height: 280,
    });
    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const x = d3.scaleLinear().domain([t.startAge, t.endAge]).range([0, iw]);

    // y: floor 0; ceiling from the tail paths themselves (and the starting balance), not from the
    // bands: on Taiwan history p75 reaches 20億 and would flatten the tail onto the axis.
    // The bands are clipped at the top so they stay as faint context.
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
    bg.append('path').datum(t.bands).attr('fill', COLORS.blueLight).attr('opacity', 0.55).attr('d', area('p5', 'p95'));
    bg.append('path').datum(t.bands).attr('fill', COLORS.blueMid).attr('opacity', 0.45).attr('d', area('p25', 'p75'));
    bg.append('path').datum(t.bands).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-opacity', 0.7).attr('stroke-width', 2)
      .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(d.p50)));
    g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.ruin).attr('stroke-width', 1);

    const worstId = t.worst?.pathIndex ?? null;
    crowded = t.failedCount > 30;
    const rank = (d) => (d.isWorst ? 2 : d.ruinAge !== null ? 1 : 0);
    // draw worst last so it sits on top
    const data = t.tail
      .map((p) => {
        const end = p.ruinAge === null ? p.values.length - 1 : p.ruinAge - t.startAge;
        const pts = [];
        for (let k = 0; k <= end; k++) pts.push([x(t.startAge + k), y(p.values[k])]);
        return { ...p, pts, isWorst: p.pathIndex === worstId };
      })
      .sort((a, b) => rank(a) - rank(b));

    const layer = g.append('g');
    lines = layer.selectAll('path').data(data).join('path')
      .attr('d', (d) => d3.line()(d.pts))
      .attr('fill', 'none')
      .attr('stroke', (d) => (d.ruinAge === null ? COLORS.quiet : COLORS.ruin))
      .attr('stroke-linejoin', 'round');
    const cross = d3.symbol().type(d3.symbolCross).size(70);
    layer.selectAll('path.x').data(data.filter((d) => d.ruinAge !== null)).join('path')
      .attr('class', 'x')
      .attr('d', cross)
      .attr('transform', (d) => `translate(${x(d.ruinAge)},${y(0)}) rotate(45)`)
      .attr('fill', COLORS.ruin)
      .attr('stroke', '#fff').attr('stroke-width', 0.75);
    // wide invisible hit targets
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
      .on('mouseleave', () => { highlight.set(null); hideTooltip(); });
    restyle();

    if (t.worst) {
      const w = data.find((d) => d.isWorst);
      const [ex, ey] = w.pts[w.pts.length - 1];
      const fate = t.worst.ruinAge !== null ? `${t.worst.ruinAge} 歲耗盡` : `期末 ${vm.money(w.terminal)}`;
      const ret = t.worst.firstDecadeReturn;
      const text = `${t.worst.label} → ${fate}｜頭 10 年年化實質報酬 ${ret === null || Number.isNaN(ret) ? '—' : `${(ret * 100).toFixed(1)}%`}`;
      const label = g.append('text').attr('font-size', 12).attr('font-weight', 700).attr('fill', COLORS.ink).text(text);
      const tw = label.node().getComputedTextLength();
      const rightSide = ex + 8 + tw <= iw;
      // lift the label clear of the tail bundle and connect it with a leader line
      const ly = Math.max(30, Math.min(ey, y(y.domain()[1] * 0.25)) - 24);
      g.insert('line', () => label.node()).attr('x1', ex).attr('y1', ey).attr('x2', ex).attr('y2', ly + 4).attr('stroke', COLORS.ink).attr('stroke-width', 1);
      label
        .attr('x', rightSide ? ex + 6 : ex - 6)
        .attr('y', ly)
        .attr('text-anchor', rightSide ? 'start' : 'end')
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 4);
    }

    g.append('text').attr('x', 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.quiet)
      .text(`最差 ${t.tail.length} 條路徑（共 ${t.pathCount.toLocaleString('en-US')} 條，耗盡 ${t.failedCount.toLocaleString('en-US')} 條）${bandsCut ? '；縱軸只放大到最差路徑的範圍，上方區間被裁掉' : ''}`);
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
