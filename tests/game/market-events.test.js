import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';

// Alex 2026-12-30：資產沒少多少卻跳「股市大跌」是 bug。市場事件、新聞和數字都要跟引擎當年用的報酬一致。
const ctx = await getCtx();
const E = ctx.engine;
const cards = Object.fromEntries(ctx.raw.events.events.map((e) => [e.id, e]));
const worldCards = ctx.raw.events.events.filter((e) => e.conditions && e.conditions.world);
const fmt = (n) => Math.round(Math.abs(n)).toLocaleString('en-US');

const games = [];
for (const bot of ['random', 'neutral', 'frugal', 'enjoy']) {
  for (let seed = 1; seed <= 250; seed++) {
    const inputs = E.randomInputs(seed, 2026);
    games.push(E.runToEnd(E.createGame({ inputs, seed, library: ctx.library, market: ctx.market }), bot));
  }
}

describe('市場事件和當年的報酬、資產變化一致', () => {
  it('每個市場事件觸發的那一年，股票報酬和你的組合報酬都符合事件的門檻', () => {
    let n = 0;
    for (const s of games) {
      for (const d of s.decisions) {
        const card = cards[d.eventId];
        const w = card.conditions && card.conditions.world;
        if (!w) continue;
        const h = s.history.find((x) => x.yearIndex === d.yearIndex);
        const tag = `seed ${s.seed} ${d.eventId} age ${d.age}`;
        expect(h.age, tag).toBe(d.age);
        if (w.stockBelow !== undefined) expect(h.stockReturn, tag).toBeLessThanOrEqual(w.stockBelow);
        if (w.stockAbove !== undefined) expect(h.stockReturn, tag).toBeGreaterThanOrEqual(w.stockAbove);
        if (w.inflationAbove !== undefined) expect(h.inflation, tag).toBeGreaterThanOrEqual(w.inflationAbove);
        if (w.portfolioBelow !== undefined) {
          expect(h.realReturn, tag).toBeLessThanOrEqual(w.portfolioBelow);
          expect(h.marketGain, tag).toBeLessThan(0);
        }
        if (w.portfolioAbove !== undefined) {
          expect(h.realReturn, tag).toBeGreaterThanOrEqual(w.portfolioAbove);
          expect(h.marketGain, tag).toBeGreaterThan(0);
        }
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(worldCards.length).toBeGreaterThanOrEqual(4);
  });

  it('股市大跌、狂潮事件文字裡的漲跌幅和金額，等於引擎當年用的數字', () => {
    let n = 0;
    for (const s of games) {
      for (const e of s.log) {
        if (e.kind !== 'decision' || !['market_crash', 'market_boom', 'tsmc_party'].includes(e.eventId)) continue;
        const h = s.history.find((x) => x.yearIndex === e.yearIndex);
        const tag = `seed ${s.seed} ${e.eventId} age ${e.age}`;
        expect(e.text, tag).toContain(`${Math.round(Math.abs(h.stockReturn) * 100)}%`);
        expect(e.text, tag).toContain(`${fmt(h.marketGain)} 萬`);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  });

  it('每年的股市新聞：漲跌幅等於當年的股票報酬，你的資產增減方向和市場損益一致', () => {
    let n = 0;
    for (const s of games) {
      for (const e of s.log) {
        if (e.kind !== 'world' || !/^股市/.test(e.text)) continue;
        const h = s.history.find((x) => x.yearIndex === e.yearIndex);
        const tag = `seed ${s.seed} age ${e.age}: ${e.text}`;
        expect(e.text, tag).toContain(`${Math.round(Math.abs(h.stockReturn) * 100)}%`);
        if (/少了大約/.test(e.text)) expect(h.marketGain, tag).toBeLessThan(0);
        if (/多了大約/.test(e.text)) expect(h.marketGain, tag).toBeGreaterThan(0);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  });

  it('股市大跌那年，資產因為市場真的少了至少 8%', () => {
    for (const s of games) {
      for (const d of s.decisions.filter((x) => x.eventId === 'market_crash')) {
        const i = s.history.findIndex((x) => x.yearIndex === d.yearIndex);
        const h = s.history[i];
        const start = i > 0 ? s.history[i - 1].assets : s.inputs.assets;
        // 先扣支出、加收入，剩下的錢才算報酬：市場損失是這筆錢的 8% 以上
        const base = start - h.spending - (h.carriedPaid || 0) + h.income;
        expect(-h.marketGain, `seed ${s.seed} age ${d.age}`).toBeGreaterThanOrEqual(0.08 * base - 1e-6);
      }
    }
  });
});

describe('選擇題一局只出一次，年年會有的小事最多出 repeat 次', () => {
  it('次數上限、第二次換文字、標出上次的選擇', () => {
    let again = 0;
    for (const s of games) {
      const count = {};
      for (const d of s.decisions) count[d.eventId] = (count[d.eventId] || 0) + 1;
      for (const [id, c] of Object.entries(count)) {
        const card = cards[id];
        const max = card.repeat ?? (['random', 'world', 'threshold'].includes(card.trigger) || card.once ? 1 : Infinity);
        expect(c, `seed ${s.seed} ${id}`).toBeLessThanOrEqual(max);
      }
      const seen = {};
      for (const e of s.log.filter((x) => x.kind === 'decision')) {
        const ta = cards[e.eventId].textAgain;
        if (seen[e.eventId] && ta) {
          expect(e.text, `${e.eventId}`).not.toMatch(/\{\w+\}/);
          if (ta.includes('{lastChoice}')) expect(e.text).toContain(seen[e.eventId]);
          again++;
        }
        seen[e.eventId] = e.choice.label.replace(/（上次選的）|（錢不夠，跟.+借）/g, '');
      }
    }
    expect(again).toBeGreaterThan(20);
  });
});
