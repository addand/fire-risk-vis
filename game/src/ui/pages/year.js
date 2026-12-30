// Page 3: one year per screen. Header, controls, three bars, chart, 退休紀錄, decisions.
import { h, clear } from '../dom.js';
import { createBars } from '../components/bars.js';
import { renderLog } from '../components/log.js';
import { decisionDialog } from '../components/decision.js';
import { drawYearChart } from '../charts/yearChart.js';
import { wan } from '../format.js';

// 一個手機畫面放得下（Alex 2026-12-30）：資產圖矮一半，紀錄只列最近 3 年
const CHART_HEIGHT = 120;
const LOG_YEARS = 3;

const TRIGGER_NOTES = { mandatory: '指標跌破門檻觸發', threshold: '指標到了門檻', world: '今年市場真的這樣走', chain: '故事的下一段' };

/** 家庭狀況一行：另一半在不在、有沒有兒女、毛小孩（Alex 2026-12-30）。 */
export function familyText(state) {
  const f = state.family || {};
  const fl = state.flags || {};
  const parts = [];
  if (f.partner) parts.push(f.partnerAlive ? '另一半在身邊' : '另一半已離開');
  else parts.push('單身');
  parts.push(f.kids ? '有兒女' : '沒有兒女');
  if (fl.has_grandchild) parts.push('有孫子');
  if (fl.has_pet && !fl.pet_memory) parts.push('養了毛小孩');
  else if (fl.second_pet) parts.push('又養了一隻毛小孩');
  else if (fl.pet_memory) parts.push('毛小孩已離開');
  return parts.join('・');
}

