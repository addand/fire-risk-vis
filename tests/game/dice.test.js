import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';
import { diceTag, diceEffectLine } from '../../game/src/ui/format.js';

const ctx = await getCtx();
const E = ctx.engine;
const start = (inputs, seed) => E.createGame({ inputs: { ...DEFAULT_INPUTS, ...inputs }, seed, library: ctx.library, market: ctx.market });

/** 跑很多局，收集所有擲骰的決定紀錄。 */
function diceEntries(n = 120) {
  const out = [];
  for (let seed = 1; seed <= n; seed++) {
    const s = E.runToEnd(start({}, seed), 'random');
    for (const e of s.log) if (e.kind === 'decision' && e.dice) out.push(e);
  }
  return out;
}
const entries = diceEntries();
const near = (a, b) => Math.abs(a - b) < 1e-6;

describe('擲骰：寫出擲的是什麼，確定效果和擲骰效果分開記（Alex 2026-12-30 回報）', () => {
  it('每個擲骰選項都寫了 stake', () => {
    for (const e of ctx.raw.events.events) for (const o of e.options) if (o.dice) expect(o.dice.stake, `${e.id}.${o.id}`).toMatch(/\S/);
  });

  it('確定 + 擲骰 = 總變化，紀錄帶 stake、好壞運', () => {
    expect(entries.length).toBeGreaterThan(20);
    for (const e of entries) {
      expect(e.dice.stake).toBeTruthy();
      expect([true, false, null]).toContain(e.dice.lucky);
      expect(typeof e.sureText).toBe('string');
      for (const k of ['wealth', 'health', 'happiness']) expect(near(e.sureDeltas[k] + e.dice.deltas[k], e.deltas[k]), `${e.eventId} ${k}`).toBe(true);
    }
  });

  it('家電壞掉叫師傅修：40%「熱水器又壞」，沒發生是逃過一劫', () => {
    const card = ctx.library.byId.appliances_break;
    const opt = card.options.find((o) => o.id === 'repair');
    expect(E.diceLuck(opt.dice, false)).toBe(true);
    expect(E.diceLuck(opt.dice, true)).toBe(false);
    expect(diceTag({ p: 0.4, stake: opt.dice.stake, success: false, lucky: true })).toBe('擲骰 40%「熱水器又壞」：沒發生，逃過一劫');
    expect(diceTag({ p: 0.4, stake: opt.dice.stake, success: true, lucky: false })).toBe('擲骰 40%「熱水器又壞」：發生了，運氣不好');
    expect(diceEffectLine({ deltas: { wealth: 0, health: 0, happiness: 0 } })).toBe('這次沒有影響');
  });

  it('好事的擲骰：沒發生是「可惜」', () => {
    expect(diceTag({ p: 0.7, stake: '牠完全恢復', success: false, lucky: false })).toBe('擲骰 70%「牠完全恢復」：沒發生，可惜');
  });
});

describe('錢用完以後，股市事件不再找上你', () => {
  it('market_crash / market_boom / tsmc_party 只在還有錢時出現', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = E.runToEnd(start({ assets: 200, annualSpend: 60 }, seed), 'random');
      const out = s.moneyOutAge;
      if (out === null) continue;
      for (const d of s.decisions) if (['market_crash', 'market_boom', 'tsmc_party'].includes(d.eventId)) expect(d.age, `seed ${seed}`).toBeLessThanOrEqual(out);
      const assetsAt = (age) => s.history.find((h) => h.age === age)?.assets;
      for (const e of s.log) {
        if (e.kind !== 'world' || !/股市/.test(e.text)) continue;
        if (assetsAt(e.age - 1) <= 0 && assetsAt(e.age) <= 0) expect(e.text, `seed ${seed} age ${e.age}`).toMatch(/手上已經沒有股票/);
      }
    }
  });
});
