/**
 * Charts of Taiwan open data on learn.html (方法與資料, section 四).
 * Data: public/data/tw_learn.json (built by scripts/preprocess_learn.py)
 * and public/data/tw_annual.json (the calculator's own Taiwan market data).
 */
import * as d3 from 'd3';
import { COLORS } from './views/common.js';
import { showTooltip, hideTooltip } from './tooltip.js';

export const SEX_COLORS = { male: COLORS.blue, female: COLORS.goal };
const SEX_LABEL = { male: '男性', female: '女性' };
const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;

/** (1 + nominal) / (1 + inflation) - 1 */
export function realReturn(nominal, inflation) {
  return (1 + nominal) / (1 + inflation) - 1;
}

/** Heatmap rows from tw_annual.json years: real stock/bond/cash returns and inflation. */
export function heatmapRows(years) {
  const real = (key) => years.map((y) => ({ year: y.year, value: realReturn(y[key], y.inflation) }));
  return [
    { id: 'stock', label: '股票（實質）', kind: 'return', cells: real('stock') },
    { id: 'bond', label: '債券（實質）', kind: 'return', cells: real('bond') },
    { id: 'cash', label: '定存（實質）', kind: 'return', cells: real('cash') },
    { id: 'inflation', label: '通膨', kind: 'inflation', cells: years.map((y) => ({ year: y.year, value: y.inflation })) },
  ];
}

/**
 * Keep the age bands from `first` to `last` (inclusive) and fold every later
 * band into one "<last+1> 歲以上" bar, so near-zero bars do not crowd the chart.
 */
export function foldBands(bands, shares, first, last) {
  const i0 = bands.indexOf(first);
  const i1 = bands.indexOf(last);
  if (i0 < 0 || i1 < 0) throw new Error('unknown band');
  const kept = bands.slice(i0, i1 + 1).map((b, k) => ({ band: b, share: shares[i0 + k] }));
  const rest = shares.slice(i1 + 1).reduce((a, b) => a + b, 0);
  const restAge = Number(last.match(/(\d+)\D*$/)[1]) + 1;
  kept.push({ band: `${restAge}歲以上`, share: rest });
  return kept;
}

function frame(root, height, margin) {
  root.querySelector('svg')?.remove();
  const width = Math.max(300, root.clientWidth);
  const svg = d3.select(root).append('svg').attr('width', width).attr('height', height).attr('role', 'img');
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
  return { svg, g, iw: width - margin.left - margin.right, ih: height - margin.top - margin.bottom };
}

function gridY(g, y, iw) {
  g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
}

