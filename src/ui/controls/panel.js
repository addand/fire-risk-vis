import { helpBadge } from '../tooltip.js';
import { RISK_PROFILES } from '../../domain/riskProfiles.js';
import { EVENT_TYPES, MAX_EVENTS, cleanEvents } from '../../application/inputs.js';
import { TEMPLATES, matchingTemplate, mixText } from '../../application/assets.js';
import { FORWARD_PRESETS, matchingPreset, US_BREAKEVEN_INFLATION, NTD_CASH, TW_STOCK_CONSENSUS } from '../../application/forwardAssumptions.js';

/**
 * Realistic one-click Taiwan personas so users and reviewers can immediately
 * explore very different life stages without manually typing 20 fields.
 */
const PERSONAS = [
  {
    id: 'young',
    label: '30 歲起跑',
    sub: '120萬・月存2.5萬',
    patch: {
      currentAge: 30, savings: 1_200_000, monthlySave: 25_000, monthlyIncome: 60_000,
      retireAge: 60, spending: 840_000, planEndAge: 95, liYears: 35,
      lpBalance: 350_000, lpSalary: 60_000, lpSelfPct: 0,
    },
  },
  {
    id: 'mid',
    label: '41 歲中壯年',
    sub: '500萬・月存3萬',
    patch: {
      currentAge: 41, savings: 5_000_000, monthlySave: 30_000, monthlyIncome: 80_000,
      retireAge: 55, spending: 1_080_000, planEndAge: 95, liYears: 30,
      lpBalance: 1_200_000, lpSalary: 80_000, lpSelfPct: 0,
    },
  },
  {
    id: 'near',
    label: '55 歲準退休',
    sub: '2,200萬・60歲退',
    patch: {
      currentAge: 55, savings: 22_000_000, monthlySave: 50_000, monthlyIncome: 120_000,
      retireAge: 60, spending: 1_200_000, planEndAge: 95, liYears: 35,
      lpBalance: 2_800_000, lpSalary: 120_000, lpSelfPct: 0,
    },
  },
];

function matchingPersona(inp) {
  return PERSONAS.find(
    (p) =>
      inp.currentAge === p.patch.currentAge &&
      inp.savings === p.patch.savings &&
      inp.monthlySave === p.patch.monthlySave &&
      inp.retireAge === p.patch.retireAge &&
      inp.spending === p.patch.spending,
  ) ?? null;
}

const SOURCE_LABELS = { mc: '區塊拔靴', student: 't 分布', historical: '歷史循環' };

/**
 * Settings panel. Reads values from the view model and writes changes back
 * through controller.update(). Core fields provide live range sliders for
 * Dynamic Queries exploration while advanced assumptions stay cleanly folded.
 */
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v !== undefined) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined) el.append(c);
  return el;
};

function numberField(controller, { key, label, help, min, max, step, scale = 1, unit = '' }) {
  const input = h('input', { type: 'number', min, max, step, id: `f-${key}` });
  input.addEventListener('change', () => {
    if (input.value.trim() === '') {
      if (key === 'checkAge') controller.update({ checkAge: null });
      return;
    }
    const v = Number(input.value);
    if (Number.isFinite(v)) controller.update({ [key]: v * scale });
    const used = controller.inputs[key];
    input.value = used === null || used === undefined ? '' : +(used / scale).toFixed(4);
  });
  const row = h(
    'div',
    { class: 'field' },
    h('label', { for: `f-${key}` }, label, help ? helpBadge(help) : null),
    h('div', { class: 'input-wrap' }, input, unit ? h('span', { class: unit === '$' ? 'unit unit-money' : 'unit' }, unit === '$' ? '' : unit) : null),
  );
  return { row, sync: (inputs) => {
    if (document.activeElement === input) return;
    input.value = inputs[key] === null || inputs[key] === undefined ? '' : +(inputs[key] / scale).toFixed(4);
  } };
}

/**
 * Synchronized range slider + number field for Dynamic Queries.
 * Dragging emits debounced updates (65ms) to the Web Worker so charts animate
 * responsively without flooding the simulation queue.
 */
