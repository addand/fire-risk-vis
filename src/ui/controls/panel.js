import { helpBadge } from '../tooltip.js';
import { RISK_PROFILES } from '../../domain/riskProfiles.js';
import { EVENT_TYPES, MAX_EVENTS, cleanEvents } from '../../application/inputs.js';
import { TEMPLATES, matchingTemplate, mixText } from '../../application/assets.js';
import { FORWARD_PRESETS, matchingPreset, US_BREAKEVEN_INFLATION, NTD_CASH } from '../../application/forwardAssumptions.js';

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
    // show the value actually used (out-of-range numbers are brought back into range)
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
    else if (b.lpMonthly > 0) parts.push(`勞退 ${b.lpAge} 歲起 ${m(b.lpMonthly)}`);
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
    // a click on "?" shows its tip; it should not open or close the group
    head.addEventListener('click', (e) => { if (e.target.closest('.help')) e.preventDefault(); });
    const d = h('details', { class: 'panel-section group' }, head);
    body.append(d);
    sums.push((vm) => { sum.textContent = summarize(vm); });
    return d;
  };

  // on a phone the panel starts folded, so the answer (V0) is on the first screen
  const toggle = h('button', { type: 'button', class: 'panel-toggle', 'aria-expanded': 'false', 'aria-controls': 'panel-body' }, '調整設定');
  toggle.addEventListener('click', () => {
    const open = !root.classList.contains('open');
    root.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '收起設定' : '調整設定';
  });
  root.append(h('h1', {}, '退休資金風險'), h('p', { class: 'sub' }, '從現在起每月要存多少、美股、台股、美債怎麼配，才能照計畫退休？'), toggle, body);

  // rows that only make sense with Taiwan data / forward-looking returns
  const twOnly = [];
  const fwdOnly = [];
  const addTo = (list, parent, f) => { add(parent, f); list.push(f.row); return f; };
  const derived = (parent, list = null) => {
    const p = h('p', { class: 'derived' });
    parent.append(p);
    if (list) list.push(p);
    return p;
  };

  const data = section('資料與模擬');
  add(data, segmented(controller, {
    key: 'source', label: '模擬方式',
    help: '資料是台灣投資人看到的報酬（新台幣）：美股、美債的美元報酬乘上匯率變動，台股含股利，定存用一年期存款利率，1975–2025 共 51 年。區塊拔靴（預設）：以 5 年為一區塊、整年一起重抽真實年份（同一年的美股、台股、美債、匯率與通膨一起抽，保留它們之間的關係），產生 2,000 條路徑（固定亂數種子），可以模擬比 51 年更長的規劃。t 分布：用歷史估出各資產的平均、波動與相關性，以多變量 Student-t 分布每年獨立抽樣，會出現歷史上沒有的極端年份。頁首會用另一種方法對照。歷史循環：每個起始年跑一次真實歷史（Bengen 1994 的作法），規劃越長循環越少。',
    options: [['mc', '區塊拔靴'], ['student', 't 分布'], ['historical', '歷史循環']],
  }));
  const tRow = numberField(controller, { key: 'tDf', label: 't 分布自由度', step: 1, min: 3, max: 30, help: '越小尾巴越厚（極端年份越常出現）。5 是金融報酬常用的量級；30 接近常態分布。' });
  add(data, tRow);
  syncs.push((inp) => { tRow.row.hidden = inp.source !== 'student'; });
  add(data, segmented(controller, {
    key: 'returnMode', label: '報酬假設',
    help: '過去不代表未來。歷史：照資料期間的真實報酬。前瞻：保留每年的漲跌形狀、股災、匯率起伏與資產之間的相關性，只把各資產的長期平均實質報酬（新台幣）平移到下方數字。1975–2025 台股實質年化約 11.5%、美股換成台幣約 9.3%，都明顯高於一般對未來的預期。',
    options: [['historical', '歷史'], ['forward', '前瞻']],
  }));
  const presetBtns = FORWARD_PRESETS.map((p) =>
    h('button', { type: 'button', class: 'risk tpl', onclick: () => controller.update(p.patch) },
      h('strong', {}, p.label), h('span', {}, `${p.tone}：美股 ${p.patch.fwdUsStockPct}／台股 ${p.patch.fwdStockPct}／美債 ${p.patch.fwdBondPct}`)),
  );
  const presetRow = h('div', { class: 'field' },
    h('span', { class: 'label' }, '依據', helpBadge(`前瞻報酬取自投資機構公布的長期資本市場假設（未來 10–15 年、美元名目），扣掉${US_BREAKEVEN_INFLATION.label} ${US_BREAKEVEN_INFLATION.value}%（${US_BREAKEVEN_INFLATION.source}，${US_BREAKEVEN_INFLATION.asOf}）換成實質；長期匯率假設依兩國通膨差調整（購買力平價），所以實質美元報酬 ≈ 實質新台幣報酬。兩家都沒有公布台股的數字，分別用「新興市場股票」與「美國以外股票」代替。預設取兩家平均，不讓單一機構的看法決定答案。完整數字見頁首說明與「方法與資料」第五節。`)),
    h('div', { class: 'risks tpls' }, ...presetBtns));
  data.append(presetRow); fwdOnly.push(presetRow);
  syncs.push((inp) => { const p = matchingPreset(inp); presetBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(FORWARD_PRESETS[i] === p))); });
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdUsStockPct', label: '美股未來實質報酬', step: 0.5, min: -5, max: 15, unit: '%/年', help: '實質、新台幣、未扣美國預扣稅（模型另外扣）。J.P. Morgan 2027 美國大型股 7.5% → 實質 5.2%；Vanguard 2026 美國股票 4–5% → 實質約 2.3%。兩家差很多，因為對美股高估值會不會回落看法不同。' }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdStockPct', label: '台股未來實質報酬', step: 0.5, min: -5, max: 15, unit: '%/年', help: '兩家都沒有公布台股：J.P. Morgan 用新興市場股票 7.1% → 實質 4.9%；Vanguard 用美國以外股票約 6% → 實質 3.8%。1975–2025 台股實質年化約 11.5%，包含經濟高成長期，不宜直接當成未來。' }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdBondPct', label: '美債未來實質報酬', step: 0.5, min: -5, max: 10, unit: '%/年', help: 'J.P. Morgan 2027 美國中期公債 4.6% → 實質 2.4%；Vanguard 2026 高品質美國債券約 4% → 實質 1.8%。債券的長期報酬接近現在的殖利率，是最有根據的一項。未扣美國預扣稅（模型另外扣）。' }));
  addTo(fwdOnly, data, numberField(controller, { key: 'fwdCashPct', label: '定存未來實質報酬', step: 0.5, min: -5, max: 10, unit: '%/年', help: `${NTD_CASH.note}。` }));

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
  add(goal, numberField(controller, { key: 'checkAge', label: '檢查年齡', help: '看「到幾歲（含）為止有多少比例耗盡」。留空 = 規劃終點。', min: 30, max: 120, step: 1, unit: '歲' }));

  const now = section('你的現在', '模擬從今天開始：退休前每年存入，退休後每年提領，同一條路徑用同一段連續的市場報酬。');
  const nowFields = [
    { key: 'currentAge', label: '目前年齡', step: 1, min: 18, max: 80, unit: '歲', help: '模擬從這個年齡開始。台灣模式也用它推算出生年（2026 − 年齡），決定勞保老年年金的法定請領年齡。填成和退休年齡一樣，就是「今天退休」，沒有存錢期。' },
    { key: 'savings', label: '目前資產', unit: '$', step: 100000, min: 0, help: '今天可以投資的資產：股票、基金、債券、存款。不含自住的房子，也不含勞退專戶（要到 60 歲才能領，請填在下方「勞退專戶」）。' },
    { key: 'monthlySave', label: '目前每月存', unit: '$', step: 1000, min: 0, help: '從現在到退休前，每月存進投資組合的金額（今天的購買力，每年跟著物價調高）。退休那年起停止。頁首會算出要達到目標「應該」存多少，和這個數字比較。' },
    { key: 'monthlyIncome', label: '每月稅後收入', unit: '$', step: 1000, min: 0, help: '選填，只用來換算「每月要存的錢占收入幾 %」。填 0 就不顯示。' },
  ];
  for (const f of nowFields) add(now, numberField(controller, f));

  const basics = section('退休計畫');
  const fields = [
    { key: 'retireAge', label: '退休年齡', step: 1, min: 20, max: 80, unit: '歲' },
    { key: 'spending', label: '退休後每年支出', unit: '$', step: 10000, min: 0, help: '退休第 1 年的基本支出（今天的購買力），之後每年依 CPI 調整，維持購買力（同 4% 法則）。不含下方的保費與老年加成。' },
    { key: 'planEndAge', label: '規劃到幾歲', step: 1, min: 50, max: 115, unit: '歲', help: '模擬到這個年齡為止。台灣模式下，頁首與 V3 會用生命表告訴你只剩 5% 的人活到幾歲，供你參考。' },
  ];
  for (const f of fields) add(basics, numberField(controller, f));
  addTo(twOnly, basics, segmented(controller, { key: 'sex', label: '生命表', help: '用內政部 114 年簡易生命表估計活到各年齡的機率，算「錢比人先走」。女性平均餘命較長，比較保守。', options: [['female', '女性'], ['male', '男性']] }));
  const endHint = derived(basics, twOnly);

  const port = group('資產配置與費用', '存錢期與退休後都用這個配置，每年年初再平衡回這個比例。比例加起來不是 100% 時按比例換算。', (vm) => {
    const i = vm.inputs;
    const t = matchingTemplate(i);
    return `${t ? `${t.label}：` : ''}${mixText(i)}，費用 ${i.feePct}%${i.taxPct ? `，稅 ${i.taxPct}%` : ''}`;
  });
  const tplBtns = TEMPLATES.map((t) =>
    h('button', { type: 'button', class: 'risk tpl', title: `${mixText({ datasetId: 'tw', ...t.mix })}：${t.note}`, onclick: () => controller.update(t.mix) },
      h('strong', {}, t.label), h('span', {}, mixText({ datasetId: 'tw', ...t.mix }, '/'))),
  );
  port.append(h('div', { class: 'field' },
    h('span', { class: 'label' }, '範本', helpBadge('按一下套用，再用下面的欄位微調。範本只是常見配置的例子，不是建議；「存錢計畫」卡片會比較你的組合和這幾個範本各要每月存多少。')),
    h('div', { class: 'risks tpls' }, ...tplBtns)));
  syncs.push((inp) => { const t = matchingTemplate(inp); tplBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(TEMPLATES[i] === t))); });
  const portFields = [
    { key: 'usStockPct', label: '美股', step: 5, min: 0, max: 100, unit: '%', help: '透過複委託買美國註冊的指數 ETF（例如 VOO、VT），以新台幣計、不避險：報酬 = 美元報酬 × 匯率變動。股息先被美國預扣 30%。歷史資料用 S&P 綜合指數含息。注意：非美國人持有美國註冊資產，身故時超過 6 萬美元的部分可能要課美國遺產稅，本模型沒有算進去。' },
    { key: 'twStockPct', label: '台股', step: 5, min: 0, max: 100, unit: '%', help: '加權指數含股利（例如 0050、006208）。2003 年前股利是估計值。' },
    { key: 'usBondPct', label: '美債', step: 5, min: 0, max: 100, unit: '%', help: '美國十年期公債（例如透過複委託買美債 ETF），以新台幣計、不避險；利息先被美國預扣 30%。' },
    { key: 'cashPct', label: '台幣定存', step: 5, min: 0, max: 100, unit: '%', help: '一年期定存利率（上一年底的牌告利率）。' },
    { key: 'taxPct', label: '平均稅率', step: 1, min: 0, max: 40, unit: '%', help: '實際提領 = 支出 ÷ (1 − 稅率)。美國預扣稅已經在報酬裡扣掉，不用算在這裡。' },
    { key: 'feePct', label: '投資費用', step: 0.05, min: 0, max: 2, unit: '%/年', help: '整個組合每年的平均費用（ETF 內扣費用、複委託手續費等）。' },
  ];
  for (const f of portFields) add(port, numberField(controller, f));
  add(port, segmented(controller, { key: 'display', label: '金額顯示', help: '實質 = 以今天的購買力表示。', options: [['real', '實質'], ['nominal', '名目']] }));

  const flex = group('彈性支出', '真實的人不會一路花到錢用完：市場不好時會少花一點。開啟後，某一年要提領的錢占當時資產的比例（提領率）比第一年高出門檻時，那一年的基本支出就打折（保費、醫療與長照不打折），提領率回落就恢復。規劃的最後 15 年不打折，因為那時資產本來就該慢慢用掉。', (vm) => {
    const i = vm.inputs;
    return i.flexEnabled ? `開：提領率比第一年高 ${i.flexRatePct}% 時少花 ${i.flexCutPct}%` : '關';
  });
  const flexToggle = h('input', { type: 'checkbox', id: 'f-flex', onchange: (e) => controller.update({ flexEnabled: e.target.checked }) });
  flex.append(h('div', { class: 'field check' }, flexToggle, h('label', { for: 'f-flex' }, '市場差時少花',
    helpBadge('護欄法（guardrails，Guyton & Klinger 2006 的「保本規則」）：當年提領率超過第一年的 1.2 倍（預設）就少花一部分，最後 15 年不啟動。頁首會改成告訴你：100 個你之中有幾個需要少花、通常從幾歲開始。'))));
  syncs.push((inp) => { flexToggle.checked = inp.flexEnabled; });
  const flexRows = [
    numberField(controller, { key: 'flexRatePct', label: '門檻：提領率比第一年高出', step: 5, min: 0, max: 100, unit: '%' }),
    numberField(controller, { key: 'flexCutPct', label: '那一年少花基本支出', step: 1, min: 1, max: 50, unit: '%' }),
  ];
  for (const f of flexRows) add(flex, f);
  // the two numbers only matter when the rule is on
  syncs.push((inp) => flexRows.forEach((f) => { f.row.hidden = !inp.flexEnabled; }));

  const income = group('退休收入', '每年需要從投資組合提領的金額會扣掉當年的年金收入（不低於 0）。金額以今天的購買力計：勞保、國保假設跟著物價調整，勞退月領是固定金額，購買力每年約少 2%。規則照現行制度，不考慮未來修法或基金財務。', (vm) => incomeSummary(vm));
  addTo(twOnly, income, numberField(controller, { key: 'liYears', label: '勞保年資', step: 1, min: 0, max: 50, unit: '年', help: '滿 15 年可月領老年年金；未滿 15 年只能在法定年齡一次領（每年資 1 年給 1 個月）。' }));
  addTo(twOnly, income, numberField(controller, { key: 'liSalary', label: '平均月投保薪資', unit: '$', step: 100, min: 0, max: 45800, help: '加保期間投保薪資最高 60 個月的平均；上限 45,800 元。' }));
  addTo(twOnly, income, numberField(controller, { key: 'liClaimAge', label: '勞保請領年齡', step: 1, min: 55, max: 75, unit: '歲', help: '比法定年齡早領每年減 4%，最多提早 5 年（1962 年以後出生最早 60 歲）；晚領每年加 4%（最多 5 年）。填得比最早年齡還早時，以最早年齡計算。' }));
  const liLine = derived(income, twOnly);
  const npToggle = h('input', { type: 'checkbox', id: 'f-np', onchange: (e) => controller.update({ npEnabled: e.target.checked }) });
  const npRow = h('div', { class: 'field check' }, npToggle, h('label', { for: 'f-np' }, '退休後加保國保（25–64 歲）', helpBadge('沒有在職保險的 25–64 歲國民要加保國民年金，每月保費約 1,330 元；65 歲起可領國保老年年金。已領勞保老年給付者只能用 B 式（月投保金額 × 年資 × 1.3%）。')));
  income.append(npRow); twOnly.push(npRow);
  syncs.push((inp) => { npToggle.checked = inp.npEnabled; });
  addTo(twOnly, income, numberField(controller, { key: 'npPriorYears', label: '退休前已有的國保年資', step: 1, min: 0, max: 40, unit: '年' }));
  const npLine = derived(income, twOnly);
  addTo(twOnly, income, numberField(controller, { key: 'lpBalance', label: '勞退專戶（請領時預估）', unit: '$', step: 100000, min: 0, help: '勞退新制個人專戶在開始請領時的預估餘額（可在勞保局 e 化服務查目前餘額）。月領金額 = 依平均餘命與利率（1.1473%）攤提，領完為止；這是固定的名目金額，不跟物價調整，本網站假設通膨 2%，所以它的購買力逐年下降。選「一次領」時，整筆在開始請領的年齡（至少 60 歲）才加進資產；60 歲前退休的人要先靠自己的資產撐過這段。' }));
  addTo(twOnly, income, segmented(controller, { key: 'lpMode', label: '勞退領法', help: '勞退新制原則上年滿 60 歲才能請領（月領或一次領）。一次領的金額在請領那一年加進資產，不是退休當天。', options: [['monthly', '月領'], ['lump', '一次領']] }));
  addTo(twOnly, income, numberField(controller, { key: 'laborPensionAge', label: '勞退開始年齡', step: 1, min: 60, max: 80, unit: '歲' }));
  const lpLine = derived(income, twOnly);
  add(income, numberField(controller, { key: 'pensionMonthly', label: '其他退休收入（月）', unit: '$', step: 1000, min: 0, help: '台灣：軍公教退休金、私人年金、房租等。美國：Social Security 等。從下方年齡開始，金額跟著物價調整。' }));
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
  addTo(twOnly, spend, numberField(controller, { key: 'nhiMonthly', label: '健保保費（月）', unit: '$', step: 1, min: 0, help: '退休後若不是依附家人投保，多以第六類（地區人口）投保，2026 年每人每月 826 元，終身繳。依附在職家人可設 0。' }));
  const upToggle = h('input', { type: 'checkbox', id: 'f-up', onchange: (e) => controller.update({ upliftEnabled: e.target.checked }) });
  spend.append(h('div', { class: 'field check' }, upToggle, h('label', { for: 'f-up' }, '老年支出加成（醫療＋長照）',
    helpBadge('年紀越大花在醫療與照顧的錢越多。醫療用百分比：醫療保健約占家庭消費 14.8%（113 年家庭收支調查），65–74 歲每人健保醫療點數約為 15–64 歲的 2.7 倍、75 歲以上約 4 倍（健保 113 年統計）→ 65 歲起 +25%、75 歲起 +45%。長照用固定金額：家總調查有使用長照的家庭平均每月約 2.2 萬元，不隨基本支出縮放。預設讓每個人都付到規劃結束、不扣長照 2.0 補助，所以偏保守。這些都是估計，請依自己的情況調整。'))));
  syncs.push((inp) => { upToggle.checked = inp.upliftEnabled; });
  const upRows = [];
  upRows.push(numberField(controller, { key: 'uplift1Age', label: '醫療第一段起始年齡', step: 1, min: 40, max: 110, unit: '歲' }));
  upRows.push(numberField(controller, { key: 'uplift1Pct', label: '醫療第一段加成', step: 1, min: 0, max: 300, unit: '%' }));
  upRows.push(numberField(controller, { key: 'uplift2Age', label: '醫療第二段起始年齡', step: 1, min: 40, max: 115, unit: '歲' }));
  upRows.push(numberField(controller, { key: 'uplift2Pct', label: '醫療第二段加成', step: 1, min: 0, max: 300, unit: '%', help: '相對於退休時的基本支出，不是在第一段上再乘。' }));
  upRows.push(numberField(controller, { key: 'ltcMonthly', label: '長照（月）', unit: '$', step: 1000, min: 0, help: '每月固定金額（今天的購買力），不隨基本支出縮放。0 = 不計長照。' }));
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
      endHint.textContent = L ? `參考：${inp.retireAge} 歲的${L.sex === 'male' ? '男性' : '女性'}約 5% 會活到 ${L.age5} 歲；規劃到 ${inp.planEndAge} 歲時仍在世的機率約 ${Math.round(L.aliveAtEnd * 100)}%。` : '';
      if (b) {
        liLine.textContent = b.liMonthly > 0
          ? `法定請領年齡 ${b.statutoryAge} 歲；${b.liClaimAge} 歲起每月約 ${m(b.liMonthly)}${b.liClaimAge === b.statutoryAge ? '' : `（法定年齡時 ${m(b.liAtStatutory)}）`}。`
          : b.liLump > 0
            ? `年資未滿 15 年：${b.liLumpAge} 歲一次領約 ${m(b.liLump)}，加進資產。`
            : '沒有勞保年資。';
        npLine.textContent = b.npMonthly > 0
          ? `國保年資 ${b.npYears} 年，65 歲起每月約 ${m(b.npMonthly)}${b.npPremiumYears > 0 ? `；${b.npPremiumFrom}–64 歲每月繳保費約 1,330 元` : ''}。`
          : '';
        lpLine.textContent = b.lpLump > 0
          ? `${b.lpAge} 歲一次領 ${m(b.lpLump)}，那一年才加進資產。`
          : b.lpMonthly > 0 ? `${b.lpAge} 歲起每月約 ${m(b.lpMonthly)}，約領 ${b.lpYears} 年（平均餘命）後領完。` : '';
      }
      upLine.textContent = inp.upliftEnabled
        ? `換算：醫療 ${inp.uplift1Age} 歲起每月多 ${m((inp.spending * inp.uplift1Pct) / 100 / 12)}，${inp.uplift2Age} 歲起每月多 ${m((inp.spending * inp.uplift2Pct) / 100 / 12)}${inp.ltcMonthly > 0 ? `；長照 ${inp.ltcAge} 歲起每月 ${m(inp.ltcMonthly)}` : ''}（今天的購買力）。`
        : '';
    },
  };
}

/** Starting values for a new event, relative to the current plan. */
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

/** One line for the closed group: 「房租收入 55 歲起 2 萬／月、換車 65 歲 100 萬」. */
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

/**
 * 自訂收入與支出: a short list the user edits in place. Every change writes
 * the whole list back through controller.update({ events }).
 */
function eventsEditor(controller, group) {
  const box = group('自訂收入與支出',
    '把你自己知道的事放進來：房租、兼差這類每月收入；子女學費、房貸這類每月支出；賣房、遺產這類一次收入；換車、婚禮這類一次支出。金額用今天的購買力，每月收入預設跟著物價調整，勾「固定金額」則購買力每年約少 2%。一次收入／支出在那一年年初加進或扣出資產。最多 8 項。',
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
      // a change is written on blur/Enter, so by now focus may sit in the next box: keep it there
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset?.f : null;
      list.replaceChildren(...events.map(row));
      if (focused) list.querySelector(`[data-f="${focused}"]`)?.focus();
    },
  };
}
