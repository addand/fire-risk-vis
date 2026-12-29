// Page 1: 「如果你明天就退休」 form + second entrance 「幫我抽一個人生」.
import { h } from '../dom.js';
import { assumptionsList } from '../assumptions.js';
import { FAMILY_LABELS, PORTFOLIO_LABELS } from '../format.js';

export const DEFAULT_INPUTS = {
  age: 55,
  retireAge: 60,
  assets: 1500,
  home: 'own',
  loanBalance: 0,
  loanMonthly: 0,
  monthlySpend: 40000,
  insurance: true,
  family: 'partner_kids',
  portfolio: 'balanced',
};

function numField({ id, testid, label, unit, value, step = 1, min = 0, hint }) {
  return h(
    'div',
    { class: 'q' },
    h('label', { for: id }, label),
    h(
      'span',
      { class: 'input-wrap' },
      h('input', { id, name: id, type: 'number', inputmode: 'numeric', step, min, value: String(value), testid, 'aria-describedby': `${id}-err` }),
      unit ? h('span', { class: 'unit' }, unit) : null,
    ),
    hint ? h('span', { class: 'q-hint' }, hint) : null,
    h('span', { class: 'err', id: `${id}-err`, 'aria-live': 'polite' }),
  );
}

function selectField({ id, testid, label, value, options }) {
  return h(
    'div',
    { class: 'q' },
    h('label', { for: id }, label),
    h(
      'select',
      { id, name: id, testid, 'aria-describedby': `${id}-err` },
      Object.entries(options).map(([v, text]) => h('option', { value: v, selected: v === String(value) || undefined }, text)),
    ),
    h('span', { class: 'err', id: `${id}-err`, 'aria-live': 'polite' }),
  );
}

/** Read and validate; returns { inputs } or { errors: {fieldId: message} }. */
export function readForm(form, currentYear) {
  const num = (id) => {
    const raw = form.querySelector(`#${id}`).value.trim();
    return raw === '' ? NaN : Number(raw);
  };
  const v = {
    age: num('f-age'),
    retireAge: num('f-retire-age'),
    assets: num('f-assets'),
    loanBalance: num('f-loan-balance'),
    loanMonthly: num('f-loan-monthly'),
    monthlySpend: num('f-spend'),
  };
  const errors = {};
  if (!Number.isInteger(v.age) || v.age < 20 || v.age > 80) errors['f-age'] = '年紀請填 20 到 80 歲之間的整數。';
  if (!Number.isInteger(v.retireAge) || v.retireAge > 80) errors['f-retire-age'] = '退休年紀請填 80 歲以內的整數。';
  else if (Number.isInteger(v.age) && v.retireAge < v.age) errors['f-retire-age'] = '退休不能比現在還早喔，至少要和現在的年紀一樣。';
  if (!Number.isFinite(v.assets) || v.assets < 0) errors['f-assets'] = '資產請填 0 以上的數字，單位是萬。';
  else if (v.assets > 1000000) errors['f-assets'] = '超過 100 億了，這個遊戲可能幫不上你。';
  if (!Number.isFinite(v.loanBalance) || v.loanBalance < 0) errors['f-loan-balance'] = '沒有貸款就填 0。';
  if (!Number.isFinite(v.loanMonthly) || v.loanMonthly < 0) errors['f-loan-monthly'] = '每月還款請填 0 以上的數字。';
  else if (v.loanBalance > 0 && v.loanMonthly === 0) errors['f-loan-monthly'] = '還有貸款的話，每月還款要大於 0。';
  else if (v.loanBalance === 0 && v.loanMonthly > 0) errors['f-loan-monthly'] = '沒有貸款的話，每月還款填 0 就好。';
  if (!Number.isFinite(v.monthlySpend) || v.monthlySpend < 5000) errors['f-spend'] = '每月至少填 5,000 元，不然連便當都買不起。';
  else if (v.monthlySpend > 2000000) errors['f-spend'] = '每月 200 萬以上的生活，先讓我們羨慕一下。';
  if (Object.keys(errors).length) return { errors };
  return {
    inputs: {
      age: v.age,
      retireAge: v.retireAge,
      assets: v.assets,
      home: form.querySelector('#f-home').value,
      loanBalance: v.loanBalance,
      loanMonthly: v.loanMonthly,
      monthlySpend: v.monthlySpend,
      insurance: form.querySelector('#f-insurance').value === 'yes',
      family: form.querySelector('#f-family').value,
      portfolio: form.querySelector('#f-portfolio').value,
      currentYear,
    },
  };
}

