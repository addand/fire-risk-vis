// Page 2: 退休通知單. Number hidden until the ending. No indices here.
import { h } from '../shared/dom.js';
import { drawFanChart } from '../charts/fanChart.js';
import { wan, yuan, wanPerYearAsMonthly, HOME_LABELS, FAMILY_LABELS, PORTFOLIO_LABELS, LIFESTYLE_LABELS } from '../shared/format.js';

export function hiddenNumber(state) {
  return `No. TW-${state.retireYear}-????`;
}

const yuanN = (v) => `${Math.round(v).toLocaleString('en-US')} 元`;

function housingText(inp) {
  if (inp.home === 'rent') return `租屋住，每月房租 ${yuanN(inp.rentMonthly)}`;
  if (inp.home === 'family') return '和家人同住，不用付房租';
  if (inp.mortgageMonthly > 0) return `住在自己的房子，房貸每月 ${yuanN(inp.mortgageMonthly)}，預計 ${inp.retireAge + inp.mortgageYears - 1} 歲繳完`;
  return '住在自己的房子，房貸已經繳清';
}

function summaryText(inp, s) {
  const parts = [];
  if (inp.archetypeName) parts.push(`這次抽到的是「${inp.archetypeName}」。`);
  parts.push(`${s.retireYear} 年，你 ${inp.retireAge} 歲，正式退休。`);
  parts.push(`手上有 ${wan(inp.assets)}可以投資，${housingText(inp)}。`);
  parts.push(`退休後一年預計花 ${wan(inp.annualSpend)}，${inp.insurancePremium > 0 ? `醫療或長照保險一年繳 ${inp.insurancePremium} 萬` : '沒有醫療或長照保險'}。`);
  if (s.lifestyle) parts.push(`照這個花法，這會是一段「${LIFESTYLE_LABELS[s.lifestyle]}」的退休生活。`);
  if (s.laborInsurance) parts.push(`勞保年金從 ${s.laborInsurance.startAge} 歲開始領，${wanPerYearAsMonthly(s.laborInsurance.annual)}。`);
  return parts.join('');
}

export function renderNotice(root, { state, lives, band, onStart }) {
  const inp = state.inputs;
  const cells = [
    ['退休年紀', `${inp.retireAge} 歲（${state.retireYear} 年）`],
    ['可投資資產', wan(inp.assets)],
    ['房子', HOME_LABELS[inp.home] || inp.home],
    inp.home === 'rent' ? ['房租', `每月 ${yuanN(inp.rentMonthly)}`] : ['房貸', inp.mortgageMonthly > 0 ? `每月 ${yuanN(inp.mortgageMonthly)}，還剩 ${inp.mortgageYears} 年` : '沒有'],
    ['年支出', `${wan(inp.annualSpend)}${state.lifestyle ? `（${LIFESTYLE_LABELS[state.lifestyle]}）` : ''}`],
    ['保險', inp.insurancePremium > 0 ? `年繳 ${inp.insurancePremium} 萬` : '沒有'],
    ['投資組合', PORTFOLIO_LABELS[inp.portfolio] || inp.portfolio],
    ['推估勞保年資', `${Math.max(0, inp.retireAge - 22)} 年`],
    ['家庭', FAMILY_LABELS[inp.family] || inp.family],
  ];
  const chart = h('div', { class: 'chart', testid: 'notice-chart' });
  const page = h(
    'section',
    { class: 'page notice-page', testid: 'notice-page', 'aria-labelledby': 'notice-title' },
    h(
      'div',
      { class: 'card notice-card' },
      h(
        'header',
        { class: 'notice-head' },
        h('h1', { id: 'notice-title' }, '退休通知單'),
        h('span', { class: 'notice-number mono', testid: 'notice-number' }, hiddenNumber(state)),
      ),
      h('p', { class: 'notice-codename', testid: 'notice-codename' }, state.codename),
      h('p', { class: 'notice-summary', testid: 'notice-summary' }, summaryText(inp, state)),
      h('dl', { class: 'cond-grid' }, cells.map(([k, v]) => h('div', { class: 'cond' }, h('dt', {}, k), h('dd', {}, v)))),
      chart,
      h('p', { class: 'chart-caption' }, '這 100 條線，都是你。接下來你會走其中一條。'),
      h('button', { type: 'button', class: 'btn primary big', testid: 'btn-start', on: { click: onStart } }, '開始退休'),
    ),
  );
  root.append(page);
  drawFanChart(chart, { lives, band });
}
