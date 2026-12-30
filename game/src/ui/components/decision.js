// Decision UI: light dialog for small events, dialog for medium, full-page red dialog for big.
import { h, clear } from '../shared/dom.js';
import { hintDots, hintLegend } from './dots.js';
import { RARITY_LABELS, SEVERITY_LABELS } from '../shared/format.js';
import { diceBlock, effectBadges } from './dice.js';

function textOf(t) {
  if (t && typeof t === 'object') return Object.values(t)[0] ?? '';
  return t ?? '';
}

/** 付不起的選項寫出要多少錢：每年都要付的寫每年多少（Alex 2026-12-30：0 萬還能請看護）。 */
export function walletShortText(opt) {
  if (opt.perYear > 0) return `錢不夠（每年要 ${Math.round(opt.perYear)} 萬）`;
  if (!(opt.cost >= 0.5)) return '存款見底';
  return `錢不夠（要 ${Math.round(opt.cost)} 萬）`;
}

export function optionButton(opt, onChoose, disabled) {
  return h(
    'button',
    {
      type: 'button',
      class: 'option',
      testid: 'decision-option',
      'data-option-id': opt.id,
      'data-wallet': opt.locked ? 'locked' : opt.disabled ? 'short' : 'ok',
      disabled: disabled || opt.disabled || undefined,
      on: { click: () => onChoose(opt.id) },
    },
    h(
      'span',
      { class: 'option-label' },
      opt.label,
      // 救命索走不了的路寫原因（健康不夠、沒有兒女、用完了）；付不起的選項灰掉，寫要多少錢和一句吐槽（路線 A）
      opt.locked ? h('span', { class: 'wallet-tag locked', testid: 'option-locked' }, opt.locked) : opt.disabled ? h('span', { class: 'wallet-tag', testid: 'wallet-short' }, walletShortText(opt)) : null,
      !opt.locked && opt.disabled && opt.lockText ? h('span', { class: 'wallet-quip', testid: 'wallet-quip' }, opt.lockText) : null,
    ),
    hintDots(opt.hints),
  );
}

/** The log entry that records the decision just made (newest 'decision' entry for that event). */
export function findDecisionEntry(state, eventId) {
  const log = state.log || [];
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.kind === 'decision' && (!eventId || e.eventId === eventId)) return e;
  }
  return null;
}

