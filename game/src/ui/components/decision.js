// Decision UI: light dialog for small events, dialog for medium, full-page red dialog for big.
import { h } from '../dom.js';
import { hintDots, hintLegend } from './dots.js';
import { deltaLine, diceTag, diceClass, diceEffectLine, RARITY_LABELS, SEVERITY_LABELS } from '../format.js';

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
      disabled: disabled || undefined,
      on: { click: () => onChoose(opt.id) },
    },
    h('span', { class: 'option-label' }, opt.label),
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

/** 確定效果和擲骰效果分兩段：每一行講清楚數字是從哪來的。 */
export function outcomeNodes(entry, tag = 'p') {
  if (!entry) return [];
  if (!entry.dice || entry.sureText === undefined) {
    return [entry.resultText ? h(tag, { class: 'result-text' }, entry.resultText) : null];
  }
  const sure = deltaLine(entry.sureDeltas);
  const d = entry.dice;
  const diceWords = [d.text, ...(d.notes || [])].filter(Boolean).join(' ');
  return [
    entry.sureText ? h(tag, { class: 'result-text' }, entry.sureText) : null,
    h(tag, { class: 'effect-line', testid: 'sure-effect' }, h('b', {}, '確定：'), sure || '指標沒有變化'),
    h(tag, { class: diceClass(d), testid: 'dice-tag' }, `🎲 ${diceTag(d)}`),
    diceWords ? h(tag, { class: 'result-text dice-text' }, diceWords) : null,
    h(tag, { class: 'effect-line', testid: 'dice-effect' }, h('b', {}, '擲骰結果：'), diceEffectLine(d)),
  ];
}

export function resultView(entry, { onContinue, compact = false } = {}) {
  const moved = entry ? deltaLine(entry.deltas) : '';
  const split = !!(entry?.dice && entry.sureText !== undefined);
  return h(
    'div',
    { class: `decision-result${compact ? ' compact' : ''}`, testid: 'decision-result', role: 'status' },
    entry?.choice ? h('p', { class: 'result-choice' }, `你選了：${entry.choice.label}`) : null,
    ...outcomeNodes(entry),
    split ? null : h('p', { class: 'result-moved' }, moved ? `實際變化：${moved}` : '三個指標這次沒有明顯變化'),
    onContinue ? h('button', { type: 'button', class: 'btn primary', testid: 'btn-continue', on: { click: onContinue } }, '繼續') : null,
  );
}

/** Small/medium/big dialog. Returns the backdrop element; caller appends it and calls focus. */
export function decisionDialog(pending, { onChoose, onContinue, result = null, disabled = false, triggerNote = '' }) {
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
      h('span', { class: 'dialog-kind' }, big ? '重大決策' : SEVERITY_LABELS[pending.severity] || '需要你決定'),
      rarity ? h('span', { class: `rarity-tag rarity-${pending.rarity}` }, rarity) : null,
      triggerNote ? h('span', { class: 'dialog-trigger' }, triggerNote) : null,
    ),
    h('h2', { id: titleId, class: 'dialog-title' }, pending.title),
    h('p', { class: 'dialog-text' }, textOf(pending.text)),
    result
      ? resultView(result, { onContinue })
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
