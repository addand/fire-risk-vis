/**
 * Composition root: creates the adapters and views and wires them together.
 * No rendering or business rules live here.
 *
 *   repository (fetch) ─┐
 *   link (#hash) ───────┼─> controller ──vm──> panel, KPI bar, V0, charts, footer
 *   panel / charts ─────┘      ^ update(patch)
 */
import './ui/styles.css';
import { createFetchMarketDataRepository } from './adapters/data/fetchMarketDataRepository.js';
import { createController } from './adapters/controller.js';
import { decodeHash, encodeHash } from './adapters/state/urlState.js';
import { planSnapshot, presentPins } from './adapters/presenters/explorePresenter.js';
import { renderPanel } from './ui/controls/panel.js';
import { createHighlight } from './ui/highlight.js';
import { hideTooltip } from './ui/tooltip.js';
import { createCmvBar } from './ui/cmvBar.js';
import { createKpiBar } from './ui/views/kpiBar.js';
import { renderFooter } from './ui/views/footer.js';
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
import { createMethodNotes } from './ui/views/methodNotes.js';
import { decodeVersion } from './adapters/state/versionState.js';
import { originalChartVM, originalFieldPatch } from './adapters/presenters/originalChartVM.js';
import { createOriginalChart } from './ui/versionA/originalChart.js';
import { createVersionSwitch } from './ui/versionSwitch.js';

const $ = (id) => document.getElementById(id);

const controller = createController(createFetchMarketDataRepository(), decodeHash(location.hash));
const highlight = createHighlight();

const panel = renderPanel($('panel'), controller);
const kpiBar = createKpiBar($('kpi-bar'), controller);
const cmvBar = createCmvBar({ bar: $('cmv-bar'), status: $('cmv-status'), clear: $('cmv-clear') }, highlight);
const fanView = createFanChart($('v1'), highlight, controller);
const views = [
  fanView,
  createTailLens($('v2'), highlight),
  createFailureCurve($('v3'), controller, highlight),
  createWithdrawalCurve($('v4'), controller),
  createScenarioChart($('v5')),
  createSequenceRisk($('v6'), highlight),
  createCashflowChart($('v7')),
  createMethodNotes($('method')),
];
const exploreViews = [
  createSavingsPlan($('v11'), controller),
  createFeasibilityMap($('v8'), controller),
  createTornado($('v9')),
  createOrderExperiment($('v10')),
];

// Version A (the classic 4% rule chart) reads the same view model as version B
const versionA = createOriginalChart($('version-a'), controller, { present: originalChartVM, fieldPatch: originalFieldPatch });

let lastVm = null;
const redrawCharts = () => {
  if (!lastVm || lastVm.error) return;
  if (!$('version-a').hidden) versionA.update(lastVm);
  if ($('version-b').hidden) return;
  views.forEach((v) => v.update(lastVm));
  exploreViews.forEach((v) => v.update(lastVm));
};

// Workspace tabs: a chart drawn while hidden has no width, so redraw on show
const tabButtons = Array.from(document.querySelectorAll('#workspace-tabs .ws-tab'));
const tabPanes = Array.from(document.querySelectorAll('.tab-pane'));
function setTab(tab) {
  tabButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  tabPanes.forEach((p) => {
    const show = tab === 'all' || p.dataset.pane === tab;
    p.hidden = !show;
    p.classList.toggle('active', show);
  });
  if (tab !== 'diagnose' && tab !== 'all') fanView.stopHops();
  if ($('version-b').hidden) return;
  requestAnimationFrame(redrawCharts);
}
tabButtons.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// Pinned plans (A/B/C) live only in this page, not in the link
const pins = [];
const MAX_PINS = 3;
function renderV0(vm) {
  renderSummary($('v0'), vm, {
    apply: (patch) => controller.update(patch),
    pin: () => { if (pins.length < MAX_PINS) { pins.push(planSnapshot(vm)); renderV0(vm); } },
    unpin: (i) => { pins.splice(i, 1); renderV0(vm); },
    canPin: pins.length < MAX_PINS,
    pins: pins.length ? presentPins(pins, planSnapshot(vm), vm.money) : null,
  });
}

controller.subscribeStatus(({ busy }) => kpiBar.setBusy(busy));

controller.subscribe((vm) => {
  lastVm = vm;
  if (vm.error) {
    const p = document.createElement('p');
    p.className = 'error';
    p.textContent = `⚠ ${vm.error.message}`;
    $('v0').replaceChildren(p);
    console.error(vm.error);
    return;
  }
  history.replaceState(null, '', encodeHash(vm.inputs) || location.pathname + location.search);
  panel.sync(vm);
  kpiBar.update(vm);
  renderV0(vm);
  cmvBar.update(vm);
  redrawCharts();
  renderFooter($('foot'), vm);
});

controller.subscribeExplore((vm) => {
  if (vm !== lastVm) return;
  renderV0(vm);
  exploreViews.forEach((v) => v.update(vm));
});

// Redraw whenever the views container changes width (viewport resize, pane toggle, scrollbar)
let lastViewsW = 0;
let resizeTimer = null;
const scheduleRedraw = () => {
  const w = $('views')?.clientWidth ?? window.innerWidth;
  if (w === lastViewsW) return;
  lastViewsW = w;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(redrawCharts, 120);
};
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleRedraw).observe($('views'));
else window.addEventListener('resize', scheduleRedraw);

// 版本 A／版本 B: ?view=A or ?view=B locks one version and hides the switch
createVersionSwitch($('version-switch'), decodeVersion(location.search), (version) => {
  const showA = version === 'A';
  $('version-a').hidden = !showA;
  $('version-b').hidden = showA;
  document.body.dataset.version = version;
  hideTooltip();
  if (showA) fanView.stopHops();
  requestAnimationFrame(redrawCharts);
});

window.addEventListener('hashchange', () => controller.update(decodeHash(location.hash)));
controller.refresh();
