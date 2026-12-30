// Page 1 (v4): cover with two entrances; 「用自己的條件玩」 expands the form (three groups, no numbers).
import { h, clear } from '../shared/dom.js';
import { assumptionsList } from '../components/assumptionsList.js';
import { drawFanChart } from '../charts/fanChart.js';

export const DEFAULT_INPUTS = {
  retireAge: 60,
  assets: 1500,
  annualSpend: 48,
  home: 'own',
  mortgageMonthly: 0,
  mortgageYears: 0,
  rentMonthly: 15000,
  partner: true,
  kids: true,
  insurancePremium: 3,
  portfolio: 'balanced',
};

export const PORTFOLIO_CARDS = {
  conservative: { name: '保守', stock: 30, bond: 70, note: '股票少、債券多，大跌時資產掉得比較少，平常也漲得比較慢。' },
  balanced: { name: '平衡', stock: 60, bond: 40, note: '股債六四，跌的時候會痛，但不會痛太久。' },
  aggressive: { name: '積極', stock: 90, bond: 10, note: '幾乎都是股票，起伏很大，大跌那幾年會很難熬。' },
};

const FIELD_KEYS = {
  'f-retire-age': 'retireAge',
  'f-assets': 'assets',
  'f-spend': 'annualSpend',
  'f-mortgage-monthly': 'mortgageMonthly',
  'f-mortgage-years': 'mortgageYears',
  'f-rent': 'rentMonthly',
  'f-premium': 'insurancePremium',
};

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

function numField({ id, testid, label, unit, value, step = 1, min = 0, hint, onInput }) {
  return h(
    'div',
    { class: 'q' },
    h('label', { for: id }, label),
    hint ? h('span', { class: 'q-hint', id: `${id}-hint` }, hint) : null,
    h(
      'span',
      { class: 'input-wrap' },
      h('input', {
        id,
        name: id,
        type: 'number',
        inputmode: 'decimal',
        step,
        min,
        value: Number.isFinite(value) ? String(value) : '',
        testid,
        'aria-describedby': hint ? `${id}-hint ${id}-err` : `${id}-err`,
        on: onInput ? { input: onInput } : undefined,
      }),
      unit ? h('span', { class: 'unit' }, unit) : null,
    ),
    h('span', { class: 'err', id: `${id}-err`, 'aria-live': 'polite' }),
  );
}

/** Buttons that act like radios: the selected one shows ✓ (not color only). */
function choiceGroup({ name, label, value, options, onPick, testidPrefix }) {
  const labelId = `${name}-label`;
  return h(
    'div',
    { class: 'q' },
    h('span', { class: 'q-label', id: labelId }, label),
    h(
      'div',
      { class: 'choice-row', role: 'radiogroup', 'aria-labelledby': labelId },
      Object.entries(options).map(([v, text]) => {
        const on = v === String(value);
        return h(
          'button',
          {
            type: 'button',
            class: `choice${on ? ' selected' : ''}`,
            role: 'radio',
            'aria-checked': String(on),
            testid: `${testidPrefix}-${v}`,
            on: { click: () => onPick(v) },
          },
          h('span', { class: 'check', 'aria-hidden': 'true' }, on ? '✓' : ''),
          text,
        );
      }),
    ),
  );
}

/** Validate the form state; returns { inputs } or { errors: {fieldId: message} }. */
export function validateForm(f, currentYear) {
  const errors = {};
  const retireAge = num(f.retireAge);
  const assets = num(f.assets);
  const annualSpend = num(f.annualSpend);
  if (!Number.isInteger(retireAge) || retireAge < 40 || retireAge > 80) errors['f-retire-age'] = '退休年紀請填 40 到 80 歲之間的整數。';
  if (!Number.isFinite(assets) || assets < 0) errors['f-assets'] = '請填 0 以上的數字，單位是萬。';
  else if (assets > 1000000) errors['f-assets'] = '超過 100 億了，這個遊戲可能幫不上你。';
  if (!Number.isFinite(annualSpend) || annualSpend < 6) errors['f-spend'] = '一年至少填 6 萬，不然連便當都買不起。';
  else if (annualSpend > 2400) errors['f-spend'] = '一年 2,400 萬以上的生活，先讓我們羨慕一下。';
  let mortgageMonthly = 0;
  let mortgageYears = 0;
  let rentMonthly = 0;
  if (f.home === 'own' && f.mortgage === 'paying') {
    mortgageMonthly = num(f.mortgageMonthly);
    mortgageYears = num(f.mortgageYears);
    if (!Number.isFinite(mortgageMonthly) || mortgageMonthly <= 0) errors['f-mortgage-monthly'] = '每月繳多少？已經繳清的話請選「已繳清」。';
    if (!Number.isInteger(mortgageYears) || mortgageYears < 1 || mortgageYears > 40) errors['f-mortgage-years'] = '還剩幾年請填 1 到 40 的整數。';
  }
  if (f.home === 'rent') {
    rentMonthly = num(f.rentMonthly);
    if (!Number.isFinite(rentMonthly) || rentMonthly <= 0) errors['f-rent'] = '每月租金要大於 0。';
  }
  let insurancePremium = 0;
  if (f.insured === 'yes') {
    insurancePremium = num(f.insurancePremium);
    if (!Number.isFinite(insurancePremium) || insurancePremium <= 0) errors['f-premium'] = '每年繳多少？沒有保險的話請選「沒有」。';
    else if (insurancePremium > 500) errors['f-premium'] = '一年超過 500 萬？請再確認一下單位是萬。';
  }
  if (Object.keys(errors).length) return { errors };
  return {
    inputs: {
      retireAge,
      assets,
      annualSpend,
      home: f.home,
      mortgageMonthly,
      mortgageYears,
      rentMonthly,
      partner: f.partner === 'yes',
      kids: f.kids === 'yes',
      insurancePremium,
      portfolio: f.portfolio,
      currentYear,
    },
  };
}

