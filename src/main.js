/**
 * Composition root: wires the data adapter, Web Worker controller, sticky KPI
 * ribbon, task-driven workspace tabs (including the 2×2 simultaneous CMV
 * Risk Diagnosis Workbench), and D3 + Canvas hybrid views.
 */
import './ui/styles.css';
import { createFetchMarketDataRepository } from './adapters/data/fetchMarketDataRepository.js';
import { createController } from './adapters/controller.js';
import { decodeHash, encodeHash } from './adapters/state/urlState.js';
import { INITIAL_INPUTS } from './application/inputs.js';
import { renderPanel } from './ui/controls/panel.js';
import { createHighlight } from './ui/highlight.js';
import { showTooltip, hideTooltip } from './ui/tooltip.js';
import { createIconArray } from './ui/views/common.js';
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
import { planSnapshot, presentPins } from './adapters/presenters/explorePresenter.js';

const repo = createFetchMarketDataRepository();
const controller = createController(repo, decodeHash(location.hash));
const highlight = createHighlight();

const panel = renderPanel(document.getElementById('panel'), controller);
const fanView = createFanChart(document.getElementById('v1'), highlight, controller);
const views = [
  fanView,
  createTailLens(document.getElementById('v2'), highlight),
  createFailureCurve(document.getElementById('v3'), controller, highlight),
  createWithdrawalCurve(document.getElementById('v4'), controller),
  createScenarioChart(document.getElementById('v5')),
  createSequenceRisk(document.getElementById('v6'), highlight),
  createCashflowChart(document.getElementById('v7')),
  createMethodNotes(document.getElementById('method')),
];
const exploreViews = [
  createSavingsPlan(document.getElementById('v11'), controller),
  createFeasibilityMap(document.getElementById('v8'), controller),
  createTornado(document.getElementById('v9')),
  createOrderExperiment(document.getElementById('v10')),
];

// Workspace tab management
let activeTab = 'overview';
let lastVm = null;
let workerBusy = false;

const tabButtons = Array.from(document.querySelectorAll('#workspace-tabs .ws-tab'));
const tabPanes = Array.from(document.querySelectorAll('.tab-pane'));

function setTab(tab) {
  activeTab = tab;
  tabButtons.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  tabPanes.forEach((p) => {
    const show = tab === 'all' || p.dataset.pane === tab;
    p.hidden = !show;
    p.classList.toggle('active', show);
  });
  if (tab !== 'diagnose' && tab !== 'all') fanView.stopHops();
  if (lastVm && !lastVm.error) {
    // Redraw newly visible charts at their actual layout width on next frame
    requestAnimationFrame(() => {
      if (!lastVm || lastVm.error) return;
      views.forEach((v) => v.update(lastVm));
      exploreViews.forEach((v) => v.update(lastVm));
    });
  }
}

tabButtons.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// CMV linked selection status bar (in the 2×2 Risk Diagnosis Workbench)
const cmvStatus = document.getElementById('cmv-status');
const cmvClear = document.getElementById('cmv-clear');
const cmvBar = document.getElementById('cmv-bar');
const DEFAULT_CMV_MSG = '在右下角「報酬順序風險」左右拖曳刷選頭 10 年報酬，其餘三張圖會即時同步顯示該群路徑；也可在「資產區間帶」拖曳紫色退休線、在「累積耗盡比例」拖曳紫色上限線。';

function updateCmvBar(pathId = null) {
  const grp = highlight.group;
  if (grp) {
    cmvBar.classList.add('has-selection');
    cmvStatus.textContent = `已連動篩選：${grp.label}`;
    cmvClear.hidden = false;
  } else if (pathId !== null && lastVm?.fan?.paths?.[pathId]) {
    const p = lastVm.fan.paths[pathId];
    cmvBar.classList.add('has-selection');
    cmvStatus.textContent = `單一路徑連動：${p.startYear ? `${p.startYear} 年退休` : `路徑 #${p.id + 1}`}（${p.ruinAge ? `${p.ruinAge} 歲耗盡` : '撐過全期'}）`;
    cmvClear.hidden = false;
  } else {
    cmvBar.classList.remove('has-selection');
    cmvStatus.textContent = DEFAULT_CMV_MSG;
    cmvClear.hidden = true;
  }
}
highlight.onGroup(() => updateCmvBar());
highlight.on((id) => updateCmvBar(id));
cmvClear?.addEventListener('click', () => {
  highlight.setGroup(null);
  highlight.set(null);
});

