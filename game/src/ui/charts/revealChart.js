// Ending: your line turns red among 100 gray lines, with money-out and death markers.
import * as d3 from 'd3';
import { makeSvg, axes, assetMax, clipPath } from './base.js';

export function drawRevealChart(container, { lives = [], band = [], state }) {
  container.innerHTML = '';
  const { svg, g, w, h } = makeSvg(container, { height: 240, label: '100 條平行人生中，你的那一條' });
  const hist = state.history || [];
  const allAges = lives.flatMap((l) => (l.assetsByAge || []).map((d) => d.age)).concat(hist.map((d) => d.age));
  const startAge = hist[0]?.age ?? d3.min(allAges);
  const x = d3.scaleLinear().domain([startAge, d3.max(allAges) || startAge + 30]).range([0, w]);
  const y = d3.scaleLinear().domain([0, assetMax(band.filter((d) => d.age >= startAge), hist.map((d) => d.assets))]).range([h, 0]).nice();
  const plot = g.append('g').attr('clip-path', clipPath(svg, g, w, h));
  const line = d3.line().x((d) => x(d.age)).y((d) => y(d.assets));
  plot
    .append('g')
    .selectAll('path')
    .data(lives)
    .join('path')
    .attr('class', 'gray-line')
    .attr('d', (d) => line((d.assetsByAge || []).filter((p) => p.age >= startAge)));
  plot.append('path').attr('class', 'own-line').attr('d', line(hist));
  const ending = state.ending || {};
  const moneyOutAge = ending.moneyOutAge ?? state.moneyOutAge;
  const notes = [];
  if (moneyOutAge !== null && moneyOutAge !== undefined) {
    g.append('line').attr('class', 'mark-moneyout').attr('x1', x(moneyOutAge)).attr('x2', x(moneyOutAge)).attr('y1', 0).attr('y2', h);
    g.append('text').attr('class', 'mark-label moneyout').attr('x', x(moneyOutAge) + 4).attr('y', 12).text(`${moneyOutAge} 歲錢用完`);
    notes.push(`${moneyOutAge} 歲錢用完`);
  }
  const deathAge = ending.deathAge;
  const last = hist.at(-1);
  if (deathAge !== undefined && last) {
    const cx = x(deathAge);
    const cy = y(Math.min(last.assets, y.domain()[1]));
    g.append('text').attr('class', 'mark-death').attr('x', cx).attr('y', cy + 5).attr('text-anchor', 'middle').text('✕');
    g.append('text').attr('class', 'mark-label death').attr('x', Math.min(cx, w - 4)).attr('y', Math.max(cy - 10, 24)).attr('text-anchor', 'end').text(`${deathAge} 歲離開`);
    notes.push(`${deathAge} 歲離開`);
  }
  axes(g, x, y, w, h);
  svg.attr('aria-label', `100 條平行人生中，你的那一條變成紅色。${notes.join('，')}`);
}
