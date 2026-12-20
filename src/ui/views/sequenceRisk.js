import * as d3 from 'd3';
import { card, sizeHiDpiCanvas, COLORS, MARGIN } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V6: Sequence-of-Returns Risk (Hybrid HiDPI Canvas + SVG Brush + Quadtree).
 * - Renders up to 2,000 scatter dots on Canvas at 60 FPS so live brushing
 *   simultaneously drives V1, V2, and V3 without frame drops.
 * - Uses `d3.quadtree()` for O(log N) nearest-point hover detection over the
 *   Canvas layer while keeping SVG crisp for axes, brush handles, and hover ring.
 */
export function createSequenceRisk(root, highlight) {
  let vm = null;
  let state = null;
  let hoveredId = null;
  let clearBrush = null;
  let rafBrush = null;

  function drawDots() {
    if (!state) return;
    const { canvas, W, height, plotted, radius } = state;
    const ctx = sizeHiDpiCanvas(canvas, W, height);
    const sel = highlight.group;
    const baseAlpha = plotted.length > 500 ? 0.52 : 0.82;

    ctx.save();
    ctx.translate(MARGIN.left, MARGIN.top);

    // Draw dimmed / unselected points first, then selected points on top
    for (let pass = 0; pass < 2; pass++) {
      for (const p of plotted) {
        const active = !sel || sel.ids.has(p.id);
        if ((pass === 0 && active) || (pass === 1 && !active)) continue;
        ctx.beginPath();
        ctx.arc(p.px, p.py, active ? radius : radius * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = p.ruined ? COLORS.ruin : COLORS.blue;
        ctx.globalAlpha = active ? baseAlpha : 0.12;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawHoverRing() {
    if (!state) return;
    const { hoverRing, byId } = state;
    const p = hoveredId !== null ? byId.get(hoveredId) : null;
    if (!p) {
      hoverRing.attr('visibility', 'hidden');
      return;
    }
    hoverRing
      .attr('visibility', 'visible')
      .attr('cx', p.px)
      .attr('cy', p.py)
      .attr('fill', p.ruined ? COLORS.ruin : COLORS.blue);
  }

  highlight.onGroup((sel) => {
    drawDots();
    if (!sel && clearBrush) clearBrush();
  });
  highlight.on((id) => {
    hoveredId = id;
    drawHoverRing();
  });

  function draw() {
    if (!vm || root.offsetParent === null) return;
    const pts = vm.sequenceRisk.points;
    const height = 275;
    const { svg, canvas, width } = card(root, {
      eyebrow: vm.titles?.v6.eyebrow ?? 'V6　報酬順序風險',
      title: vm.titles?.v6.title ?? 'V6　報酬順序風險：退休頭 10 年的報酬決定結局',
      hint: '左右拖曳刷選頭 10 年報酬區間，V1、V2、V3 會即時同步顯示該群路徑。',
      details: `${vm.sequenceRisk.hint ?? ''} 每點代表一條模擬路徑，橫軸為退休後前 10 年的年化實質報酬，縱軸為期末資產（第 98 分位以上壓在頂緣）；底部淡橘帶集中顯示所有耗盡路徑。`,
      height,
      hybridCanvas: true,
    });

    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom - 6;
    const ruinBand = 28;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.earlyReturn)).nice().range([0, iw]);
    const yCap = d3.quantile(pts.map((p) => p.terminal).sort(d3.ascending), 0.98) || 1;
    const y = d3.scaleLinear().domain([0, yCap]).nice().range([ih - ruinBand, 0]).clamp(true);

    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    g.append('rect').attr('x', 0).attr('y', ih - ruinBand + 6).attr('width', iw).attr('height', ruinBand - 6)
      .attr('fill', COLORS.ruin).attr('opacity', 0.08);
    g.append('text').attr('x', iw - 4).attr('y', ih - 6).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.ruin).text('耗盡路徑');
    if (x.domain()[0] < 0) {
      g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', ih)
        .attr('stroke', COLORS.axis).attr('stroke-dasharray', '3 3');
    }

    // Precompute screen coordinates & quadtree for O(log N) hover over Canvas
    const jitter = d3.randomLcg(42);
    const plotted = pts.map((p) => ({
      ...p,
      px: x(p.earlyReturn),
      py: p.ruined ? ih - ruinBand + 10 + jitter() * (ruinBand - 14) : y(p.terminal),
    }));
    const byId = new Map(plotted.map((p) => [p.id, p]));
    const tree = d3.quadtree().x((d) => d.px).y((d) => d.py).addAll(plotted);
    const radius = pts.length > 500 ? 2.5 : 4;

    const emitSelection = (selection) => {
      if (!selection) { highlight.setGroup(null); return; }
      const [a, b] = selection.map(x.invert);
      const ids = new Set();
      let ruined = 0;
      for (const p of plotted) {
        if (p.earlyReturn >= a && p.earlyReturn <= b) {
          ids.add(p.id);
          if (p.ruined) ruined += 1;
        }
      }
      if (!ids.size) { highlight.setGroup(null); return; }
      highlight.setGroup({
        ids,
        label: `頭 10 年 ${(a * 100).toFixed(1)}%～${(b * 100).toFixed(1)}%（${ids.size} 條，${ruined === 0 ? '0% 耗盡' : `${((ruined / ids.size) * 100).toFixed(0)}% 耗盡`}）`,
      });
    };

    const brushG = g.append('g').attr('class', 'brush');
    const brush = d3.brushX()
      .extent([[0, 0], [iw, ih]])
      .on('brush', (e) => {
        if (!e.sourceEvent) return;
        const sel = e.selection;
        if (rafBrush) cancelAnimationFrame(rafBrush);
        rafBrush = requestAnimationFrame(() => emitSelection(sel));
      })
      .on('end', (e) => {
        if (!e.sourceEvent) return;
        if (rafBrush) { cancelAnimationFrame(rafBrush); rafBrush = null; }
        emitSelection(e.selection);
      });
    brushG.call(brush);
    clearBrush = () => brushG.call(brush.move, null);
    brushG.select('.selection').attr('fill', COLORS.goal).attr('fill-opacity', 0.13).attr('stroke', COLORS.goal).attr('stroke-width', 1.4);

    // Quadtree hover on brush overlay so brushing & hovering both work seamlessly!
    brushG.select('.overlay')
      .on('mousemove.qt', (e) => {
        const [mx, my] = d3.pointer(e, g.node());
        const hit = tree.find(mx, my, 12);
        if (!hit) {
          if (hoveredId !== null) { highlight.set(null); hideTooltip(); }
          return;
        }
        if (hoveredId !== hit.id) highlight.set(hit.id);
        showTooltip(e, `${hit.startYear ? `${hit.startYear} 年退休<br>` : `路徑 #${hit.id + 1}<br>`}頭 10 年年化 ${(hit.earlyReturn * 100).toFixed(1)}%<br>${hit.ruined ? '資金耗盡' : `期末資產 ${vm.money(hit.terminal)}`}`);
      })
      .on('mouseleave.qt', () => {
        highlight.set(null);
        hideTooltip();
      });

    const hoverRing = g.append('circle')
      .attr('r', radius + 3)
      .attr('stroke', COLORS.ink)
      .attr('stroke-width', 2)
      .attr('pointer-events', 'none')
      .attr('visibility', 'hidden');

    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('.0%')))
      .call((s) => s.append('text').attr('x', iw).attr('y', 32).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('退休頭 10 年年化實質報酬'));
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));

    state = { canvas, W, height, plotted, byId, radius, hoverRing };
    drawDots();
    drawHoverRing();
  }

  return {
    update(next) {
      vm = next;
      draw();
    },
  };
}
