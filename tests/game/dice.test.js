import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';
import { diceTag, diceEffectLine } from '../../game/src/ui/shared/format.js';
import { diceChipText, diceHeadline, diceLabel, effectWords } from '../../game/src/ui/components/dice.js';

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

describe('擲骰結果畫面的文字（Alex 確認的設計）', () => {
  it('d100：擲出的點和有沒有發生一致', () => {
    for (const e of entries) {
      const pct = Math.round(e.dice.p * 100);
      expect(e.dice.roll).toBeGreaterThanOrEqual(1);
      expect(e.dice.roll).toBeLessThanOrEqual(100);
      expect(e.dice.roll <= pct, `${e.eventId} roll ${e.dice.roll} p ${pct}`).toBe(e.dice.success);
    }
  });
  it('大字結果、灰字規則、紀錄膠囊', () => {
    const miss = { p: 0.4, stake: '熱水器又壞', success: false, lucky: true };
    expect(diceHeadline(miss)).toBe('逃過一劫！');
    expect(diceLabel(miss)).toBe('🎲 這一骰：「熱水器又壞」的機率 40%');
    expect(diceChipText(miss)).toBe('🎲 逃過熱水器又壞（40%）');
    const hit = { p: 0.4, stake: '熱水器又壞', success: true, lucky: false };
    expect(diceHeadline(hit)).toBe('運氣不好…');
    expect(diceChipText(hit)).toBe('🎲 熱水器又壞（40%）');
    const good = { p: 0.7, stake: '牠完全恢復', success: true, lucky: true };
    expect(diceHeadline(good)).toBe('好運！');
    expect(diceLabel(good)).toBe('🎲 這一骰：「牠完全恢復」的機率 70%');
    // 運氣好的一邊還是小扣了一點：不寫逃過一劫（Alex 2026-12-30：逃過一劫配 😊−1）
    expect(diceHeadline({ p: 0.3, stake: '省到心情很差', success: false, lucky: true, deltas: { happiness: -1 } })).toBe('還好，只是小小不開心');
    expect(diceHeadline({ p: 0.3, success: false, lucky: true, deltas: {}, money: -3 })).toBe('還好，只花了一點小錢');
    expect(diceChipText({ ...good, success: false, lucky: false })).toBe('🎲 沒中「牠完全恢復」（70%）');
    expect(effectWords({ wealth: -1, health: 0, happiness: -2 }, -2)).toBe('花 2 萬、幸福 −2');
  });
});

describe('錢用完以後，股市事件不再找上你', () => {
  it('market_crash / market_boom / tsmc_party 只在還有錢的年份出現', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = E.runToEnd(start({ assets: 200, annualSpend: 60 }, seed), 'random');
      const out = s.moneyOutAge;
      if (out === null) continue;
      const assetsAt = (age) => s.history.find((h) => h.age === age)?.assets;
      const histAt = (age) => s.history.find((h) => h.age === age);
      // 股市事件只在當年還有錢時出現（錢歸零後又有錢，例如勞保有剩、孩子還錢，可以再出現）
      for (const d of s.decisions) if (['market_crash', 'market_boom', 'tsmc_party'].includes(d.eventId)) expect(assetsAt(d.age), `seed ${seed} age ${d.age}`).toBeGreaterThan(0);
      for (const e of s.log) {
        if (e.kind !== 'world' || !/股市/.test(e.text)) continue;
        // 那一年付完支出就沒有錢可以投資（市場損益是 0）：新聞說手上已經沒有股票
        const h = histAt(e.age);
        if (h && h.marketGain === 0) expect(e.text, `seed ${seed} age ${e.age}`).toMatch(/手上已經沒有股票/);
        else expect(e.text, `seed ${seed} age ${e.age}`).not.toMatch(/手上已經沒有股票/);
      }
    }
  });
});
