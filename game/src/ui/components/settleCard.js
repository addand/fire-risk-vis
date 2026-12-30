// 年底結算畫面（Alex 2026-12-30）：每年停下來，告訴玩家今年的報酬、股債比例、存款怎麼變的、花了多少，
// 有「明年見真章」的決定就一起揭曉。按「進入 N+1 歲 →」才往下一年；動畫跑的時候點一下直接跳到結果。
// 1×、2× 停下來等按；4× 以上不出這張（app 決定）。數字都來自引擎的 history，這裡只排版。
import { h } from '../shared/dom.js';
import { wan } from '../shared/format.js';
import { revealBlock } from './dice.js';

export const CARD_MS = 1500; // 各列依序滑進來、數字從 0 滾到結果，總共大約 1.5 秒
const ROW_GAP = 0.12; // 每列晚一點出來（佔總時間的比例）

function money(v) {
  const a = Math.abs(v || 0);
  if (a < 1e-6) return '0 萬';
  const s = a < 0.05 ? '不到 0.1 萬' : a >= 10 ? wan(a) : `${Math.round(a * 10) / 10} 萬`;
  return `${v < 0 ? '−' : '+'}${s}`;
}

/** 一個會從 0 滾到 target 的數字。fmt 把數字變成字。 */
function counter(target, fmt, attrs = {}) {
  const el = h('span', { ...attrs, 'data-target': String(target) }, fmt(target));
  el._target = target;
  el._fmt = fmt;
  return el;
}

/**
 * @param {object} info 結算畫面的資料（app/settle.js 的 settleCardInfo）
 * @param {{ onNext: () => void, animate?: boolean, key?: string, revealMs?: number }} opts
 */
export function settleCard(info, { onNext, animate = false, key = '', revealMs = 500 } = {}) {
  const counters = [];
  const rows = [];
  const c = (target, fmt, attrs) => {
    const el = counter(target, fmt, attrs);
    counters.push(el);
    return el;
  };
  const row = (cls, ...kids) => {
    const el = h('div', { class: `sc-row ${cls}` }, ...kids);
    rows.push(el);
    return el;
  };

  const head = row(
    'sc-head',
    h('p', { class: 'sc-title', testid: 'settle-card-title' }, `${info.age} 歲結算`),
    h('p', { class: `sc-tag dir-${info.dir}`, testid: 'settle-card-tag' }, info.tag),
  );

  const investRows = info.invest.map((x) =>
    h(
      'li',
      { class: `sc-asset dir-${x.dir}`, testid: `settle-card-${x.key}` },
      h('span', { class: 'sc-asset-name' }, `${x.name} ${x.shareText}`),
      c(x.ret * 100, (v) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.abs(v) >= 10 ? Math.round(Math.abs(v)) : Math.round(Math.abs(v) * 10) / 10}%`, { class: 'sc-asset-ret' }),
    ),
  );
  const mixBar = h(
    'div',
    { class: 'sc-mix', role: 'img', 'aria-label': info.invest.map((x) => `${x.name} ${x.shareText}`).join('、') },
    ...info.invest.map((x) => h('span', { class: `sc-mix-${x.key}`, style: `width: ${x.share * 100}%` })),
  );
  const invest = row(
    'sc-invest',
    h('p', { class: 'sc-label' }, '你的投資（扣掉通膨 ', info.inflationText, '）'),
    h('ul', { class: 'sc-assets' }, ...investRows),
    mixBar,
    h('p', { class: `sc-portfolio dir-${info.portfolio > 0.0005 ? 'up' : info.portfolio < -0.0005 ? 'down' : 'flat'}`, testid: 'settle-card-portfolio' }, '組合報酬 ', c(info.portfolio * 100, (v) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : ''}${Math.round(Math.abs(v) * 10) / 10}%`)),
  );

  const ledger = row(
    'sc-ledger',
    h('p', { class: 'sc-label' }, '存款怎麼變的'),
    h(
      'ul',
      { class: 'sc-lines', testid: 'settle-card-ledger' },
      h('li', { class: 'sc-line start' }, h('span', null, '年初'), h('span', { testid: 'settle-card-start' }, wan(info.start))),
      ...info.rows.map((r) => h('li', { class: `sc-line dir-${r.dir}`, testid: `settle-card-row-${r.key}`, 'data-value': String(r.value) }, h('span', null, r.name), c(r.value, money))),
      h('li', { class: 'sc-line end' }, h('span', null, '年底'), h('strong', { testid: 'settle-card-end' }, wan(info.end))),
    ),
    h(
      'p',
      { class: `sc-change dir-${info.change > 0.05 ? 'up' : info.change < -0.05 ? 'down' : 'flat'}`, testid: 'settle-card-change' },
      '今年 ',
      c(info.change, money, { class: 'sc-change-num' }),
      info.debt > 0.5 ? h('span', { class: 'sc-debt' }, `（還欠家人 ${wan(info.debt)}）`) : null,
    ),
  );

  const spent = row(
    'sc-spent',
    h('p', { class: 'sc-label' }, '今年花了'),
    h(
      'p',
      { class: 'sc-spent-line', testid: 'settle-card-spent' },
      h('strong', null, wan(info.spent)),
      `：生活 ${wan(info.living)}${info.lifestyle ? `（${info.lifestyle}）` : ''}${info.eventSpent > 0.05 ? `、事件 ${wan(info.eventSpent)}` : ''}`,
    ),
  );

  const reveal = info.reveal ? row('sc-reveal', revealBlock(info.reveal, { key: key ? `card|${key}` : '', animate, revealMs })) : null;

  const btn = h('button', { type: 'button', class: 'btn primary sc-next', testid: 'btn-settle-next', on: { click: (ev) => { ev.stopPropagation(); finishNow(); onNext && onNext(); } } }, info.nextAge === null ? '看結局 →' : `進入 ${info.nextAge} 歲 →`);
  const card = h(
    'section',
    {
      class: `settle-card dir-${info.dir}${animate ? ' playing' : ''}`,
      testid: 'settle-card',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': `${info.age} 歲結算`,
      tabindex: '-1',
      'data-year-index': String(info.yearIndex),
      on: { click: () => finishNow() },
    },
    head,
    invest,
    ledger,
    spent,
    reveal,
    h('div', { class: 'sc-actions' }, btn),
  );

  // 動畫：各列依序滑進來，數字從 0 滾到結果
  let raf = null;
  let t0 = 0;
  function paint(t) {
    rows.forEach((el, i) => {
      const local = Math.max(0, Math.min(1, (t - i * ROW_GAP) / (1 - ROW_GAP * (rows.length - 1) || 1)));
      el.style.opacity = String(Math.min(1, local * 3));
      el.style.transform = `translateY(${(1 - Math.min(1, local * 3)) * 12}px)`;
    });
    const e = 1 - Math.pow(1 - t, 3);
    for (const el of counters) el.textContent = el._fmt(el._target * e);
  }
  function finishNow() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    paint(1);
    for (const el of rows) {
      el.style.opacity = '';
      el.style.transform = '';
    }
    card.classList.remove('playing');
    card.dataset.done = '1';
  }
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (animate && !reduce && typeof requestAnimationFrame === 'function') {
    paint(0);
    const step = (now) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / CARD_MS);
      paint(t);
      if (t < 1) raf = requestAnimationFrame(step);
      else finishNow();
    };
    raf = requestAnimationFrame(step);
  } else {
    finishNow();
  }
  card.finishNow = finishNow;
  return h('div', { class: 'dialog-backdrop settle-backdrop' }, card);
}
