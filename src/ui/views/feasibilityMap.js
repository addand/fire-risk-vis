import * as d3 from 'd3';
import { card, COLORS, MARGIN, markStale } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const STEPS = [0.5, 0.7, 0.85, 0.9, 0.95, 0.99];
const FILL = ['#c2410c', '#ea8a5a', '#f5c4a6', '#eef0f2', '#cfe0f1', '#8db7de', '#2563a8'];

/**
 * Estimate marginal trade-off along the target iso-contour near current retireAge:
 * how much extra monthly spending 1 extra working year buys at the same success rate.
 */
function marginalTradeoff(f) {
  const cols = f.spendings.length;
  const rows = f.ages.length;
  if (cols < 2 || rows < 2) return null;
  const at = new Map(f.cells.map((c) => [`${c.retireAge}|${c.spending}`, c.successRate]));
  const crossing = (age) => {
    for (let j = 0; j < cols - 1; j++) {
      const a = at.get(`${age}|${f.spendings[j]}`);
      const b = at.get(`${age}|${f.spendings[j + 1]}`);
      if (a >= f.target && b < f.target && a !== b) {
        const frac = (a - f.target) / (a - b);
        return f.spendings[j] + frac * (f.spendings[j + 1] - f.spendings[j]);
      }
    }
    return null;
  };
  const idx = f.ages.indexOf(f.current.retireAge);
  const i0 = idx >= 0 ? Math.min(idx, rows - 2) : Math.floor(rows / 2) - 1;
  const s0 = crossing(f.ages[Math.max(0, i0)]);
  const s1 = crossing(f.ages[Math.min(rows - 1, i0 + 1)]);
  const dAge = f.ages[Math.min(rows - 1, i0 + 1)] - f.ages[Math.max(0, i0)];
  if (s0 === null || s1 === null || dAge <= 0) return null;
  const perYearMonthly = (s1 - s0) / dAge / 12;
  return perYearMonthly > 0 ? perYearMonthly : null;
}

/**
 * V8: Retirement Feasibility Map with Marching Squares (`d3.contours`) smooth
 * iso-probability contours, interactive crosshair, marginal trade-off readout,
 * and direct-manipulation draggable current-plan marker.
 */
