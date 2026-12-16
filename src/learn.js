/**
 * Entry point for learn.html (方法與資料). Static content lives in the HTML;
 * this module only styles the page and drives the "same success rate, three
 * encodings" demo, plus the Taiwan open-data charts. It does not run any simulation.
 */
import * as d3 from 'd3';
import './ui/styles.css';
import './ui/learn.css';
import { COLORS } from './ui/views/common.js';
import { iconLayout } from './ui/learnDemo.js';
import { drawSurvival, drawDependency, drawClaimAges, drawReturnHeatmap } from './ui/learnCharts.js';

const N = 100;
const COLS = 10;
const CELL = 22;
const R = 8;

const rateInput = document.getElementById('demo-rate');
const rateOut = document.getElementById('demo-rate-out');
const pctEl = document.getElementById('demo-pct');
const sentenceEl = document.getElementById('demo-sentence');
const layoutBtns = [...document.querySelectorAll('.demo-layout .seg')];

const svg = d3.select('#demo-icons').append('svg')
  .attr('viewBox', `0 0 ${COLS * CELL} ${(N / COLS) * CELL + 18}`)
  .attr('width', COLS * CELL)
  .attr('role', 'img');

let layout = 'sorted';

function render() {
  const rate = Number(rateInput.value);
  const fail = N - rate;
  rateOut.textContent = `${rate}%`;
  pctEl.innerHTML = `成功率 <strong>${rate}%</strong>`;
  sentenceEl.innerHTML =
    `在 100 種可能的未來裡，約有 <strong class="tone-ruin">${fail} 種</strong>會在規劃年齡之前用完錢，` +
    `另外 ${rate} 種撐得過去。`;
  svg.attr('aria-label', `100 個圖示中有 ${fail} 個標成用完錢`);

  const cells = iconLayout(N, fail, layout, 20261210);
  svg.selectAll('circle').data(cells, (d) => d.id).join('circle')
    .attr('r', R)
    .attr('cx', (d) => (d.slot % COLS) * CELL + CELL / 2)
    .attr('cy', (d) => Math.floor(d.slot / COLS) * CELL + CELL / 2)
    .attr('fill', (d) => (d.ruined ? COLORS.ruin : COLORS.survive));

  svg.selectAll('text.legend').data([0]).join('text')
    .attr('class', 'legend')
    .attr('x', 0).attr('y', (N / COLS) * CELL + 14)
    .attr('font-size', 11).attr('fill', COLORS.quiet)
    .text('● 橘色 = 用完錢　● 灰色 = 撐得過去');
}

rateInput.addEventListener('input', render);
layoutBtns.forEach((b) => b.addEventListener('click', () => {
  layout = b.dataset.layout;
  layoutBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  render();
}));

render();

// Section 四: Taiwan open-data charts.
const BASE = import.meta.env?.BASE_URL ?? '/';
const loadJson = (name) => fetch(`${BASE}data/${name}`).then((r) => {
  if (!r.ok) throw new Error(`無法載入資料 ${name}（${r.status}）`);
  return r.json();
});

Promise.all([loadJson('tw_learn.json'), loadJson('tw_annual.json')])
  .then(([learn, annual]) => {
    const drawAll = () => {
      drawSurvival(document.getElementById('chart-survival'), learn.survival);
      drawDependency(document.getElementById('chart-dependency'), learn.dependency);
      drawClaimAges(document.getElementById('chart-claims'), learn.bliAnnuity);
      drawReturnHeatmap(document.getElementById('chart-heatmap'), annual.years);
    };
    drawAll();
    let timer;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(drawAll, 150); });
  })
  .catch((err) => {
    for (const id of ['chart-survival', 'chart-dependency', 'chart-claims', 'chart-heatmap']) {
      const el = document.getElementById(id);
      if (el) el.textContent = err.message;
    }
  });
