// @vitest-environment happy-dom
// 結局名稱直接說三個指標（Alex 2026-12-30「改成直覺的結局」），結局卡寫出判斷；100 格開頭一句結論。
import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';
import { createApp } from '../../game/src/ui/app/app.js';
import { gridConclusion } from '../../game/src/ui/charts/grid.js';
import { ENDING_FALLBACK_NAMES } from '../../game/src/ui/shared/format.js';

const ctx = await getCtx();
const E = ctx.engine;
const story = ctx.raw.story.endings;

// 每種結局：財富、健康、幸福哪個高（✓）哪個低（✗），名字裡要講到的字
const RULES = {
  full: { wealth: true, health: true, happiness: true },
  poor_happy: { wealth: false, health: true, happiness: true },
  rich_quiet: { wealth: true, health: true, happiness: false },
  memories: { wealth: true, health: false, happiness: true },
  laughing: { wealth: false, health: false, happiness: true },
  long_road: { wealth: false, health: true, happiness: false },
  kept_money: { wealth: true, health: false, happiness: false },
  impermanence: { wealth: false, health: false, happiness: false },
};

describe('結局名稱', () => {
  it('引擎、story.json、畫面備用名稱是同一份', () => {
    for (const t of [...Object.keys(RULES), 'dependent']) {
      expect(story[t].name, t).toBe(E.ENDING_NAMES[t]);
      expect(ENDING_FALLBACK_NAMES[t], t).toBe(E.ENDING_NAMES[t]);
    }
  });

  it('除了三樣都好的「圓滿的一生」，名字都講到錢、身體、心情（健康、開心）', () => {
    for (const [t, r] of Object.entries(RULES)) {
      if (t === 'full') continue;
      const n = E.ENDING_NAMES[t];
      expect(n, t).toMatch(/錢/);
      expect(n, t).toMatch(/身體|健康/);
      expect(n, t).toMatch(/心情|開心|笑/);
      expect(E.endingType({ wealth: r.wealth ? 70 : 30, health: r.health ? 70 : 30, happiness: r.happiness ? 70 : 30 })).toBe(t);
    }
    expect(E.ENDING_NAMES.dependent).toMatch(/錢.*用完/);
  });
});

describe('結局卡寫出判斷', () => {
  for (const seed of [42, 7, 2026, 11]) {
    it(`seed ${seed}：三個 ✓／✗ 和結局類型一致`, () => {
      document.body.innerHTML = '<main id="app"></main>';
      const app = createApp({ root: document.getElementById('app'), engine: E, library: ctx.library, market: ctx.market, raw: ctx.raw, params: { seed, seedGiven: true, entry: 'random', entryExplicit: false, speed: 'max', autoplay: 'neutral', test: true }, currentYear: 2026, assumptions: E.ASSUMPTIONS, baseUrl: '/' });
      app.boot();
      const s = app.api.getState();
      const v = document.querySelector('[data-testid="ending-verdict"]');
      expect(v).toBeTruthy();
      if (s.ending.type === 'dependent') return expect(v.textContent).toContain('錢和退路都用完');
      const items = [...v.querySelectorAll('.verdict-item')];
      expect(items.map((i) => i.dataset.index)).toEqual(['wealth', 'health', 'happiness']);
      for (const i of items) {
        const ok = i.dataset.ok === 'true';
        expect(ok).toBe(RULES[s.ending.type][i.dataset.index]);
        expect(i.textContent).toContain(ok ? '✓' : '✗');
        const n = Number(i.textContent.match(/\d+/)[0]);
        expect(ok ? n >= 50 : n < 50).toBe(true);
      }
      // 100 格的結論句在格子上面
      const head = document.querySelector('[data-testid="grid-headline"]');
      expect(head.textContent).toMatch(/^同樣的起點/);
      expect(document.querySelector('.grid-caption').textContent).toContain('同一個顏色＝同一種結局');
    });
  }
});

describe('100 格的結論句', () => {
  const names = E.ENDING_NAMES;
  const base = Object.fromEntries(Object.keys(names).map((t) => [t, 0]));
  it('你的結局最多：說最多的你跟這局一樣', () => {
    const t = gridConclusion({ counts: { ...base, full: 57, memories: 30, laughing: 13 }, myType: 'full', names });
    expect(t).toBe(`同樣的起點，最多的你跟這局一樣，走到「${names.full}」：100 個裡有 57 個。`);
  });
  it('不是最多：先講最多的，再講你這局，不說誰比較好', () => {
    const t = gridConclusion({ counts: { ...base, full: 57, memories: 30, laughing: 13 }, myType: 'memories', names });
    expect(t).toBe(`同樣的起點，最多的你走到「${names.full}」（57 個）；你這局是「${names.memories}」，有 30 個。`);
    expect(t).not.toMatch(/更好|比較好|更圓滿/);
  });
  it('只有你一個', () => {
    const t = gridConclusion({ counts: { ...base, full: 99, impermanence: 1 }, myType: 'impermanence', names });
    expect(t).toContain('100 個裡只有你一個');
  });
  it('全部一樣', () => {
    expect(gridConclusion({ counts: { ...base, full: 100 }, myType: 'full', names })).toContain('100 個你全都走到');
  });
});