export function createYearPage(root, { band, handlers }) {
  const ageEl = h('span', { class: 'big-age', testid: 'year-age' });
  const calEl = h('span', { testid: 'year-calendar' });
  const codeEl = h('span', { class: 'codename' });
  const familyEl = h('span', { class: 'family-line', testid: 'year-family' });
  const assetsEl = h('span', { class: 'head-assets-num', testid: 'year-assets' });
  const stockEl = h('span', { testid: 'year-stock' });
  const bondEl = h('span', { testid: 'year-bond' });
  const cashEl = h('span', { testid: 'year-cash' });
  const cashWrap = h('span', { class: 'mix-cash' }, '・現金 ', cashEl);
  const mixStock = h('span', { class: 'mix-seg mix-stock' });
  const mixBond = h('span', { class: 'mix-seg mix-bond' });
  const mixCash = h('span', { class: 'mix-seg mix-cashseg' });
  const mixBar = h('span', { class: 'mix-bar', testid: 'year-mix', role: 'img' }, mixStock, mixBond, mixCash);
  let logExpanded = false;
  let lastState = null;
  let lastView = null;
  const btn = (testid, label, onClick, extra = {}) => h('button', { type: 'button', class: 'ctrl', testid, on: { click: onClick }, ...extra }, label);
  const pauseBtn = btn('btn-pause', '暫停', () => handlers.onPause());
  const speedBtns = [1, 2, 4].map((s) => btn(`btn-speed-${s}`, `${s}×`, () => handlers.onSpeed(s), { 'aria-pressed': 'false', 'data-speed': s }));
  const nextBtn = btn('btn-next-year', '下一年 »', () => handlers.onNext());
  const bars = createBars({ compact: true });
  const chart = h('div', { class: 'chart year-chart', testid: 'year-chart' });
  const log = h('div', { class: 'year-log', testid: 'year-log', 'aria-label': '退休紀錄' });
  const stopNote = h('p', { class: 'stop-note', role: 'status', 'aria-live': 'polite' });
  const overlay = h('div', { class: 'overlay-slot' });

  const page = h(
    'section',
    { class: 'page year-page', testid: 'year-page', 'aria-label': '一年一畫面' },
    h(
      'div',
      { class: 'card year-card' },
      h(
        'header',
        { class: 'year-head' },
        h(
          'div',
          { class: 'head-top' },
          h('p', { class: 'age-line' }, ageEl, h('span', { class: 'age-unit' }, '歲')),
          h('p', { class: 'head-assets' }, h('span', { class: 'quiet small' }, '總資產'), assetsEl),
        ),
        h('p', { class: 'meta-line' }, calEl, ' 年・', codeEl),
        h('p', { class: 'meta-line family' }, familyEl),
        h('div', { class: 'mix-line' }, mixBar, h('span', { class: 'mix-text' }, '股票 ', stockEl, '・債券 ', bondEl, cashWrap)),
      ),
      h('div', { class: 'controls', role: 'toolbar', 'aria-label': '播放速度' }, pauseBtn, speedBtns, nextBtn),
      stopNote,
      bars.el,
      chart,
      h('div', { class: 'log-head' }, h('h2', {}, '退休紀錄'), h('span', { class: 'quiet small' }, '最近 3 年，最新的在前')),
      log,
    ),
    overlay,
  );
  root.append(page);

  let lastChartLen = -1;

  function update(state, view) {
    // Header = "now" straight from getState(): after a year is lived the engine has already moved
    // age/calendarYear forward, and the 退休紀錄 below labels each past year with its own age.
    // 跳出事件時，上方年紀顯示事件那一年（Alex 2026-12-30：68 歲的事件配 69 歲的標頭）
    const at = view.shown && view.shown.pending ? view.shown.pending : state;
    ageEl.textContent = String(at.age);
    calEl.textContent = String(at.calendarYear);
    codeEl.textContent = state.codename || '';
    familyEl.textContent = familyText(state);
    assetsEl.textContent = wan(state.assets);
    // 引擎只記總資產和比例（每年照比例算報酬），股票金額 = 總資產 × 股票比例
    const a = Math.max(0, state.assets || 0);
    const st = state.stockShare ?? 0;
    const bd = state.bondShare ?? 0;
    const cs = state.cashShare ?? Math.max(0, 1 - st - bd);
    stockEl.textContent = wan(a * st);
    bondEl.textContent = wan(a * bd);
    cashEl.textContent = wan(a * cs);
    cashWrap.hidden = !(cs > 0.001);
    mixStock.style.width = `${st * 100}%`;
    mixBond.style.width = `${bd * 100}%`;
    mixCash.style.width = `${cs * 100}%`;
    mixBar.setAttribute('aria-label', `股票 ${Math.round(st * 100)}%、債券 ${Math.round(bd * 100)}%${cs > 0.001 ? `、現金 ${Math.round(cs * 100)}%` : ''}`);
    lastState = state;
    lastView = view;
    bars.update(state.indices);

    const playing = view.playing && state.phase !== 'over';
    pauseBtn.textContent = playing ? '暫停' : '繼續';
    pauseBtn.setAttribute('aria-pressed', String(!playing));
    for (const b of speedBtns) b.setAttribute('aria-pressed', String(playing && Number(b.dataset.speed) === view.speed));
    const blocked = !view.canNext || (state.phase === 'decision' && !view.shown?.result);
    nextBtn.disabled = blocked;
    stopNote.textContent = view.stopNote || '';

    const len = (state.history || []).length;
    if (len !== lastChartLen || view.forceChart) {
      drawYearChart(chart, state, band, { height: CHART_HEIGHT });
      lastChartLen = len;
    }

    const shown = view.shown; // { pending, result }
    // 小、中、大事件都用對話框（Alex 2026-12-30）：小事件是比較輕的樣式
    renderLog(log, state, null, {
      limit: LOG_YEARS,
      expanded: logExpanded,
      onToggle: () => {
        logExpanded = !logExpanded;
        if (lastState) update(lastState, { ...lastView, forceChart: false });
      },
    });

    clear(overlay);
    if (shown) {
      const dlg = decisionDialog(shown.pending, {
        onChoose: handlers.onChoose,
        onContinue: handlers.onContinue,
        result: shown.result,
        disabled: view.botControlled,
        triggerNote: TRIGGER_NOTES[shown.pending.trigger] || '',
        animate: !!view.animate,
      });
      overlay.append(dlg);
      document.body.classList.add('dialog-open');
      // The dialog is rebuilt on every update, so focus always moves into it.
      const target = shown.result ? dlg.querySelector('[data-testid="btn-continue"]') : dlg.querySelector('[role="dialog"]');
      target?.focus?.();
    } else {
      document.body.classList.remove('dialog-open');
    }
  }

  function destroy() {
    document.body.classList.remove('dialog-open');
  }
  return { el: page, update, destroy };
}
