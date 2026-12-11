import { helpBadge } from '../tooltip.js';
import { RISK_PROFILES } from '../../domain/riskProfiles.js';

/**
 * Settings panel. It reads values from the view model and writes changes
 * back through controller.update(); it never runs a simulation itself.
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

function segmented(controller, { key, label, help, options }) {
  const btns = options.map(([value, text]) =>
    h('button', { type: 'button', class: 'seg', onclick: () => controller.update({ [key]: value }) }, text),
  );
  const row = h('div', { class: 'field' }, h('span', { class: 'label' }, label, help ? helpBadge(help) : null), h('div', { class: 'segs' }, ...btns));
  return {
    row,
    sync: (inputs) => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(inputs[key] === options[i][0]))),
  };
}

export function renderPanel(root, controller) {
  const syncs = [];
  const add = (parent, f) => { parent.append(f.row); syncs.push(f.sync); };
  const section = (title, help) => {
    const s = h('section', { class: 'panel-section' }, h('h2', {}, title, help ? helpBadge(help) : null));
    root.append(s);
    return s;
  };

  root.append(h('h1', {}, '退休資金風險'), h('p', { class: 'sub' }, '在我要求的成功率之下，每年最多能花多少？'));

  const data = section('資料與模擬');
  add(data, segmented(controller, {
    key: 'datasetId', label: '市場資料',
    help: '美國：Shiller 1871 年起的 S&P 500、10 年期公債與 CPI（美元）。台灣：1975 年起的加權指數（含股利）、十年期公債／一年期存款與主計總處 CPI（新台幣），只有約 22 個 30 年循環，預設用 Monte Carlo。',
    options: [['us', '美國'], ['tw', '台灣']],
  }));
  add(data, segmented(controller, {
    key: 'source', label: '模擬方式',
    help: '歷史循環：每個起始年跑一次真實歷史，可對照原站。Monte Carlo：以 5 年為一區塊重抽歷史年份，產生 2,000 條路徑（固定亂數種子）。',
    options: [['historical', '歷史循環'], ['mc', 'Monte Carlo']],
  }));

  const goal = section('目標', '所有圖上的門檻線與頁首結論句都依這裡計算。');
  const riskBtns = Object.values(RISK_PROFILES).map((p) =>
    h('button', { type: 'button', class: 'risk', onclick: () => controller.update({ riskProfile: p.id }) },
      h('strong', {}, p.label), h('span', {}, `${Math.round(p.target * 100)}%`)),
  );
  const riskRow = h('div', { class: 'field' },
    h('span', { class: 'label' }, '風險偏好', helpBadge('以「100 種市場情境中，最多容許幾種在期末前用完錢」來選。保守 99%：最多 1 種；穩健 95%：最多 5 種；積極 85%：最多 15 種。三個數字是設計者的選擇。')),
    h('div', { class: 'risks' }, ...riskBtns));
  goal.append(riskRow);
  syncs.push((inp) => riskBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.values(RISK_PROFILES)[i].target === inp.target))));
  add(goal, numberField(controller, { key: 'target', label: '自訂成功率', min: 50, max: 100, step: 1, scale: 0.01, unit: '%' }));
  add(goal, numberField(controller, { key: 'checkAge', label: '檢查年齡', help: '看「到幾歲（含）為止有多少比例耗盡」。留空 = 退休期末。', min: 30, max: 120, step: 1, unit: '歲' }));

  const basics = section('現況');
  const fields = [
    { key: 'savings', label: '退休時資產', unit: '$', step: 10000, min: 0, help: '退休第一天的投資組合市值。' },
    { key: 'spending', label: '每年支出', unit: '$', step: 1000, min: 0, help: '第 1 年的提領額，之後每年依 CPI 調整，維持購買力（同 4% 法則）。' },
    { key: 'retireAge', label: '退休年齡', step: 1, min: 20, max: 80, unit: '歲' },
    { key: 'years', label: '退休年數', step: 1, min: 10, max: 60, unit: '年', help: '40 歲退休只算 30 年只到 70 歲；可以試試 50 年。' },
    { key: 'stockPct', label: '股票', step: 5, min: 0, max: 100, unit: '%', help: '每年年初再平衡回這個比例。' },
    { key: 'bondPct', label: '債券', step: 5, min: 0, max: 100, unit: '%' },
    { key: 'cashPct', label: '現金', step: 5, min: 0, max: 100, unit: '%', help: '假設實質報酬 0%（名目報酬 = 通膨）。' },
    { key: 'taxPct', label: '平均稅率', step: 1, min: 0, max: 40, unit: '%', help: '實際提領 = 支出 ÷ (1 − 稅率)。' },
    { key: 'feePct', label: '投資費用', step: 0.05, min: 0, max: 2, unit: '%/年' },
  ];
  for (const f of fields) add(basics, numberField(controller, f));
  add(basics, segmented(controller, { key: 'display', label: '金額顯示', help: '實質 = 以今天的購買力表示。', options: [['real', '實質'], ['nominal', '名目']] }));

  const income = section('退休收入', '每年需要從投資組合提領的金額會扣掉當年的年金收入（不低於 0）。年金假設跟著通膨調整。');
  add(income, numberField(controller, { key: 'pensionMonthly', label: '勞保年金／其他退休收入（月）', unit: '$', step: 1000, min: 0, help: '填 65 歲可領的月金額（可用勞保局試算）。提前請領每年減 4%（最多 20%），延後每年加 4%（最多 20%），網站自動換算。' }));
  add(income, numberField(controller, { key: 'pensionClaimAge', label: '開始請領年齡', step: 1, min: 60, max: 70, unit: '歲' }));
  add(income, numberField(controller, { key: 'laborPensionMonthly', label: '勞退月退休金（月）', unit: '$', step: 1000, min: 0, help: '年滿 60 歲、年資滿 15 年可月領；一次領請直接加到退休時資產。' }));
  add(income, numberField(controller, { key: 'laborPensionAge', label: '勞退開始年齡', step: 1, min: 60, max: 80, unit: '歲' }));

  const stress = section('壓力測試：長照支出');
  const ltcToggle = h('input', { type: 'checkbox', id: 'f-ltc', onchange: (e) => controller.update({ ltcEnabled: e.target.checked }) });
  stress.append(h('div', { class: 'field check' }, ltcToggle, h('label', { for: 'f-ltc' }, '加入長照支出', helpBadge('預設依台灣統計：女性平均壽命 84.75 歲、不健康存活約 7.7 年 → 約 77 歲起 8 年；家總 2023 調查平均每月約 2.2 萬元。可自行修改。'))));
  syncs.push((inp) => { ltcToggle.checked = inp.ltcEnabled; });
  add(stress, numberField(controller, { key: 'ltcStartAge', label: '起始年齡', step: 1, min: 40, max: 110, unit: '歲' }));
  add(stress, numberField(controller, { key: 'ltcYears', label: '持續年數', step: 1, min: 1, max: 30, unit: '年' }));
  add(stress, numberField(controller, { key: 'ltcMonthly', label: '每月費用', unit: '$', step: 1000, min: 0, help: '台灣模式預設 2.2 萬元（家總 2023 調查平均）；高額照顧可設 4 萬元。美國模式請自行填入。' }));
  const ltcWarn = h('p', { class: 'warn' });
  stress.append(ltcWarn);
  syncs.push((inp) => {
    const outside = Math.max(0, inp.ltcStartAge + inp.ltcYears - Math.max(inp.retireAge + inp.years, inp.ltcStartAge));
    ltcWarn.textContent = inp.ltcEnabled && outside > 0 ? `長照期有 ${outside} 年落在模擬範圍外，不會計入。可把退休年數加長。` : '';
  });

  return {
    sync(vm) {
      syncs.forEach((fn) => fn(vm.inputs));
      const cur = vm.dataset.currency === 'TWD' ? '元' : 'US$';
      root.querySelectorAll('.unit-money').forEach((el) => { el.textContent = cur; });
    },
  };
}