const n1 = (v) => {
  const r = Math.round(Math.abs(v) * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

/** 之後幾年才看得到的效果，寫成一句話：「每年少花 4 萬，連 3 年」。 */
export function laterText(x) {
  const span = x.years ? (x.years === 1 ? '今年' : `連 ${x.years} 年`) : '之後每年';
  const each = x.years === 1 ? '' : x.years ? '每年' : '';
  switch (x.kind) {
    case 'spend':
      if (Math.abs(x.perYear) < 0.05) return '';
      return x.years === 1 ? `今年${x.perYear < 0 ? '少花' : '多花'} ${n1(x.perYear)} 萬` : `${x.years ? '' : '之後'}每年${x.perYear < 0 ? '少花' : '多花'} ${n1(x.perYear)} 萬${x.years ? `，連 ${x.years} 年` : ''}`;
    case 'income':
      if (Math.abs(x.perYear) < 0.05) return '';
      return x.years === 1 ? `今年${x.perYear > 0 ? '多收' : '少收'} ${n1(x.perYear)} 萬` : `${x.years ? '' : '之後'}每年${x.perYear > 0 ? '多收' : '少收'} ${n1(x.perYear)} 萬${x.years ? `，連 ${x.years} 年` : ''}`;
    case 'health':
      return `${each || '每年'}健康 ${x.perYear > 0 ? '+' : '−'}${n1(x.perYear)}，${span}`;
    case 'happiness':
      return `${each || '每年'}幸福 ${x.perYear > 0 ? '+' : '−'}${n1(x.perYear)}，${span}`;
    case 'healthDecay':
      return `健康${x.perYear < 0 ? '退化得比較慢' : '退化得比較快'}，${span}`;
    case 'later':
      return x.years ? `${x.years} 年後會有後續` : '之後會有後續';
    case 'portfolio':
      return Number.isFinite(x.stockShare) ? `股票改成 ${Math.round(x.stockShare * 10)} 成，明年見真章` : '投資組合改了，明年見真章';
    default:
      return '';
  }
}

/** 確定發生：膠囊標籤 + 一句話。沒有擲骰的決定也用這個。 */
function sureBlock(entry) {
  const split = entry.sureText !== undefined;
  const deltas = split ? entry.sureDeltas : entry.deltas;
  const money = split ? entry.sureMoney ?? (entry.dice ? 0 : entry.money) : entry.money;
  const badges = effectBadges(deltas, money);
  // 之後幾年才動的錢和指標，也寫出來，不要只寫「指標沒有變化」（Alex 2026-12-30：開銷砍一成看起來沒效果）
  const later = (entry.sureLater || []).map(laterText).filter(Boolean);
  const laterNodes = later.map((t) => h('span', { class: 'fx-later', testid: 'fx-later' }, t));
  const text = split ? entry.sureText : entry.resultText;
  const row = badges.length || laterNodes.length ? [...badges, ...laterNodes] : [h('span', { class: 'fx-none' }, '指標沒有變化')];
  return h(
    'section',
    { class: 'sure-block', testid: 'sure-effect' },
    h('div', { class: 'sure-head' }, h('span', { class: 'sure-label' }, entry.dice ? '確定發生' : '結果'), h('span', { class: 'fx-row' }, ...row)),
    text ? h('p', { class: 'result-text' }, text) : null,
  );
}

export const CONTINUE_LABEL = '看今年結算 →';

export function resultView(entry, { onContinue, compact = false, animate = false, revealMs } = {}) {
  const key = entry ? `${entry.yearIndex}|${entry.eventId}` : '';
  return h(
    'div',
    { class: `decision-result${compact ? ' compact' : ''}`, testid: 'decision-result', role: 'status' },
    entry?.choice ? h('p', { class: 'result-choice' }, `你選了：${entry.choice.label}`) : null,
    entry ? sureBlock(entry) : null,
    entry?.dice ? diceBlock(entry.dice, { key, animate, revealMs }) : null,
    onContinue ? h('button', { type: 'button', class: 'btn primary game-btn', testid: 'btn-continue', on: { click: onContinue } }, CONTINUE_LABEL) : null,
    onContinue ? h('p', { class: 'tap-hint quiet small' }, '點畫面任何地方也可以') : null,
  );
}

/** Small/medium/big dialog. Returns the backdrop element; caller appends it and calls focus. */
export function decisionDialog(pending, opts) {
  const { triggerNote = '' } = opts;
  const big = pending.severity === 'big';
  const small = pending.severity === 'small';
  const titleId = `dlg-title-${pending.eventId}`;
  const rarity = RARITY_LABELS[pending.rarity];
  const dialog = h(
    'section',
    {
      class: `dialog ${big ? 'dialog-big' : small ? 'dialog-small' : 'dialog-medium'}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      testid: 'decision-dialog',
      'data-severity': pending.severity,
      'data-event-id': pending.eventId,
    },
    h(
      'header',
      { class: 'dialog-head' },
      Number.isFinite(pending.age) ? h('span', { class: 'chip chip-age' }, `${pending.age} 歲`) : null,
      h('span', { class: `dialog-kind chip chip-${pending.severity}` }, big ? '重大決策' : SEVERITY_LABELS[pending.severity] || '需要你決定'),
      rarity ? h('span', { class: `rarity-tag rarity-${pending.rarity}` }, rarity) : null,
      triggerNote ? h('span', { class: 'dialog-trigger' }, triggerNote) : null,
    ),
    h('h2', { id: titleId, class: 'dialog-title' }, pending.title),
  );
  // 同一個框原地變形：選完只換下半部，外框和標題不動（Alex 2026-12-30）
  const body = h('div', { class: 'dialog-body' });
  dialog.append(body);
  let cur = opts;
  let resultAt = 0;
  function fill(o, morph) {
    clear(body);
    body.classList.toggle('morph-in', !!morph);
    if (o.result) {
      resultAt = Date.now();
      body.append(resultView(o.result, { onContinue: o.onContinue, animate: o.animate, revealMs: o.revealMs }));
    } else {
      body.append(h('p', { class: 'dialog-text' }, textOf(pending.text)), h('div', { class: 'options' }, pending.options.map((x) => optionButton(x, o.onChoose, o.disabled))), hintLegend());
    }
  }
  fill(opts, false);
  const backdrop = h('div', { class: `dialog-backdrop${big ? ' full' : ''}` }, dialog);
  backdrop.morph = (o) => {
    cur = o;
    fill(o, true);
  };
  // 結果出來以後，點框外、點結果卡任何地方都能收起（按鈕自己處理）。開獎動畫跑完前不收，選的那一下也不算。
  backdrop.addEventListener('click', (ev) => {
    if (!cur.result || !cur.onContinue) return;
    if (ev.target.closest?.('button')) return;
    const guard = Math.max(250, (cur.animate ? cur.revealMs || 0 : 0) + 100);
    if (Date.now() - resultAt < guard) return;
    cur.onContinue();
  });
  // Minimal focus trap: Tab cycles inside the dialog.
  backdrop.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab') return;
    const items = [...dialog.querySelectorAll('button:not([disabled])')];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (ev.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault();
      first.focus();
    }
  });
  return backdrop;
}