export function createFeasibilityMap(root, controller) {
  return {
    update(vm) {
      const f = vm.explore?.feasibility;
      markStale(root, !vm.explore);
      if (root.offsetParent === null) return;
      if (vm.explore && !f) {
        card(root, {
          eyebrow: 'V8　退休可行性等值線地圖',
          title: '這個設定下算不出可行性地圖',
          hint: '常見原因是歷史資料不夠長：可改用區塊拔靴或縮短規劃年齡。',
        });
        return;
      }
      if (!f) return;

      const trade = marginalTradeoff(f);
      const tradeText = trade ? `在 ${Math.round(f.target * 100)}% 等值線附近：每晚 1 年退休 ≈ 每月多花 ${vm.money(Math.round(trade / 100) * 100)}。` : '';

      const { svg, width, hintEl } = card(root, {
        eyebrow: 'V8　退休可行性等值線地圖（Marching Squares）',
        title: f.conclusion,
        hint: `紫線 = ${Math.round(f.target * 100)}% 目標等值線，可直接拖曳黑點（或點擊格子）改變退休年齡與支出。${tradeText}`,
        details: `以 Marching Squares（d3.contours）從二維成功率網格抽出平滑等值線（85%、90%、95%、99% 與目標值）。${f.assumption}`,
        height: 44 + f.ages.length * 26 + 44,
      });
      hintEl.after(legend());

      const W = width();
      svg.attr('width', W);
      const left = MARGIN.left;
      const iw = W - left - MARGIN.right;
      const cellH = 26;
      const rows = f.ages.length;
      const cols = f.spendings.length;
      const ih = rows * cellH;
      const g = svg.append('g').attr('transform', `translate(${left},${MARGIN.top + 8})`);
      const x = d3.scaleBand().domain(f.spendings).range([0, iw]).padding(0.03);
      const y = d3.scaleBand().domain(f.ages).range([0, ih]).padding(0.03);
      const color = d3.scaleThreshold().domain(STEPS).range(FILL);
      const showText = x.bandwidth() >= 34;

      const bar = document.createElement('div');
      bar.className = 'pick-bar';
      bar.hidden = true;
      svg.node().after(bar);

      const cells = g.selectAll('g.cell').data(f.cells).join('g').attr('class', 'cell')
        .attr('transform', (c) => `translate(${x(c.spending)},${y(c.retireAge)})`)
        .style('cursor', 'pointer')
        .on('mouseenter', (e, c) => {
          crossX.attr('x1', x(c.spending) + x.bandwidth() / 2).attr('x2', x(c.spending) + x.bandwidth() / 2).attr('visibility', 'visible');
          crossY.attr('y1', y(c.retireAge) + y.bandwidth() / 2).attr('y2', y(c.retireAge) + y.bandwidth() / 2).attr('visibility', 'visible');
          showTooltip(e, `<strong>${c.retireAge} 歲退休・每月 ${vm.money(c.spending / 12)}</strong><br>成功率 <strong>${(c.successRate * 100).toFixed(1)}%</strong><br><small>點一下或拖曳黑點套用</small>`);
        })
        .on('mouseleave', () => {
          crossX.attr('visibility', 'hidden');
          crossY.attr('visibility', 'hidden');
          hideTooltip();
        })
        .on('click', (e, c) => {
          hideTooltip();
          const apply = () => controller.update(c.patch);
          if (e.pointerType === 'touch' || window.matchMedia?.('(hover: none)').matches) pick(e.currentTarget, c, apply);
          else apply();
        });

      const pick = (node, c, apply) => {
        cells.classed('picked', false);
        d3.select(node).classed('picked', true);
        bar.hidden = false;
        bar.innerHTML = '';
        const t = document.createElement('span');
        t.textContent = `${c.retireAge} 歲退休、每月 ${vm.money(c.spending / 12)}：成功率 ${(c.successRate * 100).toFixed(1)}%`;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'seg';
        b.textContent = '套用這個組合';
        b.addEventListener('click', apply);
        bar.append(t, b);
      };

      cells.append('rect').attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 2)
        .attr('fill', (c) => color(c.successRate)).attr('fill-opacity', 0.86);
      if (showText) {
        cells.append('text').attr('x', x.bandwidth() / 2).attr('y', y.bandwidth() / 2 + 4).attr('text-anchor', 'middle').attr('font-size', 10.5)
          .attr('fill', (c) => (c.successRate >= 0.99 || c.successRate < 0.5 ? '#fff' : COLORS.ink))
          .attr('pointer-events', 'none')
          .text((c) => `${Math.floor(c.successRate * 100)}`);
      }

      // Smooth iso-probability contours via Marching Squares (d3.contours)
      const at = new Map(f.cells.map((c) => [`${c.retireAge}|${c.spending}`, c.successRate]));
      const values = new Float64Array(rows * cols);
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          values[i * cols + j] = at.get(`${f.ages[i]}|${f.spendings[j]}`) ?? 0;
        }
      }
      const thresholds = Array.from(new Set([...f.levels, f.target])).sort((a, b) => a - b);
      const contours = d3.contours().size([cols, rows]).smooth(true).thresholds(thresholds)(values);
      const projection = d3.geoTransform({
        point(gx, gy) {
          this.stream.point((gx / cols) * iw, (gy / rows) * ih);
        },
      });
      const geoPath = d3.geoPath(projection);
      const clipId = `v8clip-${Math.random().toString(36).slice(2, 8)}`;
      svg.append('defs').append('clipPath').attr('id', clipId).append('rect').attr('width', iw).attr('height', ih);
      const contourG = g.append('g').attr('clip-path', `url(#${clipId})`).attr('pointer-events', 'none');

      for (const c of contours) {
        const isGoal = Math.abs(c.value - f.target) < 1e-6;
        contourG.append('path')
          .datum(c)
          .attr('d', geoPath)
          .attr('fill', 'none')
          .attr('stroke', isGoal ? COLORS.goal : COLORS.ink)
          .attr('stroke-opacity', isGoal ? 0.95 : 0.42)
          .attr('stroke-width', isGoal ? 2.8 : 1.15)
          .attr('stroke-dasharray', isGoal ? null : '4 2.5')
          .attr('stroke-linejoin', 'round');

        // Place direct iso-level label on an interior segment of the contour
        const ring = c.coordinates?.[0]?.[0];
        if (ring && ring.length > 3) {
          const interior = ring.filter(([gx, gy]) => gx > 0.35 && gx < cols - 0.35 && gy > 0.35 && gy < rows - 0.35);
          const pt = interior.length ? interior[Math.floor(interior.length / 2)] : null;
          if (pt) {
            const lx = (pt[0] / cols) * iw;
            const ly = (pt[1] / rows) * ih;
            contourG.append('text')
              .attr('x', lx).attr('y', ly - 3)
              .attr('text-anchor', 'middle')
              .attr('font-size', isGoal ? 11 : 9.5)
              .attr('font-weight', isGoal ? 700 : 600)
              .attr('fill', isGoal ? COLORS.goal : COLORS.ink)
              .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3)
              .text(`${Math.round(c.value * 100)}%`);
          }
        }
      }

      // Hover crosshair guides
      const crossX = g.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-opacity', 0.25).attr('stroke-dasharray', '2 2').attr('pointer-events', 'none').attr('visibility', 'hidden');
      const crossY = g.append('line').attr('x1', 0).attr('x2', iw).attr('stroke', COLORS.ink).attr('stroke-opacity', 0.25).attr('stroke-dasharray', '2 2').attr('pointer-events', 'none').attr('visibility', 'hidden');

      // Direct Manipulation: draggable current-plan marker
      const sx = d3.scaleLinear().domain([f.spendings[0], f.spendings.at(-1)]).range([x(f.spendings[0]) + x.bandwidth() / 2, x(f.spendings.at(-1)) + x.bandwidth() / 2]).clamp(true);
      const sy = d3.scaleLinear().domain([f.ages[0], f.ages.at(-1)]).range([y(f.ages[0]) + y.bandwidth() / 2, y(f.ages.at(-1)) + y.bandwidth() / 2]).clamp(true);

      const curX = sx(f.current.spending);
      const curY = f.ages.includes(f.current.retireAge) ? y(f.current.retireAge) + y.bandwidth() / 2 : sy(f.current.retireAge);
      const handle = g.append('g').attr('class', 'direct-handle').attr('transform', `translate(${curX},${curY})`).style('cursor', 'grab');
      handle.append('circle').attr('r', 12).attr('fill', COLORS.ink).attr('fill-opacity', 0.14);
      handle.append('circle').attr('r', 6.5).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2.2);
      const dragLabel = g.append('text').attr('font-size', 11).attr('font-weight', 700).attr('fill', COLORS.ink)
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5)
        .attr('pointer-events', 'none').attr('visibility', 'hidden');

      let dragAge = f.current.retireAge;
      let dragSpend = f.current.spending;
      handle.call(
        d3.drag()
          .on('start', () => handle.style('cursor', 'grabbing'))
          .on('drag', (e) => {
            const px = Math.max(0, Math.min(iw, e.x));
            const py = Math.max(0, Math.min(ih, e.y));
            const nearSpend = f.spendings.reduce((a, b) => (Math.abs(sx(b) - px) < Math.abs(sx(a) - px) ? b : a));
            const nearAge = f.ages.reduce((a, b) => (Math.abs(y(b) + y.bandwidth() / 2 - py) < Math.abs(y(a) + y.bandwidth() / 2 - py) ? b : a));
            dragSpend = nearSpend;
            dragAge = nearAge;
            const nx = sx(nearSpend);
            const ny = y(nearAge) + y.bandwidth() / 2;
            handle.attr('transform', `translate(${nx},${ny})`);
            const sr = at.get(`${nearAge}|${nearSpend}`) ?? 0;
            dragLabel
              .attr('visibility', 'visible')
              .attr('x', Math.min(iw - 110, Math.max(4, nx + 10)))
              .attr('y', Math.max(14, ny - 10))
              .text(`${nearAge}歲・月${vm.compact(nearSpend / 12)} → ${(sr * 100).toFixed(0)}%`);
          })
          .on('end', () => {
            handle.style('cursor', 'grab');
            dragLabel.attr('visibility', 'hidden');
            if (dragAge !== f.current.retireAge || dragSpend !== f.current.spending) {
              controller.update({ retireAge: dragAge, spending: dragSpend });
            }
          }),
      );

      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).tickSize(0).tickPadding(6).tickFormat((a) => `${a} 歲`));
      const step = x.step();
      const every = Math.max(1, Math.ceil(58 / step));
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
        .call(d3.axisBottom(x).tickSize(0).tickPadding(6).tickValues(f.spendings.filter((_, i) => i % every === 0)).tickFormat((s) => f.spendLabels[f.spendings.indexOf(s)]))
        .call((s) => s.append('text').attr('x', iw).attr('y', 30).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('每月基本支出'));
      g.append('text').attr('x', -left + 4).attr('y', -6).attr('font-size', 11).attr('fill', COLORS.quiet).text('退休年齡');
    },
  };
}

function legend() {
  const box = document.createElement('div');
  box.className = 'legend v8-legend';
  box.setAttribute('aria-label', '成功率色階');
  const labels = ['< 50%', '50–70%', '70–85%', '85–90%', '90–95%', '95–99%', '≥ 99%'];
  FILL.forEach((c, i) => {
    const item = document.createElement('span');
    const sw = document.createElement('i');
    sw.style.background = c;
    item.append(sw, labels[i]);
    box.append(item);
  });
  return box;
}
