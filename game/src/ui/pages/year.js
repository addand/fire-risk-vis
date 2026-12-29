// Page 3: one year per screen. Header, controls, three bars, chart, 退休紀錄, decisions.
import { h, clear } from '../dom.js';
import { createBars } from '../components/bars.js';
import { renderLog } from '../components/log.js';
import { inlineChoice, decisionDialog } from '../components/decision.js';
import { drawYearChart } from '../charts/yearChart.js';
import { wan } from '../format.js';

const TRIGGER_NOTES = { mandatory: '指標跌破門檻觸發', threshold: '指標到了門檻', world: '今年市場真的這樣走', chain: '故事的下一段' };

export function createYearPage(root, { band, handlers }) {
  const ageEl = h('span', { class: 'big-age', testid: 'year-age' });
  const calEl = h('span', { testid: 'year-calendar' });
  const codeEl = h('span', { class: 'codename' });
  const assetsEl = h('span', { testid: 'year-assets' });
  const btn = (testid, label, onClick, extra = {}) => h('button', { type: 'button', class: 'ctrl', testid, on: { click: onClick }, ...extra }, label);
  const pauseBtn = btn('btn-pause', '暫停', () => handlers.onPause());
  const speedBtns = [1, 2, 4].map((s) => btn(`btn-speed-${s}`, `${s}×`, () => handlers.onSpeed(s), { 'aria-pressed': 'false', 'data-speed': s }));
  const nextBtn = btn('btn-next-year', '下一年 »', () => handlers.onNext());
  const bars = createBars();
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
        h('p', { class: 'age-line' }, ageEl, h('span', { class: 'age-unit' }, '歲')),
        h('p', { class: 'meta-line' }, calEl, ' 年・', codeEl, '・資產 ', assetsEl),
      ),
      h('div', { class: 'controls', role: 'toolbar', 'aria-label': '播放速度' }, pauseBtn, speedBtns, nextBtn),
      stopNote,
      bars.el,
      chart,
      h('div', { class: 'log-head' }, h('h2', {}, '退休紀錄'), h('span', { class: 'quiet small' }, '最新的在前')),
      log,
    ),
    overlay,
  );
  root.append(page);

  let lastChartLen = -1;

  function update(state, view) {
    // Header = "now" straight from getState(): after a year is lived the engine has already moved
    // age/calendarYear forward, and the 退休紀錄 below labels each past year with its own age.
    ageEl.textContent = String(state.age);
    calEl.textContent = String(state.calendarYear);
    codeEl.textContent = state.codename || '';
    assetsEl.textContent = wan(state.assets);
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
      drawYearChart(chart, state, band);
      lastChartLen = len;
    }

    const shown = view.shown; // { pending, result }
    const small = shown && shown.pending.severity === 'small';
    const inline = small
      ? inlineChoice(shown.pending, { onChoose: handlers.onChoose, result: shown.result, disabled: view.botControlled })
      : null;
    renderLog(log, state, inline);

    clear(overlay);
    if (shown && !small) {
      const dlg = decisionDialog(shown.pending, {
        onChoose: handlers.onChoose,
        onContinue: handlers.onContinue,
        result: shown.result,
        disabled: view.botControlled,
        triggerNote: TRIGGER_NOTES[shown.pending.trigger] || '',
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