// Sticky KPI Strip (always visible across tabs)
function renderKpiBar(vm) {
  const bar = document.getElementById('kpi-bar');
  if (!bar || !vm) return;
  const failOutOf100 = Math.round((1 - vm.successRate) * 100);
  const tolOutOf100 = Math.round((1 - vm.inputs.target) * 100);
  const met = vm.successRate >= vm.inputs.target;
  const req = vm.snapshot.required;
  const maxMonth = vm.snapshot.maxSpending / 12;
  const ruinAge = vm.snapshot.medianRuinAge;
  const modeLabel = vm.inputs.returnMode === 'forward' ? '機構保守預估' : '照過去50年';

  bar.innerHTML = '';
  const iconWrap = document.createElement('div');
  iconWrap.className = 'kpi-icon';
  iconWrap.append(createIconArray({ failOutOf100, targetFailOutOf100: tolOutOf100, cell: 3.6, gap: 1 }));
  bar.append(iconWrap);

  const items = [
    {
      label: `成功率（目標 ${Math.round(vm.inputs.target * 100)}%）`,
      value: `${(vm.successRate * 100).toFixed(1)}%`,
      tone: met ? 'goal' : 'ruin',
    },
    ...(req !== null
      ? [{ label: '達標每月要存', value: vm.money(req), tone: req <= vm.inputs.monthlySave ? 'goal' : 'ruin' }]
      : []),
    { label: '達標每月最多花', value: vm.money(maxMonth), tone: null },
    {
      label: '若耗盡・中位年齡',
      value: ruinAge === null ? '全數撐過' : `${Number.isInteger(ruinAge) ? ruinAge : ruinAge.toFixed(1)} 歲`,
      tone: ruinAge === null ? 'goal' : null,
    },
  ];

  const metrics = document.createElement('div');
  metrics.className = 'kpi-metrics';
  for (const it of items) {
    const box = document.createElement('div');
    box.className = 'kpi-item';
    const sm = document.createElement('small');
    sm.textContent = it.label;
    const st = document.createElement('strong');
    if (it.tone) st.className = `tone-${it.tone}`;
    st.textContent = it.value;
    box.append(sm, st);
    metrics.append(box);
  }
  bar.append(metrics);

  const badges = document.createElement('div');
  badges.className = 'kpi-badges';

  const isReal = vm.inputs.display !== 'nominal';
  const inflBtn = document.createElement('button');
  inflBtn.type = 'button';
  inflBtn.className = `kpi-infl${isReal ? '' : ' is-nominal'}`;
  inflBtn.textContent = isReal ? '已扣通膨・今天物價' : '未扣通膨・帳面金額';
  const inflTip = isReal
    ? '<strong>實質購買力（預設）</strong><br>所有金額已扣掉歷年物價上漲（CPI），以「今天買得到多少東西」來算。<br><small>點一下可切換為未扣通膨的帳面金額</small>'
    : '<strong>名目帳面金額</strong><br>未來存摺上看到的數字（未扣掉通膨縮水）。<br><small>點一下可切回「已扣通膨・今天物價」</small>';
  inflBtn.addEventListener('mouseenter', (e) => showTooltip(e, inflTip));
  inflBtn.addEventListener('mouseleave', hideTooltip);
  inflBtn.addEventListener('click', () => {
    hideTooltip();
    controller.update({ display: isReal ? 'nominal' : 'real' });
  });

  const badge = document.createElement('span');
  badge.className = `kpi-mode${workerBusy ? ' busy' : ''}`;
  badge.textContent = workerBusy ? '運算中…' : `${modeLabel}・${vm.inputs.retireAge}歲退`;
  badges.append(inflBtn, badge);
  bar.append(badges);
}

controller.subscribeStatus(({ busy }) => {
  workerBusy = busy;
  const badge = document.querySelector('#kpi-bar .kpi-mode');
  if (badge && lastVm) {
    badge.classList.toggle('busy', busy);
    const modeLabel = lastVm.inputs.returnMode === 'forward' ? '機構保守預估' : '照過去50年';
    badge.textContent = busy ? '運算中…' : `${modeLabel}・${lastVm.inputs.retireAge}歲退`;
  }
});

// Pinned plans (A/B/C) live only in this page, not in the link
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
  renderKpiBar(vm);
  renderV0(vm);
  highlight.setGroup(null, { silent: true });
  updateCmvBar(null);
  views.forEach((v) => v.update(vm));
  exploreViews.forEach((v) => v.update(vm));
  renderFooter(document.getElementById('foot'), vm);
});

function renderFooter(el, vm) {
  const data =
    vm.dataset.id === 'tw'
      ? `${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}：美股、美債為 Robert J. Shiller ie_data.xls 乘上央行新臺幣匯率（不避險，股息利息先扣 30% 美國預扣稅）；台股為證交所加權指數與報酬指數；定存為央行一年期存款利率；通膨為主計總處 CPI。`
      : `${vm.dataset.name} ${vm.dataset.firstYear}–${vm.dataset.lastYear}（Robert J. Shiller, ie_data.xls）；現金假設實質報酬 0%。`;
  const rules =
    vm.dataset.id === 'tw'
      ? '勞保、國保、勞退與健保保費依 2026 年現行規定；生命表為內政部 114 年簡易生命表；老年醫療加成與長照金額是估計值。美國遺產稅、海外所得最低稅負與二代健保補充保費未計入。'
      : '';
  el.innerHTML = `
    <p class="disclaimer"><strong>本網站是資訊視覺化課程的研究原型，不構成投資、保險或退休規劃建議。</strong>結果是依你輸入的假設算出的模擬，不保證未來報酬；重大決定請諮詢合格專業人士。</p>
    <p>資料：${data}</p>
    ${rules ? `<p>制度假設：${rules}</p>` : ''}
    <p>前瞻報酬假設參考 J.P. Morgan 2027 LTCMA 與 Vanguard 2026 展望（台股採長期股票實質共識 5%）。資料出處與公式的白話說明見「5. 方法與來源」分頁。</p>`;
}

// Redraw whenever the views container changes width (viewport resize, pane toggle, scrollbar)
let lastViewsW = 0;
let resizeTimer = null;
const scheduleRedraw = () => {
  const w = document.getElementById('views')?.clientWidth ?? window.innerWidth;
  if (w === lastViewsW) return;
  lastViewsW = w;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (lastVm && !lastVm.error) {
      views.forEach((v) => v.update(lastVm));
      exploreViews.forEach((v) => v.update(lastVm));
    }
  }, 120);
};
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(scheduleRedraw).observe(document.getElementById('views'));
} else {
  window.addEventListener('resize', scheduleRedraw);
}

controller.subscribeExplore((vm) => {
  if (vm !== lastVm) return;
  renderV0(vm);
  exploreViews.forEach((v) => v.update(vm));
});

window.addEventListener('hashchange', () => controller.update(decodeHash(location.hash)));
controller.refresh();
