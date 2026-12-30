// Shared chart scaffolding: responsive SVG via viewBox, axes in 萬 and 歲.
import * as d3 from 'd3';
import { widthOf } from '../shared/dom.js';

export function makeSvg(container, { height = 220, margin = { top: 12, right: 14, bottom: 26, left: 46 }, label = '' } = {}) {
  const width = Math.min(widthOf(container, 360), 900);
  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('preserveAspectRatio', 'xMidYMid meet')
    .attr('class', 'chart-svg')
    .attr('role', 'img')
    .attr('aria-label', label);
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
  return { svg, g, w: width - margin.left - margin.right, h: height - margin.top - margin.bottom, width, height, margin };
}

export function wanTick(v) {
  if (v >= 10000) return `${d3.format('.2~f')(v / 10000)} 億`;
  return `${d3.format(',')(v)}`;
}

export function axes(g, x, y, w, h, { xLabel = '歲', yLabel = '萬' } = {}) {
  const xa = g
    .append('g')
    .attr('class', 'axis x-axis')
    .attr('transform', `translate(0,${h})`)
    .call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(w / 60))).tickFormat((d) => `${d}`));
  xa.append('text').attr('class', 'axis-label').attr('x', w).attr('y', 22).attr('text-anchor', 'end').text(xLabel);
  const ya = g.append('g').attr('class', 'axis y-axis').call(d3.axisLeft(y).ticks(4).tickFormat(wanTick));
  ya.append('text').attr('class', 'axis-label').attr('x', 0).attr('y', -4).attr('text-anchor', 'start').attr('dx', -40).text(yLabel);
}

/**
 * 自己的資產線：退休那年年初一個點，之後每一年年底一個點（畫在下一個年齡上），值是淨資產（存款 − 欠款）。
 * 和引擎的 assetLine 同一個規則；點數 = 年數 + 1。
 */
export function ownLine(hist = []) {
  if (!hist.length) return [];
  const pts = [{ age: hist[0].age, assets: hist[0].start ? hist[0].start.assets : hist[0].assets, yearIndex: -1 }];
  for (const d of hist) pts.push({ age: d.age + 1, assets: d.net ?? d.assets, yearIndex: d.yearIndex, stockReturn: d.stockReturn });
  return pts;
}

/** 資產軸的下限：有欠款時往下延伸到最低的淨資產。 */
export function assetMin(values = []) {
  const lo = d3.min(values) ?? 0;
  return lo < 0 ? lo * 1.15 : 0;
}

/** 欠款的那一段：0 的那條線。 */
export function zeroLine(g, y, w) {
  if (y.domain()[0] < 0) g.append('line').attr('class', 'zero-line').attr('x1', 0).attr('x2', w).attr('y1', y(0)).attr('y2', y(0));
}

/** Upper bound for an asset axis that keeps the band readable (outliers get clipped). */
export function assetMax(band, extra = []) {
  const p90 = d3.max(band || [], (d) => d.p90) || 0;
  const ex = d3.max(extra) || 0;
  return Math.max(10, p90 * 1.15, Math.min(ex, p90 * 2 || ex)) || 100;
}

export function clipPath(svg, g, w, h) {
  const id = `clip-${Math.random().toString(36).slice(2, 9)}`;
  svg.append('defs').append('clipPath').attr('id', id).append('rect').attr('width', w).attr('height', h + 1).attr('y', -1);
  return `url(#${id})`;
}

export function bandLayers(g, band, x, y) {
  const outer = d3.area().x((d) => x(d.age)).y0((d) => y(d.p10)).y1((d) => y(d.p90)).curve(d3.curveMonotoneX);
  const inner = d3.area().x((d) => x(d.age)).y0((d) => y(d.p25)).y1((d) => y(d.p75)).curve(d3.curveMonotoneX);
  const mid = d3.line().x((d) => x(d.age)).y((d) => y(d.p50)).curve(d3.curveMonotoneX);
  g.append('path').attr('class', 'band-outer').attr('d', outer(band));
  g.append('path').attr('class', 'band-inner').attr('d', inner(band));
  g.append('path').attr('class', 'band-mid').attr('d', mid(band));
}