function sliderNumberField(controller, { key, label, help, min, max, step, sliderMin, sliderMax, sliderStep, scale = 1, unit = '' }) {
  const input = h('input', { type: 'number', min, max, step, id: `f-${key}` });
  const range = h('input', {
    type: 'range',
    class: 'range-slider',
    min: sliderMin ?? min,
    max: sliderMax ?? max,
    step: sliderStep ?? step,
    'aria-label': `${label}滑桿`,
  });
  let timer = null;
  let dragging = false;
  const commit = (raw, immediate = false) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    clearTimeout(timer);
    if (immediate) controller.update({ [key]: v * scale });
    else timer = setTimeout(() => controller.update({ [key]: v * scale }), 65);
  };
  range.addEventListener('pointerdown', () => { dragging = true; });
  range.addEventListener('pointerup', () => { dragging = false; });
  range.addEventListener('input', () => {
    input.value = range.value;
    commit(range.value, false);
  });
  range.addEventListener('change', () => {
    dragging = false;
    input.value = range.value;
    commit(range.value, true);
  });
  input.addEventListener('change', () => {
    const v = Number(input.value);
    if (Number.isFinite(v)) commit(v, true);
    const used = controller.inputs[key];
    const shown = used === null || used === undefined ? '' : +(used / scale).toFixed(4);
    input.value = shown;
    if (Number.isFinite(Number(shown))) range.value = String(Math.max(Number(range.min), Math.min(Number(range.max), Number(shown))));
  });
  const row = h(
    'div',
    { class: 'field slider-field' },
    h('label', { for: `f-${key}` }, label, help ? helpBadge(help) : null),
    h('div', { class: 'input-wrap' }, input, unit ? h('span', { class: unit === '$' ? 'unit unit-money' : 'unit' }, unit === '$' ? '' : unit) : null),
    range,
  );
  return {
    row,
    sync: (inputs) => {
      const val = inputs[key];
      const shown = val === null || val === undefined ? '' : +(val / scale).toFixed(4);
      if (document.activeElement !== input) input.value = shown;
      if (!dragging && document.activeElement !== range && Number.isFinite(Number(shown))) {
        range.value = String(Math.max(Number(range.min), Math.min(Number(range.max), Number(shown))));
      }
    },
  };
}

function segmented(controller, { key, label, help, options }) {
  const btns = options.map(([value, text]) =>
    h('button', { type: 'button', class: 'seg', onclick: () => controller.update({ [key]: value }) }, text),
  );
  const row = h('div', { class: 'field seg-field' }, h('span', { class: 'label' }, label, help ? helpBadge(help) : null), h('div', { class: 'segs' }, ...btns));
  return {
    row,
    sync: (inputs) => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(inputs[key] === options[i][0]))),
  };
}

/** One line for the closed 退休收入 group, e.g. 「勞保 65 歲起 2.4 萬／月；國保 …」. */
function incomeSummary(vm) {
  const b = vm.benefits;
  const m = vm.money;
  const i = vm.inputs;
  const parts = [];
  if (b && vm.dataset.id === 'tw') {
    if (b.liMonthly > 0) parts.push(`勞保 ${b.liClaimAge} 歲起 ${m(b.liMonthly)}`);
    else if (b.liLump > 0) parts.push(`勞保一次金 ${m(b.liLump)}`);
    if (b.npMonthly > 0) parts.push(`國保 ${m(b.npMonthly)}`);
    if (b.lpLump > 0) parts.push(`勞退一次 ${m(b.lpLump)}`);
    else if (b.lpMonthly > 0) parts.push(`勞退 ${b.lpAge} 歲起 ${m(b.lpMonthly)}${i.lpSelfPct > 0 ? `（自提 ${i.lpSelfPct}%）` : ''}`);
  }
  if (i.pensionMonthly > 0) parts.push(`其他 ${i.pensionClaimAge} 歲起 ${m(i.pensionMonthly)}`);
  return parts.length ? `每月：${parts.join('、')}` : '沒有';
}

