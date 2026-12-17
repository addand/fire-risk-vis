import * as d3 from 'd3';
import { card, COLORS, MARGIN, segmented, markStale } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const STEPS = [0.5, 0.7, 0.85, 0.9, 0.95, 0.99];
const FILL = ['#c2410c', '#ea8a5a', '#f5c4a6', '#eef0f2', '#cfe0f1', '#8db7de', '#2563a8'];

/**
 * V8: retirement age × monthly spending → success rate (Monte Carlo grid).
 * Lines mark the 85/90/95/99% levels; the goal line is drawn in the goal
 * colour. Clicking a cell sets that age and spending.
 */
export function createFeasibilityMap(root, controller) {
  return {
    update(vm) {
      const f = vm.explore?.feasibility;
      markStale(root, !vm.explore);
      if (vm.explore && !f) {
        card(root, { eyebrow: 'V8　退休可行性地圖：幾歲退休、每月花多少', title: '這個設定下算不出可行性地圖', hint: '常見原因是歷史資料不夠長：可改用 Monte Carlo 或縮短規劃年齡。' });
        return;
      }
      if (!f) return;
      const { svg, width, hintEl } = card(root, {
        eyebrow: 'V8　退休可行性地圖：幾歲退休、每月花多少',
        title: f.conclusion,
        hint: `每格是一種組合的成功率（${vm.inputs.source === 'mc' ? '模擬路徑' : '歷史循環'}），紫線是你的目標 ${Math.round(f.target * 100)}%，灰線是 85／90／99%；黑點是目前的設定。按一格就改用那個組合（手機上先點一格，再按「套用這個組合」）。${f.assumption}`,
        height: 40 + f.ages.length * 26 + 44,
      });
      const isTw = vm.dataset.id === 'tw';
      const opts = isTw
        ? [[0, '不另計'], [300_000, '30 萬'], [500_000, '50 萬'], [1_000_000, '100 萬']]
        : [[0, '不另計'], [10_000, '$10k'], [20_000, '$20k'], [50_000, '$50k']];
      const ctl = document.createElement('div');
      ctl.className = 'view-option';
      ctl.append('每多工作一年多存：', segmented(opts, vm.inputs.extraSavePerYear ?? 0, (v) => controller.update({ extraSavePerYear: v }), '每多工作一年多存'));
      hintEl.after(ctl);
      ctl.after(legend());

      const W = width();
      svg.attr('width', W);
      const left = MARGIN.left;
      const iw = W - left - MARGIN.right;
      const cellH = 26;
      const ih = f.ages.length * cellH;
      const g = svg.append('g').attr('transform', `translate(${left},${MARGIN.top + 8})`);
      const x = d3.scaleBand().domain(f.spendings).range([0, iw]).padding(0.04);
      const y = d3.scaleBand().domain(f.ages).range([0, ih]).padding(0.04);
      const color = d3.scaleThreshold().domain(STEPS).range(FILL);
      const showText = x.bandwidth() >= 34;
      const cells = g.selectAll('g.cell').data(f.cells).join('g').attr('class', 'cell')
        .attr('transform', (c) => `translate(${x(c.spending)},${y(c.retireAge)})`)
        .style('cursor', 'pointer')
        .on('mouseenter', (e, c) => showTooltip(e, `${c.retireAge} 歲退休、每月 ${vm.money(c.spending / 12)}<br>退休時資產 ${vm.money(c.savings)}<br>成功率 ${(c.successRate * 100).toFixed(1)}%`))
        .on('mouseleave', hideTooltip)
        .on('click', (e, c) => {
          hideTooltip();
          const apply = () => controller.update({ retireAge: c.retireAge, spending: c.spending, savings: c.savings });
          // with a mouse a click applies at once; on a touch screen the first tap only selects,
          // so a stray tap can't replace the whole plan
          if (e.pointerType === 'touch' || window.matchMedia?.('(hover: none)').matches) pick(e.currentTarget, c, apply);
          else apply();
        });
      const bar = document.createElement('div');
      bar.className = 'pick-bar';
      bar.hidden = true;
      svg.node().after(bar);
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
      cells.append('rect').attr('width', x.bandwidth()).attr('height', y.bandwidth()).attr('rx', 2).attr('fill', (c) => color(c.successRate));
      if (showText) {
        cells.append('text').attr('x', x.bandwidth() / 2).attr('y', y.bandwidth() / 2 + 4).attr('text-anchor', 'middle').attr('font-size', 11)
          .attr('fill', (c) => (c.successRate >= 0.99 || c.successRate < 0.5 ? '#fff' : COLORS.ink))
          .text((c) => `${Math.floor(c.successRate * 100)}`);
      }

      // level lines: segments between neighbouring cells on either side of a level
      const at = new Map(f.cells.map((c) => [`${c.retireAge}|${c.spending}`, c.successRate]));
      const step = x.step();
      const half = (step - x.bandwidth()) / 2;
      for (const level of f.levels) {
        const isGoal = Math.abs(level - f.target) < 1e-9;
        const segs = [];
        f.ages.forEach((a, i) => f.spendings.forEach((s, j) => {
          const v = at.get(`${a}|${s}`) >= level;
          const right = f.spendings[j + 1];
          if (right !== undefined && v !== (at.get(`${a}|${right}`) >= level)) {
            const xx = x(right) - half;
            segs.push([xx, y(a) - 1, xx, y(a) + y.step() - 1]);
          }
          const below = f.ages[i + 1];
          if (below !== undefined && v !== (at.get(`${below}|${s}`) >= level)) {
            const yy = y(below) - (y.step() - y.bandwidth()) / 2;
            segs.push([x(s) - half, yy, x(s) - half + step, yy]);
          }
        }));
        g.append('g').selectAll('line').data(segs).join('line')
          .attr('x1', (d) => d[0]).attr('y1', (d) => d[1]).attr('x2', (d) => d[2]).attr('y2', (d) => d[3])
          .attr('stroke', isGoal ? COLORS.goal : COLORS.quiet).attr('stroke-width', isGoal ? 3 : 1.25)
          .attr('stroke-dasharray', isGoal ? null : '3 2').attr('pointer-events', 'none');
      }

      // current plan
      const sx = d3.scaleLinear().domain([f.spendings[0], f.spendings.at(-1)]).range([x(f.spendings[0]) + x.bandwidth() / 2, x(f.spendings.at(-1)) + x.bandwidth() / 2]).clamp(true);
      if (f.ages.includes(f.current.retireAge)) {
        g.append('circle').attr('cx', sx(f.current.spending)).attr('cy', y(f.current.retireAge) + y.bandwidth() / 2).attr('r', 6)
          .attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2).attr('pointer-events', 'none');
      }

      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).tickSize(0).tickPadding(6).tickFormat((a) => `${a} 歲`));
      const every = Math.ceil(60 / step);
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
        .call(d3.axisBottom(x).tickSize(0).tickPadding(6).tickValues(f.spendings.filter((_, i) => i % every === 0)).tickFormat((s) => f.spendLabels[f.spendings.indexOf(s)]))
        .call((s) => s.append('text').attr('x', iw).attr('y', 30).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('每月基本支出'));
      g.append('text').attr('x', -left + 4).attr('y', -6).attr('font-size', 11).attr('fill', COLORS.quiet).text('退休年齡');
    },
  };
}

/** Colour key for the seven success-rate classes. */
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