/** Line chart: chance of being alive at each age, given alive at 65. */
export function drawSurvival(root, survival) {
  const pts = survival.points;
  const margin = { top: 14, right: 74, bottom: 34, left: 44 };
  const { svg, g, iw, ih } = frame(root, 260, margin);
  svg.attr('aria-label', '65 歲的人活到各年齡的機率，男女兩條曲線');
  const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.age)).range([0, iw]);
  const y = d3.scaleLinear().domain([0, 1]).range([ih, 0]);
  gridY(g, y, iw);
  g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0.5)).attr('y2', y(0.5))
    .attr('stroke', COLORS.axis).attr('stroke-dasharray', '4 3');
  g.append('text').attr('x', 4).attr('y', y(0.5) - 5).attr('font-size', 11).attr('fill', COLORS.quiet).text('一半的人');
  for (const sex of ['male', 'female']) {
    const line = d3.line().x((p) => x(p.age)).y((p) => y(p[sex])).curve(d3.curveMonotoneX);
    g.append('path').datum(pts).attr('d', line).attr('fill', 'none').attr('stroke', SEX_COLORS[sex]).attr('stroke-width', 2.5);
    g.selectAll(null).data(pts).join('circle')
      .attr('cx', (p) => x(p.age)).attr('cy', (p) => y(p[sex])).attr('r', 4).attr('fill', SEX_COLORS[sex])
      .attr('stroke', '#fff').attr('stroke-width', 1.5)
      .on('mouseenter', (e, p) => showTooltip(e, `<strong>${SEX_LABEL[sex]}，${p.age} 歲</strong><br>65 歲的人有 ${pct(p[sex])} 活到這個年齡`))
      .on('mouseleave', hideTooltip);
    const last = pts[pts.length - 1];
    g.append('text').attr('x', iw + 6).attr('y', y(last[sex]) + 4).attr('font-size', 12)
      .attr('fill', SEX_COLORS[sex]).attr('font-weight', 600).text(`${SEX_LABEL[sex]} ${pct(last[sex])}`);
  }
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${d} 歲`));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat((d) => pct(d)));
}

/** Line chart: old-age dependency ratio, observed (solid) then projected (dashed, shaded). */
export function drawDependency(root, dependency) {
  const pts = dependency.points;
  const firstProj = dependency.firstProjectedYear;
  const margin = { top: 14, right: 20, bottom: 34, left: 44 };
  const { svg, g, iw, ih } = frame(root, 260, margin);
  svg.attr('aria-label', '老年人口扶養比 1970 到 2075 年，2026 年起為推估');
  const x = d3.scaleLinear().domain(d3.extent(pts, (p) => p.year)).range([0, iw]);
  const y = d3.scaleLinear().domain([0, d3.max(pts, (p) => p.oldAge)]).nice().range([ih, 0]);
  gridY(g, y, iw);
  g.append('rect').attr('x', x(firstProj - 0.5)).attr('width', iw - x(firstProj - 0.5)).attr('y', 0).attr('height', ih)
    .attr('fill', COLORS.shade);
  g.append('text').attr('x', x(firstProj) + 6).attr('y', ih - 8).attr('font-size', 11).attr('fill', COLORS.quiet).text('推估（中推估）');
  const line = d3.line().x((p) => x(p.year)).y((p) => y(p.oldAge));
  const observed = pts.filter((p) => p.year < firstProj);
  const projected = pts.filter((p) => p.year >= firstProj - 1);
  g.append('path').datum(observed).attr('d', line).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2.5);
  g.append('path').datum(projected).attr('d', line).attr('fill', 'none').attr('stroke', COLORS.blue)
    .attr('stroke-width', 2.5).attr('stroke-dasharray', '6 4');
  for (const year of [2025, 2050, 2070]) {
    const p = pts.find((q) => q.year === year);
    if (!p) continue;
    g.append('circle').attr('cx', x(year)).attr('cy', y(p.oldAge)).attr('r', 4).attr('fill', COLORS.ink);
    g.append('text').attr('x', x(year) - 6).attr('y', y(p.oldAge) - 10).attr('text-anchor', 'end')
      .attr('font-size', 11.5).attr('fill', COLORS.ink)
      .text(`${year}：每 ${(100 / p.oldAge).toFixed(1)} 人養 1 位老人`);
  }
  const rule = g.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.axis).attr('opacity', 0);
  g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
    .on('mousemove', (e) => {
      const [mx] = d3.pointer(e);
      const year = Math.round(x.invert(mx));
      const p = pts.find((q) => q.year === year);
      if (!p) return;
      rule.attr('x1', x(year)).attr('x2', x(year)).attr('opacity', 1);
      showTooltip(e, `<strong>${year} 年${p.projected ? '（推估）' : ''}</strong><br>老年人口扶養比 ${p.oldAge.toFixed(1)}<br>約每 ${(100 / p.oldAge).toFixed(1)} 位 15–64 歲人口扶養 1 位 65 歲以上`);
    })
    .on('mouseleave', () => { rule.attr('opacity', 0); hideTooltip(); });
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(Math.max(4, Math.floor(iw / 60))).tickFormat(d3.format('d')));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5));
}

/** Grouped bar chart: share of 勞保老年年金 claims by age band, men vs women. */
export function drawClaimAges(root, bli) {
  const male = foldBands(bli.bands, bli.male.shares, '55–59歲', '70–74歲');
  const female = foldBands(bli.bands, bli.female.shares, '55–59歲', '70–74歲');
  const bands = male.map((d) => d.band);
  const margin = { top: 18, right: 12, bottom: 34, left: 44 };
  const { svg, g, iw, ih } = frame(root, 260, margin);
  svg.attr('aria-label', '勞保老年年金核付件數按年齡分組的比例，男女分開');
  const x0 = d3.scaleBand().domain(bands).range([0, iw]).paddingInner(0.25);
  const x1 = d3.scaleBand().domain(['male', 'female']).range([0, x0.bandwidth()]).padding(0.08);
  const y = d3.scaleLinear().domain([0, 0.7]).range([ih, 0]);
  gridY(g, y, iw);
  const series = { male, female };
  for (const sex of ['male', 'female']) {
    const bars = g.selectAll(null).data(series[sex]).join('g')
      .attr('transform', (d) => `translate(${x0(d.band) + x1(sex)},0)`);
    bars.append('rect').attr('y', (d) => y(d.share)).attr('height', (d) => ih - y(d.share))
      .attr('width', x1.bandwidth()).attr('fill', SEX_COLORS[sex]).attr('rx', 2)
      .on('mouseenter', (e, d) => showTooltip(e, `<strong>${SEX_LABEL[sex]}，${d.band}</strong><br>占老年年金核付件數 ${pct(d.share, 1)}`))
      .on('mouseleave', hideTooltip);
    bars.filter((d) => d.share >= 0.05).append('text').attr('x', x1.bandwidth() / 2).attr('y', (d) => y(d.share) - 4)
      .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', COLORS.ink).text((d) => pct(d.share));
  }
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x0));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat((d) => pct(d)));
  const legend = g.append('g').attr('transform', `translate(${iw - 120},0)`);
  ['male', 'female'].forEach((sex, i) => {
    legend.append('rect').attr('x', i * 60).attr('y', -12).attr('width', 10).attr('height', 10).attr('fill', SEX_COLORS[sex]);
    legend.append('text').attr('x', i * 60 + 14).attr('y', -3).attr('font-size', 12).attr('fill', COLORS.ink).text(SEX_LABEL[sex]);
  });
}

/** Heatmap: one column per year, one row per asset; colour = real annual return (or inflation). */
export function drawReturnHeatmap(root, years) {
  const rows = heatmapRows(years);
  const yearList = years.map((y) => y.year);
  const margin = { top: 8, right: 8, bottom: 56, left: 92 };
  const cell = Math.max(12, Math.floor((Math.max(300, root.clientWidth) - margin.left - margin.right) / yearList.length));
  const width = margin.left + margin.right + cell * yearList.length;
  const rowH = 26;
  const height = margin.top + margin.bottom + rowH * rows.length;
  root.querySelector('svg')?.remove();
  const svg = d3.select(root).append('svg').attr('width', width).attr('height', height).attr('role', 'img')
    .attr('aria-label', `台灣 ${yearList[0]} 到 ${yearList[yearList.length - 1]} 年各資產每年實質報酬與通膨的熱度圖`);
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
  const ret = d3.scaleDiverging((t) => d3.interpolateRdBu(t)).domain([-0.4, 0, 0.4]).clamp(true);
  const infl = d3.scaleSequential(d3.interpolateOranges).domain([0, 0.12]).clamp(true);
  const x = (year) => (year - yearList[0]) * cell;
  rows.forEach((row, i) => {
    g.append('text').attr('x', -8).attr('y', i * rowH + rowH / 2 + 4).attr('text-anchor', 'end')
      .attr('font-size', 12).attr('fill', COLORS.ink).text(row.label);
    g.selectAll(null).data(row.cells).join('rect')
      .attr('x', (c) => x(c.year)).attr('y', i * rowH + (row.kind === 'inflation' ? 4 : 0))
      .attr('width', cell - 1).attr('height', rowH - 2)
      .attr('fill', (c) => (row.kind === 'inflation' ? infl(Math.max(0, c.value)) : ret(c.value)))
      .on('mouseenter', (e, c) => showTooltip(e, `<strong>${c.year} 年 · ${row.label}</strong><br>${row.kind === 'inflation' ? '通膨' : '實質報酬'} ${pct(c.value, 1)}`))
      .on('mouseleave', hideTooltip);
  });
  const axis = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${rows.length * rowH + 4})`);
  yearList.filter((y) => y % 5 === 0).forEach((year) => {
    axis.append('text').attr('x', x(year) + cell / 2).attr('y', 10).attr('text-anchor', 'middle')
      .attr('font-size', 11).attr('fill', COLORS.quiet).text(year);
  });
  const legend = g.append('g').attr('transform', `translate(0,${rows.length * rowH + 26})`);
  const stops = [-0.4, -0.2, 0, 0.2, 0.4];
  stops.forEach((v, k) => {
    legend.append('rect').attr('x', k * 46).attr('width', 44).attr('height', 10).attr('fill', ret(v));
    legend.append('text').attr('x', k * 46 + 22).attr('y', 22).attr('text-anchor', 'middle').attr('font-size', 10.5)
      .attr('fill', COLORS.quiet).text(['≤−40%', '−20%', '0%', '+20%', '≥+40%'][k]);
  });
  legend.append('text').attr('x', stops.length * 46 + 6).attr('y', 9).attr('font-size', 11).attr('fill', COLORS.quiet).text('實質報酬');
  const inflLegend = legend.append('g').attr('transform', `translate(${stops.length * 46 + 70},0)`);
  [0, 0.04, 0.08, 0.12].forEach((v, k) => {
    inflLegend.append('rect').attr('x', k * 36).attr('width', 34).attr('height', 10).attr('fill', infl(v));
    inflLegend.append('text').attr('x', k * 36 + 17).attr('y', 22).attr('text-anchor', 'middle').attr('font-size', 10.5)
      .attr('fill', COLORS.quiet).text(`${Math.round(v * 100)}%${v === 0.12 ? '+' : ''}`);
  });
  inflLegend.append('text').attr('x', 4 * 36 + 6).attr('y', 9).attr('font-size', 11).attr('fill', COLORS.quiet).text('通膨');
}