export function renderPanel(root, controller) {
  const syncs = [];
  const add = (parent, f) => { parent.append(f.row); syncs.push(f.sync); };
  const body = h('div', { class: 'panel-body', id: 'panel-body' });
  const section = (title, help) => {
    const s = h('section', { class: 'panel-section' }, h('h2', {}, title, help ? helpBadge(help) : null));
    body.append(s);
    return s;
  };
  // collapsible group: closed by default, its summary line says what is inside
  const sums = [];
  const group = (title, help, summarize) => {
    const sum = h('span', { class: 'sum' });
    const head = h('summary', {}, h('h2', {}, title, help ? helpBadge(help) : null), sum);
    head.addEventListener('click', (e) => { if (e.target.closest('.help')) e.preventDefault(); });
    const d = h('details', { class: 'panel-section group' }, head);
    body.append(d);
    sums.push((vm) => { sum.textContent = summarize(vm); });
    return d;
  };

  // on a phone the panel starts folded, so the answer is on the first screen
  const toggle = h('button', { type: 'button', class: 'panel-toggle', 'aria-expanded': 'false', 'aria-controls': 'panel-body' }, '調整設定');
  toggle.addEventListener('click', () => {
    const open = !root.classList.contains('open');
    root.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起設定' : '調整設定';
  });
  root.append(h('h1', {}, '退休資金風險'), h('p', { class: 'sub' }, '拖動滑桿或直接拖曳圖上參考線，即時看風險如何變化'), toggle, body);

  const twOnly = [];
  const fwdOnly = [];
  const addTo = (list, parent, f) => { add(parent, f); list.push(f.row); return f; };
  const derived = (parent, list = null) => {
    const p = h('p', { class: 'derived' });
    parent.append(p);
    if (list) list.push(p);
    return p;
  };

  // Quick personas at the very top for instant exploration
  const personaSec = section('快速試算情境', '點一下套用常見人生階段的預設值，再用下方滑桿微調成你的情況。');
  const personaBtns = PERSONAS.map((p) =>
    h('button', { type: 'button', class: 'risk persona-btn', onclick: () => controller.update(p.patch) },
      h('strong', {}, p.label), h('span', {}, p.sub)),
  );
  personaSec.append(h('div', { class: 'risks' }, ...personaBtns));
  syncs.push((inp) => {
    const match = matchingPersona(inp);
    personaBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(PERSONAS[i] === match)));
  });

  // Goal section
  const goal = section('安全目標', '所有圖上的紫色門檻線與頁首結論句都依這裡計算；也可直接在「累積耗盡比例」或「提領額與成功率」圖上上下拖曳紫線。');
  const riskBtns = Object.values(RISK_PROFILES).map((p) =>
    h('button', { type: 'button', class: 'risk', onclick: () => controller.update({ riskProfile: p.id }) },
      h('strong', {}, p.label), h('span', {}, `${Math.round(p.target * 100)}%`)),
  );
  const riskRow = h('div', { class: 'field' },
    h('span', { class: 'label' }, '風險偏好', helpBadge('以「100 種市場情境中，最多容許幾種在期末前用完錢」來選。保守 99%：最多 1 種；穩健 95%：最多 5 種；積極 85%：最多 15 種。')),
    h('div', { class: 'risks' }, ...riskBtns));
  goal.append(riskRow);
  syncs.push((inp) => riskBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.values(RISK_PROFILES)[i].target === inp.target))));
  add(goal, numberField(controller, { key: 'target', label: '自訂成功率', min: 50, max: 100, step: 1, scale: 0.01, unit: '%' }));

  // Core sliders (Now & Plan)
  const now = section('核心計畫（可拖動滑桿）', '模擬從今天開始：退休前每年存入，退休後每年提領，同一條路徑用同一段連續的市場報酬。');
  const coreSliders = [
    { key: 'currentAge', label: '目前年齡', step: 1, min: 18, max: 80, sliderMin: 22, sliderMax: 65, unit: '歲', help: '模擬從這個年齡開始，並推算出生年決定勞保法定年齡。填成和退休年齡一樣即為「今天退休」。' },
    { key: 'savings', label: '目前資產', unit: '$', step: 100000, min: 0, sliderMin: 0, sliderMax: 30_000_000, sliderStep: 500_000, help: '今天可投資資產（股、債、ETF、定存），不含自住房與勞退專戶。' },
    { key: 'monthlySave', label: '目前每月存', unit: '$', step: 1000, min: 0, sliderMin: 0, sliderMax: 150_000, sliderStep: 2000, help: '退休前每月投入金額（今天購買力，隨物價調整），退休年起停止。' },
    { key: 'retireAge', label: '退休年齡', step: 1, min: 20, max: 80, sliderMin: 40, sliderMax: 70, unit: '歲', help: '也可直接在「風險診斷台」的資產區間帶上左右拖曳紫色退休線。' },
    { key: 'spending', label: '退休年支出', unit: '$', step: 10000, min: 0, sliderMin: 360_000, sliderMax: 2_400_000, sliderStep: 60_000, help: '退休第 1 年基本支出（今天購買力），之後隨 CPI 調整；不含保費與老年加成。' },
    { key: 'planEndAge', label: '規劃到幾歲', step: 1, min: 50, max: 115, sliderMin: 75, sliderMax: 105, unit: '歲', help: '模擬終點年齡；下方會提示生命表只剩 5% 在世的年齡。' },
  ];
  for (const f of coreSliders) add(now, sliderNumberField(controller, f));
  add(now, numberField(controller, { key: 'monthlyIncome', label: '每月稅後收入', unit: '$', step: 1000, min: 0, help: '選填，用來換算儲蓄率。填 0 就不顯示。' }));
  add(now, numberField(controller, { key: 'checkAge', label: '檢查年齡', help: '在「累積耗盡比例」看「到幾歲為止有多少比例耗盡」，留空 = 規劃終點；也可直接拖曳圖上黑色游標。', min: 30, max: 120, step: 1, unit: '歲' }));
  addTo(twOnly, now, segmented(controller, { key: 'sex', label: '生命表', help: '內政部 114 年簡易生命表，用來算「錢比人先走」。女性平均餘命較長，較保守。', options: [['female', '女性'], ['male', '男性']] }));
  const endHint = derived(now, twOnly);

  // Collapsible: Data & Simulation method (moved to progressive disclosure!)
  const data = group('模擬方法與未來報酬估法', null, (vm) => {
    const i = vm.inputs;
    const src = SOURCE_LABELS[i.source] ?? i.source;
    const mode = i.returnMode === 'forward'
      ? `機構保守預估（${matchingPreset(i)?.label ?? '自訂'}）`
      : '照過去 50 年（偏樂觀）';
    return `${src}・${mode}`;
  });
  add(data, segmented(controller, {
    key: 'source', label: '模擬方式',
    help: '資料為 1975–2025 台灣投資人新台幣報酬（51 年）。區塊拔靴（預設）：5 年為區塊重抽 2,000 種劇本保留真實股災。t 分布：厚尾隨機抽樣。歷史循環：逐年滾動回測。',
    options: [['mc', '區塊拔靴'], ['student', 't 分布'], ['historical', '歷史循環']],
  }));
  const tRow = numberField(controller, { key: 'tDf', label: 't 分布自由度', step: 1, min: 3, max: 30, help: '越小尾巴越厚（極端年份越常出現）；5 為金融報酬常用值，30 接近常態。' });
  add(data, tRow);
  syncs.push((inp) => { tRow.row.hidden = inp.source !== 'student'; });

  // Return-assumption cards with concrete return numbers so users immediately know what each mode assumes
  const histModeSub = h('span', {}, '1975–2025 實際漲跌（台股 ~11.5%／美股 ~9.3%）');
  const fwdModeSub = h('span', {}, '');
  const histModeBtn = h('button', { type: 'button', class: 'risk tpl', onclick: () => controller.update({ returnMode: 'historical' }) },
    h('strong', {}, '照過去 50 年（偏樂觀）'), histModeSub);
  const fwdModeBtn = h('button', { type: 'button', class: 'risk tpl', onclick: () => controller.update({ returnMode: 'forward' }) },
    h('strong', {}, '機構保守預估（偏保守）'), fwdModeSub);
  data.append(h('div', { class: 'field' },
    h('span', { class: 'label' }, '未來報酬怎麼估', helpBadge('「照過去 50 年」直接照 1975–2025 真實歷史報酬跑，但過去包含台灣經濟高成長期，可能偏樂觀；「機構保守預估」保留歷史股災與波動，只把長期平均報酬調降到 J.P. Morgan / Vanguard 的前瞻預測。')),
    h('div', { class: 'risks tpls' }, histModeBtn, fwdModeBtn)));
  syncs.push((inp) => {
    histModeBtn.setAttribute('aria-pressed', String(inp.returnMode !== 'forward'));
    fwdModeBtn.setAttribute('aria-pressed', String(inp.returnMode === 'forward'));
    fwdModeSub.textContent = `美股 ${inp.fwdUsStockPct}%・台股 ${inp.fwdStockPct}%・美債 ${inp.fwdBondPct}%（扣通膨）`;
  });
  const presetBtns = FORWARD_PRESETS.map((p) =>
    h('button', { type: 'button', class: 'risk tpl', onclick: () => controller.update(p.patch) },
      h('strong', {}, p.label), h('span', {}, `${p.tone}：美股 ${p.patch.fwdUsStockPct}／台股 ${p.patch.fwdStockPct}／美債 ${p.patch.fwdBondPct}`)),
  );
  const presetRow = h('div', { class: 'field' },
    h('span', { class: 'label' }, '依據', helpBadge(`前瞻報酬取自投資機構公布的長期資本市場假設，扣掉${US_BREAKEVEN_INFLATION.label} ${US_BREAKEVEN_INFLATION.value}%（${US_BREAKEVEN_INFLATION.source}，${US_BREAKEVEN_INFLATION.asOf}）換成實質；台股用全球股票長期實質 5% 共識。`)),
    h('div', { class: 'risks tpls' }, ...presetBtns));
  data.append(presetRow); fwdOnly.push(presetRow);
  syncs.push((inp) => { const p = matchingPreset(inp); presetBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(FORWARD_PRESETS[i] === p))); });
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdUsStockPct', label: '美股未來實質報酬', step: 0.5, min: -5, max: 15, unit: '%/年', help: '實質新台幣、未扣美國預扣稅（模型另外扣）。JPM 2027 約 5.2%、Vanguard 2026 約 2.3%。' }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdStockPct', label: '台股未來實質報酬', step: 0.5, min: -5, max: 15, unit: '%/年', help: `${TW_STOCK_CONSENSUS.note}。` }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdBondPct', label: '美債未來實質報酬', step: 0.5, min: -5, max: 10, unit: '%/年', help: 'JPM 2027 約 2.4%、Vanguard 2026 約 1.8%，未扣預扣稅。' }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdCashPct', label: '定存未來實質報酬', step: 0.5, min: -5, max: 10, unit: '%/年', help: `${NTD_CASH.note}。` }));

  const port = group('資產配置與費用', '存錢期與退休後都用這個配置，每年年初再平衡。比例總和不是 100% 時自動按比例換算。', (vm) => {
    const i = vm.inputs;
    const t = matchingTemplate(i);
    return `${t ? `${t.label}：` : ''}${mixText(i)}，費用 ${i.feePct}%${i.taxPct ? `，稅 ${i.taxPct}%` : ''}`;
  });
  const tplBtns = TEMPLATES.map((t) =>
    h('button', { type: 'button', class: 'risk tpl', title: `${mixText({ datasetId: 'tw', ...t.mix })}：${t.note}`, onclick: () => controller.update(t.mix) },
      h('strong', {}, t.label), h('span', {}, mixText({ datasetId: 'tw', ...t.mix }, '/'))),
  );
  port.append(h('div', { class: 'field' },
    h('span', { class: 'label' }, '範本', helpBadge('常見配置範例，按一下套用。')),
    h('div', { class: 'risks tpls' }, ...tplBtns)));
  syncs.push((inp) => { const t = matchingTemplate(inp); tplBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(TEMPLATES[i] === t))); });
  const portFields = [
    { key: 'usStockPct', label: '美股', step: 5, min: 0, max: 100, unit: '%', help: '複委託美國指數 ETF（新台幣不避險），股息預扣 30%。' },
    { key: 'twStockPct', label: '台股', step: 5, min: 0, max: 100, unit: '%', help: '加權指數含股利（0050 等）。' },
    { key: 'usBondPct', label: '美債', step: 5, min: 0, max: 100, unit: '%', help: '美國十年期公債（新台幣不避險），利息預扣 30%。' },
    { key: 'cashPct', label: '台幣定存', step: 5, min: 0, max: 100, unit: '%', help: '一年期定存牌告利率。' },
    { key: 'taxPct', label: '平均稅率', step: 1, min: 0, max: 40, unit: '%', help: '實際提領 = 支出 ÷ (1 − 稅率)。' },
    { key: 'feePct', label: '投資費用', step: 0.05, min: 0, max: 2, unit: '%/年', help: '組合每年平均內扣費用與手續費。' },
  ];
  for (const f of portFields) add(port, numberField(controller, f));
  add(port, segmented(controller, { key: 'display', label: '金額顯示', help: '實質 = 以今天的購買力表示。', options: [['real', '實質'], ['nominal', '名目']] }));

  const flex = group('彈性支出（護欄法）', '市場差時自動減少基本支出（Guyton & Klinger 2006 簡化版），最後 15 年不啟動。', (vm) => {
    const i = vm.inputs;
    return i.flexEnabled ? `開：提領率高出 ${i.flexRatePct}% 時少花 ${i.flexCutPct}%` : '關';
  });
  const flexToggle = h('input', { type: 'checkbox', id: 'f-flex', onchange: (e) => controller.update({ flexEnabled: e.target.checked }) });
  flex.append(h('div', { class: 'field check' }, flexToggle, h('label', { for: 'f-flex' }, '市場差時少花',
    helpBadge('當年提領率超過第一年的 1.2 倍（預設）就少花一部分基本支出，提領率回落即恢復，最後 15 年不啟動。'))));
  syncs.push((inp) => { flexToggle.checked = inp.flexEnabled; });
  const flexRows = [
    numberField(controller, { key: 'flexRatePct', label: '門檻：提領率比第一年高出', step: 5, min: 0, max: 100, unit: '%' }),
    numberField(controller, { key: 'flexCutPct', label: '那一年少花基本支出', step: 1, min: 1, max: 50, unit: '%' }),
  ];
  for (const f of flexRows) add(flex, f);
  syncs.push((inp) => flexRows.forEach((f) => { f.row.hidden = !inp.flexEnabled; }));

  const income = group('退休收入（勞保／國保／勞退）', '每年提領額會先扣掉年金收入；規則照 2026 年現行制度。', (vm) => incomeSummary(vm));
  addTo(twOnly, income, numberField(controller, { key: 'liYears', label: '勞保年資', step: 1, min: 0, max: 50, unit: '年', help: '滿 15 年月領；未滿 15 年法定年齡一次領。' }));
  addTo(twOnly, income, numberField(controller, { key: 'liSalary', label: '勞保月投保薪資', unit: '$', step: 100, min: 0, max: 45800, help: '2026 年勞保投保薪資第 1 級 29,500 元、最高封頂 45,800 元（實薪超過 45,800 一律以 45,800 計，取最高 60 個月平均）。' }));
  addTo(twOnly, income, numberField(controller, { key: 'liClaimAge', label: '勞保請領年齡', step: 1, min: 55, max: 75, unit: '歲', help: '早領每年 −4%、晚領每年 +4%，各最多 5 年。' }));
  const liLine = derived(income, twOnly);
  const npToggle = h('input', { type: 'checkbox', id: 'f-np', onchange: (e) => controller.update({ npEnabled: e.target.checked }) });
  const npRow = h('div', { class: 'field check' }, npToggle, h('label', { for: 'f-np' }, '退休後加保國保（25–64 歲）', helpBadge('每月保費約 1,330 元，65 歲起領老年年金。')));
  income.append(npRow); twOnly.push(npRow);
  syncs.push((inp) => { npToggle.checked = inp.npEnabled; });
  addTo(twOnly, income, numberField(controller, { key: 'npPriorYears', label: '退休前已有的國保年資', step: 1, min: 0, max: 40, unit: '年' }));
  const npLine = derived(income, twOnly);
  addTo(twOnly, income, numberField(controller, { key: 'lpBalance', label: '勞退專戶目前餘額', unit: '$', step: 100000, min: 0, help: '你目前勞退新制個人專戶裡已經有的餘額（可用健保卡／自然人憑證到勞保局 e 化服務查詢）。系統會加上你退休前雇主 6% 與自提金額繼續複利到請領年齡。' }));
  addTo(twOnly, income, numberField(controller, { key: 'lpSalary', label: '勞退月提繳工資', unit: '$', step: 1000, min: 0, max: 150000, help: '勞退新制月提繳分級表上限 150,000 元（與勞保 45,800 獨立）。雇主每月強制提繳 6%。' }));
  addTo(twOnly, income, segmented(controller, { key: 'lpSelfPct', label: '勞工自提比例', help: '依《勞工退休金條例》，勞工可在 0%–6% 內自願提繳，自提金額全數免計入當年度綜合所得稅！', options: [[0, '不自提 0%'], [3, '自提 3%'], [6, '自提 6%']] }));
  addTo(twOnly, income, numberField(controller, { key: 'lpRealReturnPct', label: '勞退基金實質報酬', step: 0.5, min: 0, max: 10, unit: '%/年', help: '新制勞退基金預估長期扣通膨年化報酬（預設保守估 3%，約名目 5% 扣 2% 通膨；法定最低保證為銀行二年期定存利率）。' }));
  addTo(twOnly, income, segmented(controller, { key: 'lpMode', label: '勞退領法', help: '原則上年滿 60 歲才能請領；年資滿 15 年可選月領或一次領。', options: [['monthly', '月領'], ['lump', '一次領']] }));
  addTo(twOnly, income, numberField(controller, { key: 'laborPensionAge', label: '勞退開始年齡', step: 1, min: 60, max: 80, unit: '歲' }));
  const lpLine = derived(income, twOnly);
  add(income, numberField(controller, { key: 'pensionMonthly', label: '其他退休收入（月）', unit: '$', step: 1000, min: 0, help: '軍公教退休金、房租等，隨物價調整。' }));
  add(income, numberField(controller, { key: 'pensionClaimAge', label: '其他收入開始年齡', step: 1, min: 40, max: 80, unit: '歲' }));

  const ev = eventsEditor(controller, group);
  syncs.push(ev.sync);

  const spend = group('健保、醫療與長照', null, (vm) => {
    const i = vm.inputs;
    const m = vm.money;
    const parts = [];
    if (vm.dataset.id === 'tw' && i.nhiMonthly > 0) parts.push(`健保 ${m(i.nhiMonthly)}/月`);
    if (i.upliftEnabled) parts.push(`醫療 ${i.uplift1Age} 歲 +${i.uplift1Pct}%、${i.uplift2Age} 歲 +${i.uplift2Pct}%${i.ltcMonthly > 0 ? `，長照 ${i.ltcAge} 歲起 ${m(i.ltcMonthly)}/月` : ''}`);
    return parts.length ? parts.join('；') : '不計';
  });
  addTo(twOnly, spend, numberField(controller, { key: 'nhiMonthly', label: '健保保費（月）', unit: '$', step: 1, min: 0, help: '第六類 2026 年每人每月 826 元，依附家人可設 0。' }));
  const upToggle = h('input', { type: 'checkbox', id: 'f-up', onchange: (e) => controller.update({ upliftEnabled: e.target.checked }) });
  spend.append(h('div', { class: 'field check' }, upToggle, h('label', { for: 'f-up' }, '老年支出加成（醫療＋長照）',
    helpBadge('65 歲 +25%、75 歲 +45% 醫療加成，外加 75 歲起每月固定 2.2 萬長照估計（偏保守，可自行修改）。'))));
  syncs.push((inp) => { upToggle.checked = inp.upliftEnabled; });
  const upRows = [];
  upRows.push(numberField(controller, { key: 'uplift1Age', label: '醫療第一段起始年齡', step: 1, min: 40, max: 110, unit: '歲' }));
  upRows.push(numberField(controller, { key: 'uplift1Pct', label: '醫療第一段加成', step: 1, min: 0, max: 300, unit: '%' }));
  upRows.push(numberField(controller, { key: 'uplift2Age', label: '醫療第二段起始年齡', step: 1, min: 40, max: 115, unit: '歲' }));
  upRows.push(numberField(controller, { key: 'uplift2Pct', label: '醫療第二段加成', step: 1, min: 0, max: 300, unit: '%', help: '相對於退休時的基本支出。' }));
  upRows.push(numberField(controller, { key: 'ltcMonthly', label: '長照（月）', unit: '$', step: 1000, min: 0, help: '每月固定金額（今天購買力），0 = 不計。' }));
  upRows.push(numberField(controller, { key: 'ltcAge', label: '長照起始年齡', step: 1, min: 40, max: 115, unit: '歲' }));
  for (const f of upRows) add(spend, f);
  syncs.push((inp) => upRows.forEach((f) => { f.row.hidden = !inp.upliftEnabled; }));
  const upLine = derived(spend);

  return {
    sync(vm) {
      const inp = vm.inputs;
      syncs.forEach((fn) => fn(inp));
      sums.forEach((fn) => fn(vm));
      const cur = vm.dataset.currency === 'TWD' ? '元' : 'US$';
      root.querySelectorAll('.unit-money').forEach((el) => { el.textContent = cur; });
      const isTw = vm.dataset.id === 'tw';
      twOnly.forEach((el) => { el.hidden = !isTw; });
      fwdOnly.forEach((el) => { el.hidden = inp.returnMode !== 'forward'; });
      const m = vm.money;
      const b = vm.benefits;
      const L = vm.failure.longevity;
      endHint.textContent = L ? `生命表參考：${inp.retireAge} 歲${L.sex === 'male' ? '男' : '女'}約 5% 活到 ${L.age5} 歲；活到 ${inp.planEndAge} 歲機率約 ${Math.round(L.aliveAtEnd * 100)}%。` : '';
      if (b) {
        liLine.textContent = b.liMonthly > 0
          ? `法定年齡 ${b.statutoryAge} 歲；${b.liClaimAge} 歲起每月約 ${m(b.liMonthly)}${b.liClaimAge === b.statutoryAge ? '' : `（法定年齡 ${m(b.liAtStatutory)}）`}。`
          : b.liLump > 0
            ? `未滿 15 年：${b.liLumpAge} 歲一次領約 ${m(b.liLump)}。`
            : '沒有勞保年資。';
        npLine.textContent = b.npMonthly > 0
          ? `國保年資 ${b.npYears} 年，65 歲起每月約 ${m(b.npMonthly)}${b.npPremiumYears > 0 ? `；${b.npPremiumFrom}–64 歲月繳 1,330 元` : ''}。`
          : '';
        const contribNote = b.lpContributeYears > 0 && (b.lpEmployerMonthly > 0 || b.lpSelfMonthly > 0)
          ? `雇主 6%（${m(b.lpEmployerMonthly)}/月）${b.lpSelfMonthly > 0 ? `＋自提 ${inp.lpSelfPct}%（${m(b.lpSelfMonthly)}/月，每年免稅額 ${m(b.lpAnnualSelfExempt)}）` : ''} → ${b.lpAge} 歲預估專戶 ${m(b.lpProjectedBalance)}；`
          : '';
        lpLine.textContent = b.lpLump > 0
          ? `${contribNote}${b.lpAge} 歲一次領 ${m(b.lpLump)}。`
          : b.lpMonthly > 0
            ? `${contribNote}${b.lpAge} 歲起月領約 ${m(b.lpMonthly)}，領約 ${b.lpYears} 年（領完為止）。`
            : '';
      }
      upLine.textContent = inp.upliftEnabled
        ? `換算：${inp.uplift1Age} 歲起醫療月多 ${m((inp.spending * inp.uplift1Pct) / 100 / 12)}，${inp.uplift2Age} 歲起月多 ${m((inp.spending * inp.uplift2Pct) / 100 / 12)}${inp.ltcMonthly > 0 ? `；長照 ${inp.ltcAge} 歲起月 ${m(inp.ltcMonthly)}` : ''}。`
        : '';
    },
  };
}

