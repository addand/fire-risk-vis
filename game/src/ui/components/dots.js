// Reigns-style hints: filled = sure, hollow = dice, size = impact, ↻ = affects future years.
// Never reveals + or −.
import { h } from '../shared/dom.js';
import { INDEX_KEYS, INDEX_NAMES } from '../shared/format.js';

const SIZE_WORDS = { 1: '小', 2: '中', 3: '大' };

export function hintDots(hints = []) {
  // 三個指標都不動的選項：寫「維持現狀」，不要看起來像漏畫（Alex 2026-12-30）
  if (!hints.length) return h('span', { class: 'hints hints-none', testid: 'hint-none' }, '維持現狀，三個指標都不變');
  const cols = INDEX_KEYS.map((key) => {
    const mine = hints.filter((x) => x.index === key);
    const desc = mine.length
      ? mine.map((x) => `${x.kind === 'dice' ? '擲骰才動' : '確定會動'}、影響${SIZE_WORDS[x.size] || '小'}${x.future ? '、會影響之後幾年' : ''}`).join('；')
      : '不受影響';
    return h(
      'span',
      { class: 'hint-col', 'aria-label': `${INDEX_NAMES[key]}：${desc}`, role: 'img' },
      h('span', { class: 'hint-name', 'aria-hidden': 'true' }, INDEX_NAMES[key]),
      h(
        'span',
        { class: 'hint-dots', 'aria-hidden': 'true' },
        mine.map((x) =>
          h('span', {
            class: `dot dot-${x.kind === 'dice' ? 'dice' : 'sure'} dot-s${x.size || 1}`,
            'data-hint-kind': x.kind,
            'data-hint-size': x.size,
          }),
        ),
        mine.some((x) => x.future) ? h('span', { class: 'dot-future' }, '↻') : null,
      ),
    );
  });
  return h('span', { class: 'hints' }, cols);
}

export function hintLegend() {
  return h(
    'p',
    { class: 'hint-legend' },
    h('span', { class: 'dot dot-sure dot-s1', 'aria-hidden': 'true' }),
    ' 確定會動　',
    h('span', { class: 'dot dot-dice dot-s1', 'aria-hidden': 'true' }),
    ' 擲骰才動　',
    h('span', { class: 'dot-future', 'aria-hidden': 'true' }, '↻'),
    ' 影響之後幾年',
    h('br'),
    h('span', { class: 'quiet' }, '點越大影響越大，不說加或減，選完才揭曉'),
  );
}