export function renderEntry(root, { initial = DEFAULT_INPUTS, currentYear, assumptions, onSubmit, onRandom }) {
  const i = { ...DEFAULT_INPUTS, ...initial };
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
    '自動算進：通膨、勞保年金、健保費、醫療、長照 ▾',
  );
  const form = h(
    'form',
    { class: 'entry-form', novalidate: true },
    numField({ id: 'f-age', testid: 'input-age', label: '1. 你現在幾歲', unit: '歲', value: i.age }),
    numField({ id: 'f-retire-age', testid: 'input-retire-age', label: '2. 打算幾歲退休', unit: '歲', value: i.retireAge }),
    numField({ id: 'f-assets', testid: 'input-assets', label: '3. 可以投資的資產（不含房子）', unit: '萬', value: i.assets, step: 10 }),
    selectField({ id: 'f-home', testid: 'input-home', label: '4. 住的地方', value: i.home, options: { own: '自己有房', rent: '租屋（房租每月 15,000 元自動算進）' } }),
    h(
      'div',
      { class: 'q-pair' },
      numField({ id: 'f-loan-balance', testid: 'input-loan-balance', label: '5. 還有多少貸款', unit: '萬', value: i.loanBalance, step: 10, hint: '房貸車貸合併' }),
      numField({ id: 'f-loan-monthly', testid: 'input-loan-monthly', label: '每月還多少', unit: '元', value: i.loanMonthly, step: 1000 }),
    ),
    numField({ id: 'f-spend', testid: 'input-spend', label: '6. 退休後每月想花多少', unit: '元', value: i.monthlySpend, step: 1000, hint: '不含房租和貸款' }),
    selectField({ id: 'f-insurance', testid: 'input-insurance', label: '7. 有沒有醫療或長照保險', value: i.insurance ? 'yes' : 'no', options: { yes: '有（老年醫療和照顧打 7 折）', no: '沒有' } }),
    selectField({ id: 'f-family', testid: 'input-family', label: '8. 家裡有誰', value: i.family, options: FAMILY_LABELS }),
    h(
      'details',
      { class: 'advanced' },
      h('summary', { testid: 'advanced-toggle' }, '進階：投資組合'),
      selectField({ id: 'f-portfolio', testid: 'input-portfolio', label: '投資組合', value: i.portfolio, options: PORTFOLIO_LABELS }),
    ),
    errSummary,
    h('button', { type: 'submit', class: 'btn primary big', testid: 'btn-retire-now' }, '我現在就退休'),
    toggle,
    panel,
  );
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    form.querySelectorAll('.err').forEach((e) => (e.textContent = ''));
    form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
    const res = readForm(form, currentYear);
    if (res.errors) {
      for (const [id, msg] of Object.entries(res.errors)) {
        form.querySelector(`#${id}-err`).textContent = msg;
        form.querySelector(`#${id}`).setAttribute('aria-invalid', 'true');
      }
      errSummary.textContent = '有幾格需要再看一下。';
      form.querySelector('[aria-invalid]')?.focus();
      return;
    }
    errSummary.textContent = '';
    onSubmit(res.inputs);
  });

  root.append(
    h(
      'section',
      { class: 'page entry-page', testid: 'entry-page', 'aria-labelledby': 'entry-title' },
      h('p', { class: 'eyebrow' }, '退休人生模擬器'),
      h('h1', { id: 'entry-title', class: 'headline' }, '如果你明天就退休'),
      h('p', { class: 'lede' }, '填 8 題，抽一條退休人生，一年一年過完。錢會不會比你先走？'),
      h(
        'div',
        { class: 'entry-grid' },
        h('div', { class: 'card' }, form),
        h(
          'aside',
          { class: 'card random-card' },
          h('h2', {}, '懶得填？'),
          h('p', { class: 'quiet' }, '隨機給你一組台灣常見的起始條件，直接開始。'),
          h('button', { type: 'button', class: 'btn secondary big', testid: 'btn-random-life', on: { click: onRandom } }, '幫我抽一個人生'),
        ),
      ),
    ),
  );
}
