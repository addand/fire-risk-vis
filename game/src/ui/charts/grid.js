// Ending: 100 squares, one per parallel you, colored by ending type; your own square flashes.
import { h } from '../shared/dom.js';
import { ENDING_COLORS, ENDING_TYPES } from '../shared/format.js';

export function endingGrid({ lives = [], pathNo, myType, names }) {
  const types = lives.map((l, i) => (i + 1 === pathNo ? myType : l.ending?.type));
  const counts = Object.fromEntries(ENDING_TYPES.map((t) => [t, 0]));
  for (const t of types) if (t in counts) counts[t]++;
  const squares = types.map((t, i) =>
    h('span', {
      class: `sq${i + 1 === pathNo ? ' mine' : ''}`,
      'data-type': t,
      'data-path-no': i + 1,
      style: { background: ENDING_COLORS[t] || '#ccc' },
      title: `No.${String(i + 1).padStart(4, '0')}：${names[t] || ''}${i + 1 === pathNo ? '（你）' : ''}`,
    }),
  );
  const mine = counts[myType] || 0;
  return h(
    'div',
    { class: 'grid-wrap' },
    h('div', { class: 'sq-grid', role: 'img', 'aria-label': `100 個平行的你，有 ${mine} 個和你一樣是「${names[myType] || ''}」` }, squares),
    h('p', { class: 'grid-caption' }, `100 個平行的你之中，有 ${mine} 個和你走到一樣的結局。閃爍的那格是你。`),
    h(
      'ul',
      { class: 'legend' },
      ENDING_TYPES.filter((t) => counts[t] > 0).map((t) =>
        h('li', {}, h('span', { class: 'swatch', style: { background: ENDING_COLORS[t] } }), `${names[t] || t} ${counts[t]}`),
      ),
    ),
    h('p', { class: 'quiet small' }, '其他 99 個平行的你，用固定的中性選法（每次都選確定影響最小的選項）自動過完一生；市場、壽命和配角跟你不同。'),
  );
}