/** Monthly fixed outgoings for the summary bar (元／月, today's money). */
export function monthlyFixed(f) {
  const safe = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  const living = (num(f.annualSpend) * 10000) / 12;
  const housing = f.home === 'rent' ? num(f.rentMonthly) : f.home === 'own' && f.mortgage === 'paying' ? num(f.mortgageMonthly) : 0;
  const insurance = f.insured === 'yes' ? (num(f.insurancePremium) * 10000) / 12 : 0;
  return { living: safe(living), housing: safe(housing), housingLabel: f.home === 'rent' ? '房租' : '房貸', insurance: safe(insurance) };
}

const yuan = (v) => `${Math.round(v).toLocaleString('en-US')} 元`;

function formStateFrom(i) {
  return {
    retireAge: i.retireAge,
    assets: i.assets,
    annualSpend: i.annualSpend,
    home: i.home === 'rent' || i.home === 'family' ? i.home : 'own',
    mortgage: i.mortgageMonthly > 0 ? 'paying' : 'paid',
    mortgageMonthly: i.mortgageMonthly > 0 ? i.mortgageMonthly : 20000,
    mortgageYears: i.mortgageYears > 0 ? i.mortgageYears : 10,
    rentMonthly: i.rentMonthly > 0 ? i.rentMonthly : 15000,
    partner: i.partner === false ? 'no' : 'yes',
    kids: i.kids === false ? 'no' : 'yes',
    insured: i.insurancePremium > 0 ? 'yes' : 'no',
    insurancePremium: i.insurancePremium > 0 ? i.insurancePremium : 3,
    portfolio: i.portfolio || 'balanced',
  };
}