function newEvent(type, inp, currency) {
  const k = currency === 'TWD' ? 1 : 1 / 30;
  const r = inp.retireAge;
  const round = (v) => Math.round((v * k) / 100) * 100;
  const end = inp.planEndAge - 1;
  const at = (age) => Math.min(Math.max(r, age), end);
  switch (type) {
    case 'income': return { type, name: '房租收入', age: r, endAge: null, amount: round(20_000), fixed: false };
    case 'expense': return { type, name: '子女教育', age: r, endAge: at(r + 5), amount: round(15_000), fixed: false };
    case 'inflow': return { type, name: '賣房', age: at(r + 20), endAge: null, amount: round(5_000_000), fixed: false };
    default: return { type: 'outflow', name: '換車', age: at(r + 10), endAge: null, amount: round(1_000_000), fixed: false };
  }
}

function eventsSummary(vm) {
  const list = cleanEvents(vm.inputs.events);
  if (!list.length) return '沒有';
  const c = vm.compact;
  return list.map((e) => {
    if (e.type === 'income' || e.type === 'expense') {
      const span = e.endAge === null ? `${e.age} 歲起` : `${e.age}–${e.endAge} 歲`;
      return `${e.name} ${span} ${e.type === 'expense' ? '−' : '+'}${c(e.amount)}/月`;
    }
    return `${e.name} ${e.age} 歲 ${e.type === 'outflow' ? '−' : '+'}${c(e.amount)}`;
  }).join('、');
}

