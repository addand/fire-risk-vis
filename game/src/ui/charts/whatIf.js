// Ending: 如果當初 — the one decision whose alternatives swing the ending most (engine's whatIf()).
import { h } from '../shared/dom.js';
import { INDEX_KEYS, INDEX_NAMES, int } from '../shared/format.js';
import { OTHER_COLOR } from '../shared/palette.js';

function miniBars(avg = {}) {
  return h(
    'span',
    { class: 'wi-bars' },
    INDEX_KEYS.map((k) =>
      h('span', { class: 'wi-bar', title: `${INDEX_NAMES[k]} ${int(avg[k])}` },
        h('span', { class: 'wi-name' }, INDEX_NAMES[k]),
        h('span', { class: 'bar-track' }, h('span', { class: `bar-fill bar-${k}`, style: { width: `${Math.max(0, Math.min(100, int(avg[k])))}%` } })),
        h('span', { class: 'wi-val' }, String(int(avg[k]))),
      ),
    ),
  );
}

function row({ label, endingName, type, averages, mine }, colorOf) {
  return h(
    'li',
    { class: `wi-row${mine ? ' mine' : ''}` },
    h('p', { class: 'wi-label' }, mine ? h('strong', {}, '你選的：') : '如果改選：', label),
    h('p', { class: 'wi-ending' }, h('span', { class: 'swatch', style: { background: colorOf(type) } }), endingName || ''),
    miniBars(averages),
  );
}

export function whatIfView(result, state, names, colorOf = () => OTHER_COLOR) {
  if (!result || !result.decision) {
    return h('p', { class: 'quiet' }, '這一生沒有遇到中大型的決定，所以沒有「如果當初」可以比較。');
  }
  const d = result.decision;
  const logEntry = (state.log || []).find((e) => e.kind === 'decision' && e.yearIndex === d.yearIndex && (!d.eventId || e.eventId === d.eventId));
  const age = d.age ?? logEntry?.age;
  const myLabel = d.label ?? d.optionLabel ?? logEntry?.choice?.label ?? d.optionId;
  const title = d.title ?? logEntry?.text ?? '';
  const ending = state.ending || {};
  return h(
    'div',
    { class: 'whatif' },
    h('p', { class: 'wi-headline' }, `影響你最多的，是 ${age ?? '?'} 歲那次決定。`),
    title ? h('p', { class: 'quiet' }, title) : null,
    h(
      'ul',
      { class: 'wi-list' },
      row({ label: myLabel, endingName: ending.name || names[ending.type], type: ending.type, averages: ending.averages, mine: true }, colorOf),
      (result.alternatives || []).map((a) =>
        row({ label: a.label ?? a.optionId, endingName: a.ending?.name ?? names[a.ending?.type ?? a.ending] ?? '', type: a.ending?.type ?? a.ending, averages: a.averages ?? a.ending?.averages }, colorOf),
      ),
    ),
    h('p', { class: 'quiet small' }, '同一組市場、壽命和配角，只換掉這一個決定重跑；之後遇到同一件事照你原本的選擇，其他用中性選法。'),
  );
}
