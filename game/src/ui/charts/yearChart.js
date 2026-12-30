// Page 3: faint band background, own asset line growing year by year, crash/labor/care markers,
// dashed line marking "now" (right side is the future that hasn't happened).
import * as d3 from 'd3';
import { makeSvg, axes, assetMax, clipPath, bandLayers } from './base.js';

const MARKER_LABELS = { crash: '大跌', boom: '狂潮', labor: '勞保', care: '照顧', moneyOut: '錢用完', legend: '傳說' };

export function drawYearChart(container, state, band = [], { height = 200 } = {}) {
  container.innerHTML = '';
  const hist = state.history || [];
  const { svg, g, w, h } = makeSvg(container, { height, label: '你的資產線' });
  const startAge = hist[0]?.age ?? state.inputs?.retireAge ?? state.age;
  const bandIn = band.filter((d) => d.age >= startAge);
  const lastAge = Math.max(d3.max(bandIn, (d) => d.age) || startAge + 30, (hist.at(-1)?.age ?? startAge) + 1);
  const x = d3.scaleLinear().domain([startAge, lastAge]).range([0, w]);
  const y = d3.scaleLinear().domain([0, assetMax(bandIn, hist.map((d) => d.assets))]).range([h, 0]).nice();
  const plot = g.append('g').attr('clip-path', clipPath(svg, g, w, h));
  if (bandIn.length) bandLayers(plot.append('g').attr('class', 'band-faint'), bandIn, x, y);

  const markersByYear = new Map();
  for (const e of state.log || []) if (e.marker) markersByYear.set(`${e.yearIndex}|${e.marker}`, e);

  for (let i = 1; i < hist.length; i++) {
    const a = hist[i - 1];
    const b = hist[i];
    const crash = markersByYear.has(`${b.yearIndex}|crash`) || (typeof b.stockReturn === 'number' && b.stockReturn <= -0.2);
    plot
      .append('line')
      .attr('class', `own-seg${crash ? ' crash' : ''}`)
      .attr('x1', x(a.age))
      .attr('y1', y(a.assets))
      .attr('x2', x(b.age))
      .attr('y2', y(b.assets));
  }
  const byYear = new Map(hist.map((d) => [d.yearIndex, d]));
  const marks = [];
  for (const e of markersByYear.values()) {
    const d = byYear.get(e.yearIndex);
    if (d) marks.push({ ...d, marker: e.marker });
  }
  plot
    .selectAll('circle.marker')
    .data(marks)
    .join('circle')
    .attr('class', (d) => `marker marker-${d.marker}`)
    .attr('cx', (d) => x(d.age))
    .attr('cy', (d) => y(d.assets))
    .attr('r', 4)
    .append('title')
    .text((d) => `${d.age} 歲 ${MARKER_LABELS[d.marker] || ''}`);
  const now = hist.at(-1);
  if (now) {
    g.append('line').attr('class', 'now-line').attr('x1', x(now.age)).attr('x2', x(now.age)).attr('y1', 0).attr('y2', h);
    g.append('circle').attr('class', 'now-dot').attr('cx', x(now.age)).attr('cy', y(Math.min(now.assets, y.domain()[1]))).attr('r', 5);
    if (x(now.age) < w - 70) g.append('text').attr('class', 'future-label').attr('x', x(now.age) + 6).attr('y', 12).text('未來還沒發生');
  }
  axes(g, x, y, w, h);
}