function eventsEditor(controller, group) {
  const box = group('自訂收入與支出',
    '加入房租、兼差、子女學費、賣房或換車等自訂事件（最多 8 項），自動隨連結分享。',
    eventsSummary);
  const list = h('div', { class: 'events' });
  const addBar = h('div', { class: 'event-add' });
  box.append(list, addBar);
  let inp = null;
  let currency = 'TWD';
  let shown = '';
  const commit = (events) => controller.update({ events });
  const current = () => cleanEvents(inp?.events);

  for (const [type, label] of Object.entries(EVENT_TYPES)) {
    addBar.append(h('button', { type: 'button', class: 'event-add-btn', onclick: () => {
      const events = current();
      if (events.length >= MAX_EVENTS) return;
      commit([...events, newEvent(type, inp, currency)]);
    } }, `＋ ${label}`));
  }

  const row = (e, i) => {
    const recurring = e.type === 'income' || e.type === 'expense';
    const set = (patch) => {
      const events = current();
      events[i] = { ...events[i], ...patch };
      commit(events);
    };
    const num = (value, attrs, onset) => {
      const el = h('input', { type: 'number', ...attrs });
      el.value = value ?? '';
      el.addEventListener('change', () => onset(el.value.trim() === '' ? null : Number(el.value)));
      return el;
    };
    const type = h('select', { 'aria-label': '種類', 'data-f': `${i}:type` }, ...Object.entries(EVENT_TYPES).map(([v, t]) => {
      const o = h('option', { value: v }, t);
      if (v === e.type) o.selected = true;
      return o;
    }));
    type.addEventListener('change', () => set({ type: type.value }));
    const name = h('input', { type: 'text', maxlength: 12, 'aria-label': '名稱', 'data-f': `${i}:name` });
    name.value = e.name;
    name.addEventListener('change', () => set({ name: name.value }));
    const del = h('button', { type: 'button', class: 'event-del', 'aria-label': `刪除「${e.name}」`, onclick: () => commit(current().filter((_, j) => j !== i)) }, '×');
    const age = num(e.age, { min: 20, max: 115, step: 1, 'data-f': `${i}:age`, 'aria-label': recurring ? '開始年齡' : '年齡' }, (v) => { if (v !== null) set({ age: v }); });
    const amount = num(e.amount, { min: 0, 'data-f': `${i}:amount`, step: recurring ? 1000 : 100000, 'aria-label': recurring ? '每月金額' : '金額' }, (v) => set({ amount: v ?? 0 }));
    const unit = currency === 'TWD' ? '元' : 'US$';
    const when = recurring
      ? h('div', { class: 'event-line' }, age, h('span', {}, '歲到'),
        num(e.endAge, { min: 20, max: 115, step: 1, placeholder: '結束', 'data-f': `${i}:end`, 'aria-label': '最後一年的年齡（空白 = 到規劃結束）' }, (v) => set({ endAge: v })),
        h('span', {}, '歲'))
      : h('div', { class: 'event-line' }, h('span', {}, '在'), age, h('span', {}, '歲那一年'));
    const money = h('div', { class: 'event-line' }, h('span', {}, recurring ? '每月' : '金額'), amount, h('span', {}, unit));
    const out = h('div', { class: `event event-${e.type}` }, h('div', { class: 'event-line event-head' }, type, name, del), when, money);
    if (e.type === 'income') {
      const id = `ev-fixed-${i}`;
      const fixed = h('input', { type: 'checkbox', id, 'data-f': `${i}:fixed` });
      fixed.checked = e.fixed;
      fixed.addEventListener('change', () => set({ fixed: fixed.checked }));
      out.append(h('div', { class: 'event-line event-check' }, fixed, h('label', { for: id }, '固定金額，不隨物價調整')));
    }
    if (recurring && e.endAge === null) out.append(h('p', { class: 'event-note' }, '結束年齡空白：一直到規劃結束。'));
    return out;
  };

  return {
    sync(next) {
      inp = next;
      currency = next.datasetId === 'tw' ? 'TWD' : 'USD';
      const events = current();
      const key = currency + JSON.stringify(events);
      addBar.querySelectorAll('button').forEach((b) => { b.disabled = events.length >= MAX_EVENTS; });
      if (key === shown) return;
      shown = key;
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset?.f : null;
      list.replaceChildren(...events.map(row));
      if (focused) list.querySelector(`[data-f="${focused}"]`)?.focus();
    },
  };
}
