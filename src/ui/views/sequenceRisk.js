import * as d3 from 'd3';
import { card, COLORS, MARGIN } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V6: sequence-of-returns risk — first-10-year real return vs terminal balance. */
export function createSequenceRisk(root, highlight) {
  let dots = null;
  highlight.on((id) => {
    if (!dots) return;
    dots.attr('stroke', (p) => (p.id === id ? COLORS.ink : 'none')).attr('stroke-width', 2)
      .filter((p) => p.id === id).raise();
  });
  return {
    update(vm) {
      const pts = vm.sequenceRisk.points;
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v6.eyebrow ?? '',
        title: vm.titles?.v6.title ?? 'V6　報酬順序風險：退休頭 10 年的報酬決定結局',
        hint: '每個點是一條模擬路徑。橘點是耗盡的路徑，畫在 0 以下的帶狀區。頭 10 年報酬差的路徑幾乎都失敗。最高 2% 的期末資產貼在上緣。',
        height: 300,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom - 6;
      const ruinBand = 28;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.earlyReturn)).nice().range([0, iw]);
      // cap at the 98th percentile so a few extreme paths don't flatten the rest; they sit on the top edge
      const yCap = d3.quantile(pts.map((p) => p.terminal).sort(d3.ascending), 0.98) || 1;
      const y = d3.scaleLinear().domain([0, yCap]).nice().range([ih - ruinBand, 0]).clamp(true);
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
      g.append('rect').attr('x', 0).attr('y', ih - ruinBand + 6).attr('width', iw).attr('height', ruinBand - 6).attr('fill', COLORS.ruin).attr('opacity', 0.07);
      g.append('text').attr('x', iw - 4).attr('y', ih - 6).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.ruin).text('耗盡');
      if (x.domain()[0] < 0) {
        g.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.axis).attr('stroke-dasharray', '3 3');
      }
      const jitter = d3.randomLcg(42);
      const r = pts.length > 500 ? 2.5 : 4;
      dots = g.selectAll('circle').data(pts).join('circle')
        .attr('cx', (p) => x(p.earlyReturn))
        .attr('cy', (p) => (p.ruined ? ih - ruinBand + 10 + jitter() * (ruinBand - 14) : y(p.terminal)))
        .attr('r', r)
        .attr('fill', (p) => (p.ruined ? COLORS.ruin : COLORS.blue))
        .attr('fill-opacity', pts.length > 500 ? 0.5 : 0.8)
        .on('mouseenter', (e, p) => {
          highlight.set(p.id);
          showTooltip(e, `${p.startYear ? `${p.startYear} 年退休<br>` : ''}頭 10 年年化實質報酬 ${(p.earlyReturn * 100).toFixed(1)}%<br>${p.ruined ? '資金耗盡' : `期末資產 ${vm.money(p.terminal)}`}`);
        })
        .on('mouseleave', () => { highlight.set(null); hideTooltip(); });
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('.0%')))
        .call((s) => s.append('text').attr('x', iw).attr('y', 32).attr('fill', COLORS.quiet).attr('text-anchor', 'end').text('退休後前 10 年的年化實質報酬'));
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));
    },
  };
}
