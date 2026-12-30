// Ending: 100 squares, one per parallel you. Only your ending and the 3 most common others get a color,
// the rest are gray「其他」(Alex 2026-12-30). Your own square flashes with the focus-color outline.
import { h } from '../shared/dom.js';
import { endingPalette } from '../shared/palette.js';

/** 每個平行的你的結局（你那一格換成你自己的結局）。 */
export function gridTypes(lives = [], pathNo, myType) {
  return lives.map((l, i) => (i + 1 === pathNo ? myType : l.ending?.type));
}

export function endingGrid({ lives = [], pathNo, myType, names, palette }) {
  const types = gridTypes(lives, pathNo, myType);
  const pal = palette || endingPalette(types, myType);
  const counts = pal.counts;
  const squares = types.map((t, i) =>
    h('span', {
      class: `sq${i + 1 === pathNo ? ' mine' : ''}`,
      'data-type': t,
      'data-colored': pal.colored.includes(t) ? 'true' : 'false',
      'data-path-no': i + 1,
      style: { background: pal.colorOf(t) },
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
      { class: 'legend', testid: 'grid-legend' },
      pal.colored.filter((t) => counts[t] > 0).map((t) =>
        h('li', { 'data-type': t }, h('span', { class: 'swatch', style: { background: pal.colorOf(t) } }), `${names[t] || t}${t === myType ? '（你）' : ''} ${counts[t]}`),
      ),
      pal.otherCount > 0
        ? h('li', { 'data-type': 'other', title: pal.rest.map((t) => `${names[t] || t} ${counts[t]}`).join('、') }, h('span', { class: 'swatch other' }), `其他 ${pal.otherCount}（${pal.rest.map((t) => names[t] || t).join('、')}）`)
        : null,
    ),
    h('p', { class: 'quiet small' }, '其他 99 個平行的你，用固定的中性選法（每次都選確定影響最小的選項）自動過完一生；市場、壽命和配角跟你不同。'),
  );
}