export function renderEntry(root, { initial = DEFAULT_INPUTS, currentYear, assumptions, cover, openForm = false, onSubmit, onRandom }) {
  const f = formStateFrom({ ...DEFAULT_INPUTS, ...initial });
  const formWrap = h('div', { class: 'form-wrap', id: 'entry-form-wrap', testid: 'entry-form', hidden: !openForm });
  const coverChart = h('div', { class: 'chart cover-chart', testid: 'cover-chart' });

  const ownBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn outline big',
      testid: 'btn-own-conditions',
      'aria-expanded': String(openForm),
      'aria-controls': 'entry-form-wrap',
      on: {
        click: () => {
          const open = formWrap.hidden;
          formWrap.hidden = !open;
          ownBtn.setAttribute('aria-expanded', String(open));
          if (open) formWrap.querySelector('input')?.focus();
        },
      },
    },
    '用自己的條件玩',
  );

  const sumBar = h('div', { class: 'sum-bar', 'aria-hidden': 'true' });
  const sumText = h('p', { class: 'sum-text' });
  const mortgageEnd = h('p', { class: 'q-note', testid: 'mortgage-end-note', 'aria-live': 'polite' });

  function paintMortgageEnd() {
    const yrs = num(f.mortgageYears);
    const age = num(f.retireAge);
    mortgageEnd.textContent = Number.isInteger(yrs) && yrs > 0 && Number.isInteger(age) ? `預計 ${age + yrs - 1} 歲繳完房貸` : '';
  }

  function paintSummary() {
    const m = monthlyFixed(f);
    const total = m.living + m.housing + m.insurance;
    clear(sumBar);
    const parts = [
      ['living', '生活', m.living],
      ['housing', m.housingLabel, m.housing],
      ['insurance', '保險', m.insurance],
    ].filter(([, , v]) => v > 0);
    for (const [k, , v] of parts) sumBar.append(h('span', { class: `seg seg-${k}`, style: { width: `${total > 0 ? (v / total) * 100 : 0}%` } }));
    sumText.textContent = total > 0 ? `每月固定支出約 ${yuan(total)}：${parts.map(([, label, v]) => `${label} ${yuan(v)}`).join('、')}` : '每月固定支出：請先填年花費';
  }

  // Typed values live in `f`, so re-painting a group keeps them.
  const bind = (key) => (ev) => {
    f[key] = ev.target.value;
    paintSummary();
    if (key === 'mortgageYears' || key === 'retireAge') paintMortgageEnd();
  };

  const lifeGroup = h('div', { class: 'group-body' });
  function paintLife() {
    clear(lifeGroup);
    lifeGroup.append(
      choiceGroup({
        name: 'home',
        label: '住的地方',
        value: f.home,
        testidPrefix: 'opt-home',
        options: { own: '自有房', rent: '租屋', family: '和家人同住（免租）' },
        onPick: (v) => {
          f.home = v;
          paintLife();
          paintSummary();
        },
      }),
    );
    if (f.home === 'own') {
      lifeGroup.append(
        choiceGroup({
          name: 'mortgage',
          label: '房貸',
          value: f.mortgage,
          testidPrefix: 'opt-mortgage',
          options: { paid: '已繳清', paying: '還在繳' },
          onPick: (v) => {
            f.mortgage = v;
            paintLife();
            paintSummary();
          },
        }),
      );
      if (f.mortgage === 'paying') {
        lifeGroup.append(
          h(
            'div',
            { class: 'q-pair' },
            numField({ id: 'f-mortgage-monthly', testid: 'input-mortgage-monthly', label: '每月繳', unit: '元', value: num(f.mortgageMonthly), step: 1000, onInput: bind('mortgageMonthly') }),
            numField({ id: 'f-mortgage-years', testid: 'input-mortgage-years', label: '還剩幾年', unit: '年', value: num(f.mortgageYears), onInput: bind('mortgageYears') }),
          ),
          mortgageEnd,
        );
        paintMortgageEnd();
      }
    }
    if (f.home === 'rent') {
      lifeGroup.append(numField({ id: 'f-rent', testid: 'input-rent', label: '每月租金', unit: '元', value: num(f.rentMonthly), step: 1000, hint: '租金會跟著通膨調整', onInput: bind('rentMonthly') }));
    }
    lifeGroup.append(
      choiceGroup({ name: 'partner', label: '有伴侶嗎', value: f.partner, testidPrefix: 'opt-partner', options: { yes: '有', no: '沒有' }, onPick: (v) => ((f.partner = v), paintLife()) }),
      choiceGroup({ name: 'kids', label: '有兒女嗎', value: f.kids, testidPrefix: 'opt-kids', options: { yes: '有', no: '沒有' }, onPick: (v) => ((f.kids = v), paintLife()) }),
      choiceGroup({
        name: 'insured',
        label: '醫療或長照保險',
        value: f.insured,
        testidPrefix: 'opt-insurance',
        options: { yes: '有', no: '沒有' },
        onPick: (v) => {
          f.insured = v;
          paintLife();
          paintSummary();
        },
      }),
    );
    if (f.insured === 'yes') {
      lifeGroup.append(
        numField({ id: 'f-premium', testid: 'input-premium', label: '每年繳', unit: '萬', value: num(f.insurancePremium), step: 0.5, hint: '有繳的話，老年醫療和照顧費打 7 折', onInput: bind('insurancePremium') }),
      );
    }
  }

  const investGroup = h('div', { class: 'group-body' });
  function paintInvest() {
    clear(investGroup);
    const row = h('div', { class: 'portfolio-row', role: 'radiogroup', 'aria-label': '投資方式' });
    for (const [k, c] of Object.entries(PORTFOLIO_CARDS)) {
      const on = f.portfolio === k;
      row.append(
        h(
          'button',
          {
            type: 'button',
            class: `portfolio-card${on ? ' selected' : ''}`,
            role: 'radio',
            'aria-checked': String(on),
            testid: `opt-portfolio-${k}`,
            on: { click: () => ((f.portfolio = k), paintInvest()) },
          },
          h('span', { class: 'pc-head' }, h('span', { class: 'check', 'aria-hidden': 'true' }, on ? '✓' : ''), c.name),
          h(
            'span',
            { class: 'mix-bar', 'aria-hidden': 'true' },
            h('span', { class: 'mix-stock', style: { width: `${c.stock}%` } }),
            h('span', { class: 'mix-bond', style: { width: `${c.bond}%` } }),
          ),
          h('span', { class: 'pc-mix' }, `股 ${c.stock}／債 ${c.bond}`),
        ),
      );
    }
    investGroup.append(row, h('p', { class: 'q-note', testid: 'portfolio-note' }, PORTFOLIO_CARDS[f.portfolio].note));
  }

  const errSummary = h('p', { class: 'err-summary', role: 'alert', testid: 'form-errors' });
  const panel = h('div', { class: 'assumptions-panel', id: 'assumptions-panel', testid: 'assumptions-panel', hidden: true }, assumptionsList(assumptions));
  const toggle = h(
    'button',
    {
      type: 'button',
      class: 'link-btn',
      testid: 'assumptions-toggle',
      'aria-expanded': 'false',
      'aria-controls': 'assumptions-panel',
      on: {
        click: () => {
          const open = panel.hidden;
          panel.hidden = !open;
          toggle.setAttribute('aria-expanded', String(open));
        },
      },
    },
    '看假設 ▾',
  );

  const form = h(
    'form',
    { class: 'entry-form', novalidate: true },
    h('p', { class: 'form-intro' }, '這是你個人的退休人生，請填你能動用的資產和自己負擔的支出。'),
    h(
      'fieldset',
      { class: 'group' },
      h('legend', {}, '我的退休'),
      numField({ id: 'f-retire-age', testid: 'input-retire-age', label: '幾歲退休', unit: '歲', value: num(f.retireAge), onInput: bind('retireAge') }),
      numField({ id: 'f-assets', testid: 'input-assets', label: '可投資資產', unit: '萬', value: num(f.assets), step: 10, hint: '存款、股票、ETF、債券，不含自住房', onInput: bind('assets') }),
      numField({ id: 'f-spend', testid: 'input-spend', label: '預計年花費', unit: '萬', value: num(f.annualSpend), hint: '家庭支出，不含房貸、保險，自動計入通膨', onInput: bind('annualSpend') }),
    ),
    h('fieldset', { class: 'group' }, h('legend', {}, '我的生活'), lifeGroup),
    h('fieldset', { class: 'group' }, h('legend', {}, '我的投資方式'), investGroup),
    h('div', { class: 'summary', testid: 'monthly-summary' }, sumBar, sumText),
    errSummary,
    h('button', { type: 'submit', class: 'btn primary big solid', testid: 'btn-retire-now' }, '退休！'),
    h('p', { class: 'auto-note' }, '已自動算進通膨、勞保年金、健保、醫療、長照 ', toggle),
    panel,
  );
  paintLife();
  paintInvest();
  paintSummary();

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    form.querySelectorAll('.err').forEach((e) => (e.textContent = ''));
    form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
    // 以畫面上的值為準（程式或測試直接改 value 時不會觸發 input 事件）
    for (const [id, key] of Object.entries(FIELD_KEYS)) {
      const el = form.querySelector(`#${id}`);
      if (el) f[key] = el.value;
    }
    const res = validateForm(f, currentYear);
    if (res.errors) {
      for (const [id, msg] of Object.entries(res.errors)) {
        const err = form.querySelector(`#${id}-err`);
        if (err) err.textContent = msg;
        form.querySelector(`#${id}`)?.setAttribute('aria-invalid', 'true');
      }
      errSummary.textContent = '有幾格需要再看一下。';
      form.querySelector('[aria-invalid]')?.focus();
      return;
    }
    errSummary.textContent = '';
    onSubmit(res.inputs);
  });
  formWrap.append(form);

  root.append(
    h(
      'section',
      { class: 'page entry-page', testid: 'entry-page', 'aria-labelledby': 'entry-title' },
      h(
        'div',
        { class: 'cover card', testid: 'entry-cover' },
        h('p', { class: 'eyebrow' }, '退休人生模擬器'),
        h('h1', { id: 'entry-title', class: 'headline' }, '如果你明天就退休'),
        h('p', { class: 'hook' }, '你的錢，會比你活得久嗎？'),
        h('figure', { class: 'cover-figure' }, coverChart, h('figcaption', {}, h('span', { class: 'tag' }, '示意'), ' 同樣的起點，100 種不同的人生')),
        h('p', { class: 'quiet' }, '用 3 到 5 分鐘，過完退休後的幾十年。'),
        h(
          'div',
          { class: 'cover-actions' },
          h('button', { type: 'button', class: 'btn primary big solid', testid: 'btn-random-life', on: { click: onRandom } }, '幫我抽一個人生', h('span', { class: 'btn-sub' }, '不用填資料，直接開始')),
          ownBtn,
        ),
      ),
      formWrap,
    ),
  );
  if (cover && cover.band && cover.band.length) drawFanChart(coverChart, { lives: cover.lives, band: cover.band, height: 150, axes: false, label: '示意：同樣的起點，100 種不同的人生' });
}
