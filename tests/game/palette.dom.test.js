// @vitest-environment happy-dom
// 結局頁的分類色（Alex 2026-12-30）：100 格、散點圖、如果當初、結局卡用同一份；你那一格有焦點色框。
import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';
import { createApp } from '../../game/src/ui/app/app.js';
import { CATEGORY_COLORS, OTHER_COLOR } from '../../game/src/ui/shared/palette.js';

const ctx = await getCtx();
const E = ctx.engine;

const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const norm = (v) => {
  const s = String(v || '').trim().toLowerCase();
  return s.startsWith('#') ? rgb(s) : s.replace(/\s+/g, ' ').replace(/,(\S)/g, ', $1');
};
const ALLOWED = new Set([...CATEGORY_COLORS, OTHER_COLOR].map(rgb));

function endingFor(seed) {
  document.body.innerHTML = '<main id="app"></main>';
  const app = createApp({ root: document.getElementById('app'), engine: E, library: ctx.library, market: ctx.market, raw: ctx.raw, params: { seed, seedGiven: true, entry: 'random', entryExplicit: false, speed: 'max', autoplay: 'neutral', test: true }, currentYear: 2026, assumptions: E.ASSUMPTIONS, baseUrl: '/' });
  app.boot();
  return app.api.getState();
}

describe('結局頁的分類色', () => {
  for (const seed of [42, 7, 2026]) {
    it(`seed ${seed}：最多 4 色＋灰，你的結局是第 1 色，其餘的結局歸「其他」`, () => {
      const s = endingFor(seed);
      expect(document.body.dataset.phase).toBe('ending');
      const squares = [...document.querySelectorAll('.sq')];
      expect(squares.length).toBe(100);
      const colors = new Set(squares.map((q) => norm(q.style.background)));
      expect(colors.size).toBeLessThanOrEqual(5);
      for (const c of colors) expect(ALLOWED.has(c), c).toBe(true);
      const mine = document.querySelectorAll('.sq.mine');
      expect(mine.length).toBe(1);
      expect(mine[0].dataset.type).toBe(s.ending.type);
      expect(norm(mine[0].style.background)).toBe(rgb(CATEGORY_COLORS[0]));
      // 同一種結局一定同一色
      const byType = new Map();
      for (const q of squares) {
        const c = norm(q.style.background);
        if (byType.has(q.dataset.type)) expect(byType.get(q.dataset.type)).toBe(c);
        byType.set(q.dataset.type, c);
      }
      // 圖例：上色的結局各一行，灰色的合成一行「其他」
      const legend = [...document.querySelectorAll('[data-testid="grid-legend"] li')];
      const grayTypes = [...byType].filter(([, c]) => c === rgb(OTHER_COLOR)).map(([t]) => t);
      expect(legend.some((li) => li.dataset.type === 'other')).toBe(grayTypes.length > 0);
      expect(legend.find((li) => li.dataset.type === s.ending.type).textContent).toContain('（你）');
      // 結局卡、散點圖用同一份顏色
      const card = document.querySelector('[data-testid="ending-card"]');
      expect(norm(card.style.getPropertyValue('--ending-color'))).toBe(rgb(CATEGORY_COLORS[0]));
      for (const p of document.querySelectorAll('[data-testid="ending-scatter"] circle.pt')) expect(ALLOWED.has(norm(p.getAttribute('fill')))).toBe(true);
    });
  }
});
