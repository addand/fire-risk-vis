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

describe('擲骰分好結果、壞結果兩條路（Alex 2026-12-30）', () => {
  it('每個擲骰都有好結果和壞結果，各有標題、故事和效果', () => {
    let n = 0;
    for (const e of ctx.raw.events.events) for (const o of e.options) if (o.dice) {
      n++;
      for (const side of ['good', 'bad']) {
        expect(o.dice[side].title, `${e.id}.${o.id}.${side}`).toMatch(/\S/);
        expect(o.dice[side].text, `${e.id}.${o.id}.${side}`).toMatch(/\S/);
        expect(Array.isArray(o.dice[side].effects), `${e.id}.${o.id}.${side}`).toBe(true);
      }
      expect(o.dice.stake).toBeUndefined();
    }
    expect(n).toBe(60);
  });

  it('確定 + 擲骰 = 總變化，紀錄帶好壞結果和標題', () => {
    expect(entries.length).toBeGreaterThan(20);
    for (const e of entries) {
      expect(typeof e.dice.good).toBe('boolean');
      expect(e.dice.title).toMatch(/\S/);
      expect(e.dice.text).toMatch(/\S/);
      expect(typeof e.sureText).toBe('string');
      for (const k of ['wealth', 'health', 'happiness']) expect(near(e.sureDeltas[k] + e.dice.deltas[k], e.deltas[k]), `${e.eventId} ${k}`).toBe(true);
    }
  });

  it('好結果的擲骰效果不會扣幸福或健康，壞結果不會加', () => {
    for (const e of entries) {
      if (e.dice.good) {
        expect(e.dice.deltas.happiness, `${e.eventId}`).toBeGreaterThanOrEqual(-1e-9);
        expect(e.dice.deltas.health, `${e.eventId}`).toBeGreaterThanOrEqual(-1e-9);
        expect(e.dice.money, `${e.eventId}`).toBeGreaterThanOrEqual(-0.05);
      } else {
        expect(e.dice.deltas.happiness, `${e.eventId}`).toBeLessThanOrEqual(1e-9);
        expect(e.dice.deltas.health, `${e.eventId}`).toBeLessThanOrEqual(1e-9);
      }
    }
  });

  it('股市大跌省娛樂費：好結果去爬山變健康，壞結果足不出戶（Alex 舉的例子）', () => {
    const o = ctx.library.byId.market_crash.options.find((x) => x.id === 'cut');
    expect(o.dice.p).toBe(0.7);
    expect(o.dice.good.title).toBe('神清氣爽');
    expect(o.dice.good.effects.find((x) => x.target === 'health').amount).toBeGreaterThan(0);
    expect(o.dice.bad.text).toMatch(/足不出戶/);
    expect(o.dice.bad.effects.find((x) => x.target === 'happiness').amount).toBeLessThan(0);
  });

  it('擲骰說明和紀錄膠囊寫好結果／壞結果', () => {
    expect(diceTag({ p: 0.7, good: true, title: '神清氣爽' })).toBe('擲骰：好結果（70%）・神清氣爽');
    expect(diceTag({ p: 0.7, good: false, title: '心情很差' })).toBe('擲骰：壞結果（30%）・心情很差');
    expect(diceEffectLine({ deltas: { wealth: 0, health: 0, happiness: 0 } })).toBe('這次沒有影響');
  });
});

describe('擲骰結果畫面的文字', () => {
  it('d100：1..p 是好結果，其餘是壞結果', () => {
    for (const e of entries) {
      const pct = Math.round(e.dice.p * 100);
      expect(e.dice.roll).toBeGreaterThanOrEqual(1);
      expect(e.dice.roll).toBeLessThanOrEqual(100);
      expect(e.dice.roll <= pct, `${e.eventId} roll ${e.dice.roll} p ${pct}`).toBe(e.dice.good);
    }
  });
  it('大字是結果標題，標題列寫「這一骰：會往哪邊走」', () => {
    const good = { p: 0.7, good: true, title: '神清氣爽' };
    const bad = { p: 0.7, good: false, title: '心情很差' };
    expect(diceHeadline(good)).toBe('神清氣爽');
    expect(diceHeadline(bad)).toBe('心情很差');
    expect(diceLabel(good)).toBe('🎲 這一骰：會往哪邊走（好結果 70%）');
    expect(diceChipText(good)).toBe('🎲 好結果・神清氣爽（70%）');
    expect(diceChipText(bad)).toBe('🎲 壞結果・心情很差（30%）');
    expect(effectWords({ wealth: -1, health: 0, happiness: -2 }, -2)).toBe('花 2 萬、幸福 −2');
  });
});

describe('家庭變體（Alex 2026-12-30：沒有另一半就不會跟另一半吵架）', () => {
  const side = { text: '通用', textByFamily: { kids: '只有孩子', partner: '只有伴侶' } };
  const st = (partner, kids, partnerAlive = true) => ({ family: { partner, kids, partnerAlive } });
  it('優先序：有伴侶且有兒女 > 僅兒女 > 僅伴侶 > 通用', () => {
    expect(E.diceTextFor({ ...side, textByFamily: { ...side.textByFamily, partner_kids: '全家' } }, st(true, true))).toBe('全家');
    expect(E.diceTextFor(side, st(true, true))).toBe('只有孩子');
    expect(E.diceTextFor({ text: '通用', textByFamily: { partner: '只有伴侶' } }, st(true, true))).toBe('只有伴侶');
    expect(E.diceTextFor(side, st(false, true))).toBe('只有孩子');
    expect(E.diceTextFor(side, st(true, false))).toBe('只有伴侶');
    expect(E.diceTextFor(side, st(false, false))).toBe('通用');
    // 另一半過世之後就不算有伴侶
    expect(E.diceTextFor(side, st(true, false, false))).toBe('通用');
  });
  it('實際玩的時候：沒有另一半的人，擲骰文字不提另一半；沒有兒女的人不提孩子', () => {
    let checked = 0;
    for (let seed = 1; seed <= 150; seed++) {
      for (const inputs of [{ partner: false, kids: false }, { partner: true, kids: false }, { partner: false, kids: true }]) {
        const s = E.runToEnd(start(inputs, seed), 'random');
        for (const e of s.log) {
          if (e.kind !== 'decision' || !e.dice) continue;
          checked++;
          if (!inputs.partner) expect(e.dice.text, `${e.eventId} seed ${seed}`).not.toMatch(/另一半|伴侶|老伴/);
          if (!inputs.kids) expect(e.dice.text, `${e.eventId} seed ${seed}`).not.toMatch(/孩子|兒女|孫/);
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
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
