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

controller.subscribe((vm) => {
  if (vm.error) {
    document.getElementById('v0').innerHTML = `<p class="error">⚠ ${vm.error.message}</p>`;
    console.error(vm.error);
    return;
  }
  history.replaceState(null, '', encodeHash(vm.inputs, INITIAL_INPUTS) || location.pathname + location.search);
  panel.sync(vm);
  renderSummary(document.getElementById('v0'), vm);
  views.forEach((v) => v.update(vm));
  document.getElementById('foot').textContent =
    vm.dataset.id === 'tw'
      ? `資料：${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}（證交所加權指數與報酬指數、中央銀行利率、主計總處 CPI）。現金 = 一年期存款利率。本網站為課程研究原型，不構成投資建議。`
      : `資料：${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}（Robert J. Shiller, ie_data.xls）。現金假設實質報酬 0%。本網站為課程研究原型，不構成投資建議。`;
});

window.addEventListener('hashchange', () => controller.update(decodeHash(location.hash)));
controller.refresh();
