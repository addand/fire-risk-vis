// Decision UI: light dialog for small events, dialog for medium, full-page red dialog for big.
import { h } from '../dom.js';
import { hintDots, hintLegend } from './dots.js';
import { RARITY_LABELS, SEVERITY_LABELS } from '../format.js';
import { diceBlock, effectBadges } from './dice.js';

function textOf(t) {
  if (t && typeof t === 'object') return Object.values(t)[0] ?? '';
  return t ?? '';
}

function optionButton(opt, onChoose, disabled) {
  return h(
    'button',
    {
      type: 'button',
      class: 'option',
      testid: 'decision-option',
      'data-option-id': opt.id,
      'data-wallet': opt.disabled ? 'short' : opt.borrow ? 'borrow' : 'ok',
      disabled: disabled || opt.disabled || undefined,
      on: { click: () => onChoose(opt.id) },
    },
    h('span', { class: 'option-label' }, opt.label, opt.disabled ? h('span', { class: 'wallet-tag', testid: 'wallet-short' }, `錢不夠（要 ${Math.round(opt.cost)} 萬）`) : null),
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

/** 確定發生：膠囊標籤 + 一句話。沒有擲骰的決定也用這個。 */
function sureBlock(entry) {
  const split = entry.sureText !== undefined;
  const deltas = split ? entry.sureDeltas : entry.deltas;
  const money = split ? entry.sureMoney ?? (entry.dice ? 0 : entry.money) : entry.money;
  const badges = effectBadges(deltas, money);
  const text = split ? entry.sureText : entry.resultText;
  return h(
    'section',
    { class: 'sure-block', testid: 'sure-effect' },
    h('div', { class: 'sure-head' }, h('span', { class: 'sure-label' }, entry.dice ? '確定發生' : '結果'), h('span', { class: 'fx-row' }, ...(badges.length ? badges : [h('span', { class: 'fx-none' }, '指標沒有變化')]))),
    text ? h('p', { class: 'result-text' }, text) : null,
  );
}

export function resultView(entry, { onContinue, compact = false, animate = false } = {}) {
  const key = entry ? `${entry.yearIndex}|${entry.eventId}` : '';
  return h(
    'div',
    { class: `decision-result${compact ? ' compact' : ''}`, testid: 'decision-result', role: 'status' },
    entry?.choice ? h('p', { class: 'result-choice' }, `你選了：${entry.choice.label}`) : null,
    entry ? sureBlock(entry) : null,
    entry?.dice ? diceBlock(entry.dice, { key, animate }) : null,
    onContinue ? h('button', { type: 'button', class: 'btn primary game-btn', testid: 'btn-continue', on: { click: onContinue } }, '繼續') : null,
  );
}

/** Small/medium/big dialog. Returns the backdrop element; caller appends it and calls focus. */
export function decisionDialog(pending, { onChoose, onContinue, result = null, disabled = false, triggerNote = '', animate = false }) {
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
    result ? null : h('p', { class: 'dialog-text' }, textOf(pending.text)),
    result
      ? resultView(result, { onContinue, animate })
      : [h('div', { class: 'options' }, pending.options.map((o) => optionButton(o, onChoose, disabled))), hintLegend()],
  );
  const backdrop = h('div', { class: `dialog-backdrop${big ? ' full' : ''}` }, dialog);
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
