/**
 * Composition root: the only place that knows every layer. It wires the
 * data adapter into the controller and the controller into the D3 views.
 */
import './ui/styles.css';
import { createFetchMarketDataRepository } from './adapters/data/fetchMarketDataRepository.js';
import { createController } from './adapters/controller.js';
import { decodeHash, encodeHash } from './adapters/state/urlState.js';
import { INITIAL_INPUTS } from './application/inputs.js';
import { renderPanel } from './ui/controls/panel.js';
import { createHighlight } from './ui/highlight.js';
import { renderSummary } from './ui/views/summaryView.js';
import { createFanChart } from './ui/views/fanChart.js';
import { createTailLens } from './ui/views/tailLens.js';
import { createFailureCurve } from './ui/views/failureCurve.js';
import { createWithdrawalCurve } from './ui/views/withdrawalCurve.js';
import { createScenarioChart } from './ui/views/scenarioChart.js';
import { createSequenceRisk } from './ui/views/sequenceRisk.js';
import { createCashflowChart } from './ui/views/cashflowChart.js';
import { createFeasibilityMap } from './ui/views/feasibilityMap.js';
import { createTornado } from './ui/views/tornado.js';
import { createOrderExperiment } from './ui/views/orderExperiment.js';
import { createSavingsPlan } from './ui/views/savingsPlan.js';
import { planSnapshot, presentPins } from './adapters/presenters/explorePresenter.js';

const repo = createFetchMarketDataRepository();
const controller = createController(repo, decodeHash(location.hash));
const highlight = createHighlight();

const panel = renderPanel(document.getElementById('panel'), controller);
const views = [
  createFanChart(document.getElementById('v1'), highlight),
  createTailLens(document.getElementById('v2'), highlight),
  createFailureCurve(document.getElementById('v3'), controller, highlight),
  createWithdrawalCurve(document.getElementById('v4')),
  createScenarioChart(document.getElementById('v5')),
  createSequenceRisk(document.getElementById('v6'), highlight),
  createCashflowChart(document.getElementById('v7')),
];
const exploreViews = [
  createSavingsPlan(document.getElementById('v11'), controller),
  createFeasibilityMap(document.getElementById('v8'), controller),
  createTornado(document.getElementById('v9')),
  createOrderExperiment(document.getElementById('v10')),
];

// pinned plans (A/B/C) live only in this page, not in the link
const pins = [];
const MAX_PINS = 3;
function summaryActions(vm) {
  return {
    apply: (patch) => controller.update(patch),
    pin: () => { if (pins.length < MAX_PINS) { pins.push(planSnapshot(vm)); renderV0(vm); } },
    unpin: (i) => { pins.splice(i, 1); renderV0(vm); },
    canPin: pins.length < MAX_PINS,
    pins: pins.length ? presentPins(pins, planSnapshot(vm), vm.money) : null,
  };
}
function renderV0(vm) {
  renderSummary(document.getElementById('v0'), vm, summaryActions(vm));
}

let lastVm = null;
controller.subscribe((vm) => {
  lastVm = vm;
  if (vm.error) {
    const p = document.createElement('p');
    p.className = 'error';
    p.textContent = `⚠ ${vm.error.message}`;
    document.getElementById('v0').replaceChildren(p);
    console.error(vm.error);
    return;
  }
  history.replaceState(null, '', encodeHash(vm.inputs, INITIAL_INPUTS) || location.pathname + location.search);
  panel.sync(vm);
  renderV0(vm);
  highlight.setGroup(null, { silent: true }); // a new run has new paths, so an old V6 selection no longer applies
  views.forEach((v) => v.update(vm));
  exploreViews.forEach((v) => v.update(vm));
  renderFooter(document.getElementById('foot'), vm);
});

/** Disclaimer, data and assumption sources with their dates (kept visible, not fine print). */
function renderFooter(el, vm) {
  const data =
    vm.dataset.id === 'tw'
      ? `${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}：美股、美債為 Robert J. Shiller ie_data.xls（S&P 綜合指數含息、十年期公債）乘上中央銀行新臺幣對美元匯率（12 月平均）換成新台幣，不避險，股息與利息先扣 30% 美國預扣稅；台股為證交所加權指數與報酬指數；定存為中央銀行一年期存款利率；通膨為主計總處 CPI。`
      : `${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}（Robert J. Shiller, ie_data.xls）；現金假設實質報酬 0%。`;
  const rules =
    vm.dataset.id === 'tw'
      ? '勞保、國保、勞退與健保保費依 2026 年現行規定，只算申請金額，不考慮修法；生命表為內政部 114 年簡易生命表；老年醫療加成與長照金額是估計值。美國遺產稅（非美國人持有美國註冊資產超過 6 萬美元的部分）、海外所得最低稅負與二代健保補充保費沒有算進去。'
      : '';
  el.innerHTML = `
    <p class="disclaimer"><strong>本網站是資訊視覺化課程的研究原型，不構成投資、保險或退休規劃建議。</strong>結果是依你輸入的假設算出的模擬，不保證未來報酬；重大決定請諮詢合格的專業人士。</p>
    <p>資料：${data}</p>
    ${rules ? `<p>制度假設：${rules}</p>` : ''}
    <p>前瞻報酬假設參考 J.P. Morgan 2027 年長期資本市場假設、2025 年底的公債殖利率與存款利率、2025 年 CPI；資料與假設最後檢查於 2026 年 12 月。完整來源見<a href="./learn.html">方法與資料</a>。</p>`;
}

// Redraw at the new width when a phone turns or the window is resized (same results, no new simulation).
let lastWidth = window.innerWidth;
let resizeTimer = null;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return; // mobile browsers fire resize when the address bar hides
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (lastVm && !lastVm.error) { views.forEach((v) => v.update(lastVm)); exploreViews.forEach((v) => v.update(lastVm)); } }, 150);
});

controller.subscribeExplore((vm) => {
  if (vm !== lastVm) return;
  renderV0(vm);
  exploreViews.forEach((v) => v.update(vm));
});

window.addEventListener('hashchange', () => controller.update(decodeHash(location.hash)));
controller.refresh();
