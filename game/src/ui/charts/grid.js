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
  const headline = gridConclusion({ counts, myType, names, total: types.length });
  return h(
    'div',
    { class: 'grid-wrap' },
    h('p', { class: 'grid-headline', testid: 'grid-headline' }, headline),
    h('p', { class: 'grid-caption' }, '每一格是一個平行的你：起點跟你一樣，股市、壽命和身邊的人不一樣。同一個顏色＝同一種結局，紅框那格是你。'),
    h('div', { class: 'sq-grid', role: 'img', 'aria-label': headline }, squares),
    h(
      'ul',
      { class: 'legend', testid: 'grid-legend', 'aria-label': '顏色代表的結局' },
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

/**
 * 100 格的一句結論（Alex 2026-12-30）：照人數講，不替結局排好壞。
 * 你的結局是最多的 →「最多的你跟這局一樣」；不是 →「最多的你走到 Y（M 個）；你這局是 X（N 個）」。
 */
export function gridConclusion({ counts, myType, names, total = 100 }) {
  const name = (t) => `「${names[t] || t}」`;
  const mine = counts[myType] || 0;
  const [topType, top] = Object.entries(counts).filter(([t]) => t !== myType).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  if (mine >= total) return `同樣的起點，${total} 個你全都走到${name(myType)}。`;
  if (!topType || mine >= top) return `同樣的起點，最多的你跟這局一樣，走到${name(myType)}：${total} 個裡有 ${mine} 個。`;
  const yours = mine <= 1 ? `你這局的${name(myType)}，${total} 個裡只有你一個。` : `你這局是${name(myType)}，有 ${mine} 個。`;
  return `同樣的起點，最多的你走到${name(topType)}（${top} 個）；${yours}`;
}
