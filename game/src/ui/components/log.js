// 退休紀錄 timeline: newest year on top and largest, older years smaller.
import { h, clear } from '../dom.js';
import { deltaLine, diceTag, RARITY_LABELS, LIFESTYLE_LABELS } from '../format.js';

function sumDeltas(entries) {
  const out = { wealth: 0, health: 0, happiness: 0 };
  for (const e of entries) for (const k of Object.keys(out)) out[k] += (e.deltas && e.deltas[k]) || 0;
  return out;
}

function entryNode(e) {
  const sev = e.severity || (e.kind === 'gray' ? 'gray' : e.kind);
  const cls = ['log-entry', `kind-${e.kind}`, `sev-${sev}`];
  if (e.severity === 'big') cls.push('big');
  if (e.marker === 'crash') cls.push('crash');
  if (e.rarity === 'rare' || e.rarity === 'legend') cls.push(`rarity-${e.rarity}`);
  const rarity = RARITY_LABELS[e.rarity];
  return h(
    'li',
    { class: cls.join(' '), testid: 'log-entry', 'data-kind': e.kind, 'data-severity': sev, 'data-event-id': e.eventId },
    rarity ? h('span', { class: `rarity-tag rarity-${e.rarity}` }, rarity) : null,
    e.title && e.kind !== 'gray' ? h('strong', { class: 'log-title' }, e.title) : null,
    h('span', { class: 'log-text' }, e.text),
    e.choice ? h('span', { class: 'log-choice' }, `你選了：${e.choice.label}`) : null,
    e.resultText ? h('span', { class: 'log-result' }, e.resultText) : null,
    e.dice ? h('span', { class: `dice-tag ${e.dice.success ? 'hit' : 'miss'}` }, `🎲 ${diceTag(e.dice)}`) : null,
  );
}

/**
 * Render the timeline. `inline` (optional node) is placed in the newest year group (small-event choice).
 */
export function renderLog(container, state, inline = null) {
  clear(container);
  const groups = new Map();
  for (const e of state.log || []) {
    const key = e.yearIndex ?? -1;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const histByYear = new Map((state.history || []).map((x) => [x.yearIndex, x]));
  const current = (state.history || []).at(-1);
  if (inline && current && !groups.has(current.yearIndex)) groups.set(current.yearIndex, []);
  const keys = [...groups.keys()].sort((a, b) => b - a);
  const list = h('ol', { class: 'log-list', reversed: true });
  keys.forEach((k, i) => {
    const entries = groups.get(k);
    const hist = histByYear.get(k);
    const falling = entries.some((e) => e.marker === 'crash') || (hist && typeof hist.realReturn === 'number' && hist.realReturn <= -0.1);
    const moved = deltaLine(sumDeltas(entries));
    const age = entries[0]?.age ?? hist?.age;
    const cls = ['log-year', i === 0 ? 'latest' : 'older', i > 6 ? 'faded' : '', falling ? 'falling' : ''].filter(Boolean).join(' ');
    list.append(
      h(
        'li',
        { class: cls, 'data-year-index': k },
        h('span', { class: 'log-age' }, age !== undefined ? `${age} 歲` : ''),
        h(
          'div',
          { class: 'log-body' },
          h('ul', { class: 'log-entries' }, entries.map(entryNode)),
          moved ? h('span', { class: 'log-moved' }, moved) : null,
          hist && Number.isFinite(hist.spending)
            ? h('span', { class: 'log-spend', testid: 'log-spend', 'data-lifestyle': hist.lifestyle || '' }, `這一年花了 ${Math.round(hist.spending)} 萬${hist.lifestyle ? `・${LIFESTYLE_LABELS[hist.lifestyle]}的日子` : ''}`)
            : null,
          i === 0 && inline ? inline : null,
        ),
      ),
    );
  });
  if (!keys.length && inline) list.append(h('li', { class: 'log-year latest' }, h('div', { class: 'log-body' }, inline)));
  container.append(list);
}
