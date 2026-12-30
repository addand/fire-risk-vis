// Page 2: fan band + 100 identical thin gray lines (nobody knows which one is you yet).
import * as d3 from 'd3';
import { makeSvg, axes, assetMax, clipPath, bandLayers } from './base.js';

export function drawFanChart(container, { lives = [], band = [], height = 230, axes: showAxes = true, label = '100 個平行的你的資產區間帶與 100 條灰線' }) {
  container.innerHTML = '';
  const margin = showAxes ? undefined : { top: 6, right: 6, bottom: 6, left: 6 };
  const { svg, g, w, h } = makeSvg(container, { height, label, ...(margin ? { margin } : {}) });
  if (!band.length) return;
  const x = d3.scaleLinear().domain(d3.extent(band, (d) => d.age)).range([0, w]);
  const y = d3.scaleLinear().domain([0, assetMax(band)]).range([h, 0]).nice();
  const clip = clipPath(svg, g, w, h);
  const plot = g.append('g').attr('clip-path', clip);
  bandLayers(plot, band, x, y);
  const line = d3.line().x((d) => x(d.age)).y((d) => y(d.assets));
  plot
    .append('g')
    .attr('class', 'gray-lines')
    .selectAll('path')
    .data(lives)
    .join('path')
    .attr('class', 'gray-line')
    .attr('d', (d) => line(d.assetsByAge || []));
  if (showAxes) axes(g, x, y, w, h);
}
