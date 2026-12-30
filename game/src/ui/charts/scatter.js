// Ending: return-sequence scatter. x = 退休頭 10 年的大盤報酬（環境運氣，照開局股債比例；不是個人帳戶實際報酬）, y = lifetime average 財富.
import * as d3 from 'd3';
import { makeSvg } from './base.js';
import { pct } from '../shared/format.js';
import { OTHER_COLOR } from '../shared/palette.js';

export function drawScatter(container, { lives = [], pathNo, state, colorOf = () => OTHER_COLOR }) {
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
    caption.textContent = `你退休頭 10 年遇到的大盤報酬是每年 ${pct(mine.x, 1)}（照你開局的股債比例算），在 100 個平行世界裡排第 ${rank} 名（第 1 名最好）。這是環境給的運氣，不是你帳戶實際賺到的。`;
  }
  const { g, w, h } = makeSvg(container, { height: 230, margin: { top: 26, right: 14, bottom: 34, left: 40 }, label: '退休頭 10 年大盤報酬與一生平均財富' });
  if (!pts.length) return;
  const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.x)).nice().range([0, w]);
  const y = d3.scaleLinear().domain([0, 100]).range([h, 0]);
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${h})`).call(d3.axisBottom(x).ticks(5).tickFormat((d) => pct(d)))
    .append('text').attr('class', 'axis-label').attr('x', w).attr('y', 30).attr('text-anchor', 'end').text('退休頭 10 年大盤報酬（環境運氣）');
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(4))
    .append('text').attr('class', 'axis-label y-title').attr('x', 0).attr('y', -16).attr('dx', -34).attr('text-anchor', 'start').text('一生平均財富');
  g.append('line').attr('class', 'ref-50').attr('x1', 0).attr('x2', w).attr('y1', y(50)).attr('y2', y(50));
  g.selectAll('circle.pt')
    .data(pts.filter((p) => !p.mine))
    .join('circle')
    .attr('class', 'pt')
    .attr('cx', (p) => x(p.x))
    .attr('cy', (p) => y(p.y))
    .attr('r', 3.5)
    .attr('fill', (p) => colorOf(p.type));
  if (mine) {
    g.append('circle').attr('class', 'pt mine').attr('cx', x(mine.x)).attr('cy', y(mine.y)).attr('r', 7).attr('fill', colorOf(mine.type));
    g.append('text').attr('class', 'mine-label').attr('x', x(mine.x)).attr('y', y(mine.y) - 11).attr('text-anchor', 'middle').text('你');
  }
}
