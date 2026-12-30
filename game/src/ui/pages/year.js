// Page 3: one year per screen. Header, controls, three bars, chart, 退休紀錄, decisions.
import { h, clear } from '../shared/dom.js';
import { createBars } from '../components/bars.js';
import { renderLog } from '../components/log.js';
import { decisionDialog } from '../components/decision.js';
import { revealBlock } from '../components/dice.js';
import { settleCard } from '../components/settleCard.js';
import { drawYearChart } from '../charts/yearChart.js';
import { wan } from '../shared/format.js';

// 一個手機畫面放得下（Alex 2026-12-30）：資產圖矮一半，紀錄只列最近 3 年
const CHART_HEIGHT = 120;
const LOG_YEARS = 3;

const TRIGGER_NOTES = { mandatory: '指標跌破門檻觸發', threshold: '指標到了門檻', world: '今年市場真的這樣走', chain: '故事的下一段' };

/** 家庭狀況一行：另一半在不在、有沒有兒女、毛小孩（Alex 2026-12-30）。 */
export function familyText(state) {
  const f = state.family || {};
  const fl = state.flags || {};
  const parts = [];
  if (f.partner) parts.push(f.partnerAlive ? '另一半在身邊' : '另一半已過世');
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
  const debtEl = h('span', { testid: 'year-debt' });
  const debtWrap = h('span', { class: 'mix-debt' }, '・欠款 ', debtEl);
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
  // 年底結算畫面（Alex 2026-12-30）：1×、2× 每年停下來，按「進入 N+1 歲」才往下
  const settleSlot = h('div', { class: 'overlay-slot settle-slot' });
  let card = null; // { key, el }
  const beatEl = h('span', { class: 'beat-chip', testid: 'year-beat', hidden: true });
  const settleBar = h('div', { class: 'settle-bar', testid: 'settle-bar', role: 'status', 'aria-live': 'polite', hidden: true });
  const floatEl = h('span', { class: 'asset-float', testid: 'asset-float', hidden: true });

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
          h('p', { class: 'head-assets' }, h('span', { class: 'quiet small' }, '總資產'), assetsEl, floatEl),
        ),
        settleBar,
        h('p', { class: 'meta-line' }, calEl, ' 年・', codeEl, beatEl),
        h('p', { class: 'meta-line family' }, familyEl),
        h('div', { class: 'mix-line' }, mixBar, h('span', { class: 'mix-text' }, '股票 ', stockEl, '・債券 ', bondEl, cashWrap, debtWrap)),
      ),
      h('div', { class: 'controls', role: 'toolbar', 'aria-label': '播放速度' }, pauseBtn, speedBtns, nextBtn),
      stopNote,
      bars.el,
      chart,
      h('div', { class: 'log-head' }, h('h2', {}, '退休紀錄'), h('span', { class: 'quiet small' }, '最近 3 年，最新的在前')),
      log,
    ),
    overlay,
    settleSlot,
  );
  root.append(page);
  // 結算拍時點畫面任何地方（控制鈕除外）就跳過
  page.addEventListener('click', (ev) => {
    if (page.dataset.beat !== 'settle' || !handlers.onSkip) return;
    if (ev.target.closest?.('.controls') || ev.target.closest?.('.overlay-slot')) return;
    handlers.onSkip();
  });

  let lastChartKey = '';
  let dlg = null; // { key, resKey, el }
  let roll = null; // 結算拍的數字滾動 { key, from, to, t0, ms, raf }

  function setNumbers(assets, indices, shares) {
    assetsEl.textContent = wan(assets);
    const a = Math.max(0, assets || 0);
    stockEl.textContent = wan(a * shares.st);
    bondEl.textContent = wan(a * shares.bd);
    cashEl.textContent = wan(a * shares.cs);
    bars.update(indices);
  }

  /** 這一刻要顯示哪一年的數字：事件拍是年初、結算拍從年初滾到年底、平常就是現在。 */
  function displayOf(state, view) {
    const beat = view.beat || 'normal';
    const hist = state.history || [];
    if (beat === 'event' && view.shown && view.shown.pending) {
      const p = view.shown.pending;
      const entry = hist.find((x) => x.yearIndex === p.yearIndex);
      const st = entry && entry.start;
      const past = (x) => (x.yearIndex ?? -1) < p.yearIndex;
      return {
        beat,
        age: p.age,
        calendarYear: p.calendarYear,
        assets: st ? st.assets : state.assets,
        indices: st ? { wealth: st.wealth, health: st.health, happiness: st.happiness } : state.indices,
        view: { ...state, history: hist.filter(past), log: (state.log || []).filter(past) },
      };
    }
    if (beat === 'settle' && view.settle && view.settle.info) {
      const entry = hist.find((x) => x.yearIndex === view.settle.info.yearIndex) || hist.at(-1);
      const st = entry.start || { assets: entry.assets, wealth: entry.wealth, health: entry.health, happiness: entry.happiness };
      return {
        beat,
        age: entry.age,
        calendarYear: entry.calendarYear,
        from: { assets: st.assets, wealth: st.wealth, health: st.health, happiness: st.happiness },
        to: { assets: entry.assets, wealth: entry.wealth, health: entry.health, happiness: entry.happiness },
        assets: entry.assets,
        indices: { wealth: entry.wealth, health: entry.health, happiness: entry.happiness },
        view: state,
      };
    }
    return { beat: 'normal', age: state.age, calendarYear: state.calendarYear, assets: state.assets, indices: state.indices, view: state };
  }

  function stopRoll() {
    if (roll && roll.raf) cancelAnimationFrame(roll.raf);
    roll = null;
  }

  function tick(shares) {
    if (!roll) return;
    const now = performance.now();
    const t = roll.ms > 0 ? Math.max(0, Math.min(1, (now - roll.t0) / roll.ms)) : 1;
    const e = 1 - Math.pow(1 - t, 3);
    const mix = (k) => roll.from[k] + (roll.to[k] - roll.from[k]) * e;
    setNumbers(mix('assets'), { wealth: mix('wealth'), health: mix('health'), happiness: mix('happiness') }, shares);
    if (t < 1) roll.raf = requestAnimationFrame(() => tick(shares));
    else roll.raf = null;
  }

  function renderSettleBar(view, active) {
    const s = view.settle && view.settle.info ? view.settle : view.lastSettle;
    const info = s && s.info;
    settleBar.hidden = !active;
    settleBar.dataset.active = String(!!active);
    if (!info) {
      clear(settleBar);
      delete settleBar.dataset.yearIndex;
      return;
    }
    if (settleBar.dataset.yearIndex === String(info.yearIndex) && settleBar.dataset.filled === '1') return;
    clear(settleBar);
    settleBar.dataset.yearIndex = String(info.yearIndex);
    settleBar.dataset.dir = info.dir;
    settleBar.dataset.filled = '1';
    settleBar.className = `settle-bar dir-${info.dir}${info.dramatic ? ' dramatic' : ''}`;
    settleBar.append(
      h('p', { class: 'settle-head' }, h('span', { class: 'settle-tag' }, info.label), h('span', { class: 'settle-age' }, `${info.age} 歲結算`), h('span', { class: 'settle-stock', testid: 'settle-stock' }, info.stockText)),
      h(
        'p',
        { class: 'settle-assets' },
        h('s', { class: 'settle-from' }, wan(info.start)),
        ' → ',
        h('strong', { class: 'settle-to' }, wan(info.end)),
        h('span', { class: `settle-total ${info.total < 0 ? 'down' : info.total > 0 ? 'up' : ''}`, testid: 'settle-total' }, `（${info.totalText}）`),
      ),
      h(
        'p',
        { class: 'settle-split', testid: 'settle-split' },
        h('span', { class: `${info.life < 0 ? 'down' : info.life > 0 ? 'up' : ''}`, testid: 'settle-life' }, `${info.lifeName} ${info.lifeText}`),
        '｜',
        h('span', { class: `${info.market < 0 ? 'down' : info.market > 0 ? 'up' : ''}`, testid: 'settle-market' }, `市場 ${info.marketText}`),
      ),
      info.reveal ? revealBlock(info.reveal, { key: `reveal|${info.yearIndex}|${(view.settle && view.settle.startedAt) || ''}`, animate: !!view.animate && active }) : null,
    );
  }

  function renderSettleCard(view, waiting) {
    if (!waiting) {
      if (card) clear(settleSlot);
      card = null;
      return;
    }
    const key = `${view.settle.card.yearIndex}|${view.settle.startedAt}`;
    if (card && card.key === key) return;
    clear(settleSlot);
    const info = view.over || view.settle.over ? { ...view.settle.card, nextAge: null } : view.settle.card;
    const el = settleCard(info, { onNext: () => handlers.onSettleNext && handlers.onSettleNext(), animate: !!view.animate, key, revealMs: view.diceMs });
    settleSlot.append(el);
    card = { key, el };
    el.querySelector('[data-testid="btn-settle-next"]')?.focus?.();
  }

  function update(state, view) {
    const d = displayOf(state, view);
    ageEl.textContent = String(d.age);
    calEl.textContent = String(d.calendarYear);
    codeEl.textContent = state.codename || '';
    familyEl.textContent = familyText(state);
    // 遊戲階段：事件拍「89 歲進行中」、結算拍「89 歲結算中」（Alex 2026-12-30：不要用暫停圖示）
    beatEl.textContent = d.beat === 'event' ? `● ${d.age} 歲進行中` : d.beat === 'settle' ? `${d.age} 歲結算中` : '';
    beatEl.hidden = d.beat === 'normal';
    page.dataset.beat = d.beat;

    // 引擎只記總資產和比例（每年照比例算報酬），股票金額 = 總資產 × 股票比例
    const st = state.stockShare ?? 0;
    const bd = state.bondShare ?? 0;
    const cs = state.cashShare ?? Math.max(0, 1 - st - bd);
    const shares = { st, bd, cs };
    cashWrap.hidden = !(cs > 0.001);
    const debt = state.familyDebt || 0;
    debtWrap.hidden = !(debt > 0.5);
    debtEl.textContent = wan(debt);
    mixStock.style.width = `${st * 100}%`;
    mixBond.style.width = `${bd * 100}%`;
    mixCash.style.width = `${cs * 100}%`;
    mixBar.setAttribute('aria-label', `股票 ${Math.round(st * 100)}%、債券 ${Math.round(bd * 100)}%${cs > 0.001 ? `、現金 ${Math.round(cs * 100)}%` : ''}`);
    lastState = state;
    lastView = view;

    // 數字：結算拍從年初滾到年底（先停 floatMs 讓事件花費飄一下），其他時候直接寫
    const settling = d.beat === 'settle';
    const rollKey = settling ? `${view.settle.info.yearIndex}|${view.settle.startedAt}` : '';
    if (settling && view.animate) {
      if (!roll || roll.key !== rollKey) {
        stopRoll();
        roll = { key: rollKey, from: d.from, to: d.to, t0: performance.now() + (view.settle.floatMs || 0), ms: Math.max(1, Math.round((view.settle.ms || 0) * 0.8)), raf: null };
        floatEl.hidden = !(view.settle.floatMs > 0);
        if (view.settle.floatMs > 0) {
          floatEl.textContent = view.settle.floatText || '';
          floatEl.className = `asset-float ${view.settle.money < 0 ? 'down' : 'up'}`;
          setTimeout(() => (floatEl.hidden = true), view.settle.floatMs + 400);
        }
      }
      tick(shares);
    } else {
      stopRoll();
      floatEl.hidden = true;
      setNumbers(d.assets, d.indices, shares);
    }
    const waiting = !!(settling && view.settle && view.settle.wait && view.settle.card);
    renderSettleBar(view, settling && !waiting);
    renderSettleCard(view, waiting);

    const playing = view.playing && state.phase !== 'over';
    pauseBtn.textContent = playing ? '暫停' : '繼續';
    pauseBtn.setAttribute('aria-pressed', String(!playing));
    for (const b of speedBtns) b.setAttribute('aria-pressed', String(playing && Number(b.dataset.speed) === view.speed));
    const blocked = !view.canNext || (state.phase === 'decision' && !view.shown?.result);
    nextBtn.disabled = blocked;
    stopNote.textContent = view.stopNote || '';

    // 圖：事件拍只畫到去年，結算拍才長出今年那一格
    const hlen = (d.view.history || []).length;
    const chartKey = `${hlen}|${d.beat === 'event' ? 'e' : 'n'}`;
    if (chartKey !== lastChartKey || view.forceChart) {
      drawYearChart(chart, d.view, band, { height: CHART_HEIGHT });
      lastChartKey = chartKey;
    }

    const shown = view.shown; // { pending, result }
    // 小、中、大事件都用對話框（Alex 2026-12-30）：小事件是比較輕的樣式
    renderLog(log, d.view, null, {
      limit: LOG_YEARS,
      expanded: logExpanded,
      onToggle: () => {
        logExpanded = !logExpanded;
        if (lastState) update(lastState, { ...lastView, forceChart: false });
      },
    });

    if (shown) {
      const key = `${shown.pending.yearIndex}|${shown.pending.eventId}`;
      const resKey = shown.result ? 'r' : 'q';
      const opts = {
        onChoose: handlers.onChoose,
        onContinue: handlers.onContinue,
        result: shown.result,
        disabled: view.botControlled,
        triggerNote: TRIGGER_NOTES[shown.pending.trigger] || '',
        animate: !!view.animate,
        revealMs: view.diceMs,
      };
      if (dlg && dlg.key === key) {
        if (dlg.resKey !== resKey) {
          dlg.el.morph(opts);
          dlg.resKey = resKey;
          dlg.el.querySelector(shown.result ? '[data-testid="btn-continue"]' : '[role="dialog"]')?.focus?.();
        }
      } else {
        clear(overlay);
        const el = decisionDialog(shown.pending, opts);
        overlay.append(el);
        dlg = { key, resKey, el };
        el.querySelector(shown.result ? '[data-testid="btn-continue"]' : '[role="dialog"]')?.focus?.();
      }
      document.body.classList.add('dialog-open');
    } else {
      if (dlg) clear(overlay);
      dlg = null;
      document.body.classList.remove('dialog-open');
    }
    if (card) document.body.classList.add('dialog-open');
  }

  function destroy() {
    stopRoll();
    document.body.classList.remove('dialog-open');
  }
  return { el: page, update, destroy };
}
