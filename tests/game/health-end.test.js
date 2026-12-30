import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：健康歸零那年人生就結束；生命表抽到的壽命照舊（不會因此延後）。
const ctx = await getCtx();
const E = ctx.engine;

describe('健康歸零就結束', () => {
  const games = [];
  for (let seed = 1; seed <= 300; seed++) {
    const inputs = E.randomInputs(seed, 2026);
    games.push(E.runToEnd(E.createGame({ inputs, seed, library: ctx.library, market: ctx.market }), 'random'));
  }

  it('人生結束時健康還沒歸零；健康歸零的那一年就是最後一年', () => {
    for (const s of games) {
      const last = s.history.at(-1);
      expect(last.age).toBe(s.fate.deathAge);
      for (const h of s.history.slice(0, -1)) expect(h.health, `seed ${s.seed} age ${h.age}`).toBeGreaterThan(0.5);
    }
  });

  it('健康耗盡的局：結局寫出原因，比生命表的年齡早', () => {
    const health = games.filter((s) => s.fate.cause === 'health');
    expect(health.length).toBeGreaterThan(0);
    for (const s of health) {
      expect(s.ending.deathCause).toBe('health');
      expect(s.fate.deathAge).toBeLessThan(s.fate.tableDeathAge);
      // 直白寫過世，配一個常見死因（Alex 2026-12-30）
      expect(s.ending.disease, 'disease').toBeTruthy();
      expect(s.ending.story[0]).toContain(`因為${s.ending.disease}過世`);
      const line = s.log.find((e) => e.marker === 'healthOut' && e.age === s.fate.deathAge);
      expect(line).toBeTruthy();
      expect(line.text).toMatch(/過世/);
    }
    for (const s of games.filter((x) => x.fate.cause !== 'health')) expect(['table', 'bankrupt']).toContain(s.ending.deathCause);
  });

  it('重播一樣：同一份紀錄重跑，健康耗盡的年齡一樣', () => {
    const s = games.find((x) => x.fate.cause === 'health');
    const g = E.createGame({ inputs: s.inputs, seed: s.seed, library: ctx.library, market: ctx.market });
    const again = E.runToEnd(g, 'random');
    expect(again.fate.deathAge).toBe(s.fate.deathAge);
    expect(again.fate.cause).toBe('health');
  });
});
