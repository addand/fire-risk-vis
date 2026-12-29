// Page 2: 退休通知單. Number hidden until the ending. No indices here.
import { h } from '../dom.js';
import { drawFanChart } from '../charts/fanChart.js';
import { wan, yuan, wanPerYearAsMonthly, HOME_LABELS, FAMILY_LABELS, PORTFOLIO_LABELS } from '../format.js';

export function hiddenNumber(state) {
  return `No. TW-${state.retireYear}-????`;
}

function summaryText(inp, s) {
  const parts = [];
  parts.push(`${s.retireYear} 年，你 ${inp.retireAge} 歲，正式退休。`);
  parts.push(`手上有 ${wan(inp.assets)}可以投資，${inp.home === 'own' ? '住在自己的房子' : '租屋住'}`);
  parts.push(inp.loanBalance > 0 ? `，還有 ${wan(inp.loanBalance)}貸款、每月還 ${yuan(inp.loanMonthly)}。` : '，沒有貸款。');
  parts.push(`退休後每月想花 ${yuan(inp.monthlySpend)}，${inp.insurance ? '有' : '沒有'}醫療或長照保險。`);
  if (s.laborInsurance) parts.push(`勞保年金從 ${s.laborInsurance.startAge} 歲開始領，${wanPerYearAsMonthly(s.laborInsurance.annual)}。`);
  if (inp.age < inp.retireAge) parts.push(`（從現在 ${inp.age} 歲到退休這幾年，資產會先跟著市場走。）`);
  return parts.join('');
}

export function renderNotice(root, { state, lives, band, onStart }) {
  const inp = state.inputs;
  const cells = [
    ['退休年紀', `${inp.retireAge} 歲（${state.retireYear} 年）`],
    ['可投資資產', wan(inp.assets)],
    ['房子', HOME_LABELS[inp.home] || inp.home],
    ['貸款', inp.loanBalance > 0 ? `${wan(inp.loanBalance)}，每月 ${yuan(inp.loanMonthly)}` : '沒有'],
    ['每月花費', yuan(inp.monthlySpend)],
    ['保險', inp.insurance ? '有醫療或長照險' : '沒有'],
    ['投資組合', PORTFOLIO_LABELS[inp.portfolio] || inp.portfolio],
    ['推估勞保年資', `${Math.max(0, inp.retireAge - 22)} 年`],
    ['家裡', FAMILY_LABELS[inp.family] || inp.family],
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
