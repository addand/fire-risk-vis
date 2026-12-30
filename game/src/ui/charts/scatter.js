// Ending: return-sequence scatter. x = first-decade return of each world, y = lifetime average 財富.
import * as d3 from 'd3';
import { makeSvg } from './base.js';
import { ENDING_COLORS, pct } from '../shared/format.js';

export function drawScatter(container, { lives = [], pathNo, state }) {
  container.innerHTML = '';
  const pts = lives
    .map((l, i) => ({
      pathNo: i + 1,
      x: l.firstDecadeReturn,
      y: i + 1 === pathNo ? state.ending?.averages?.wealth ?? l.ending?.averages?.wealth : l.ending?.averages?.wealth,
      type: i + 1 === pathNo ? state.ending?.type : l.ending?.type,
      mine: i + 1 === pathNo,
    }))
    .filter((p) => typeof p.x === 'number' && typeof p.y === 'number');
  const caption = container.parentElement?.querySelector('.scatter-caption');
  const mine = pts.find((p) => p.mine);
  if (caption && mine) {
    const rank = 1 + pts.filter((p) => p.x > mine.x).length;
    caption.textContent = `你退休頭 10 年的市場報酬（${pct(mine.x, 1)}），在 100 個平行世界裡排第 ${rank} 名（第 1 名最好）。`;
  }
  const { g, w, h } = makeSvg(container, { height: 220, margin: { top: 12, right: 14, bottom: 34, left: 40 }, label: '退休頭 10 年報酬與一生平均財富' });
  if (!pts.length) return;
  const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.x)).nice().range([0, w]);
  const y = d3.scaleLinear().domain([0, 100]).range([h, 0]);
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`).call(d3.axisBottom(x).ticks(5).tickFormat((d) => pct(d)))
    .append('text').attr('class', 'axis-label').attr('x', w).attr('y', 30).attr('text-anchor', 'end').text("退休頭 10 年市場報酬");
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(4))
    .append('text').attr('class', 'axis-label').attr('x', 0).attr('y', -4).attr('dx', -34).attr('text-anchor', 'start').text('一生平均財富');
  g.append('line').attr('class', 'ref-50').attr('x1', 0).attr('x2', w).attr('y1', y(50)).attr('y2', y(50));
  g.selectAll('circle.pt')
    .data(pts.filter((p) => !p.mine))
    .join('circle')
    .attr('class', 'pt')
    .attr('cx', (p) => x(p.x))
    .attr('cy', (p) => y(p.y))
    .attr('r', 3.5)
    .attr('fill', (p) => ENDING_COLORS[p.type] || '#999');
  if (mine) {
    g.append('circle').attr('class', 'pt mine').attr('cx', x(mine.x)).attr('cy', y(mine.y)).attr('r', 7).attr('fill', ENDING_COLORS[mine.type] || '#d9480f');
    g.append('text').attr('class', 'mine-label').attr('x', x(mine.x)).attr('y', y(mine.y) - 11).attr('text-anchor', 'middle').text('你');
  }
}
