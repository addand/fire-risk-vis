import { describe, it, expect } from 'vitest';
import { getCtx, flatMarket, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：每年提領，報酬率固定時資產變化要合理；文字說錢變少，數字也要真的變少。
const ctx = await getCtx();
const E = ctx.engine;
const fixed = flatMarket(80, { stock: 0.05, bond: 0.02, cash: 0.01, inflation: 0 });
const play = (inputs, seed, market = fixed) => E.runToEnd(E.createGame({ inputs: { ...DEFAULT_INPUTS, ...inputs }, seed, library: ctx.library, market }), 'neutral');

/** 這一年有沒有會直接改錢的事（決定、延後效果的文字、系統事件）。 */
function touched(s, yi) {
  return s.log.some((e) => e.yearIndex === yi && (e.kind === 'decision' || (e.kind === 'text') || Math.abs(e.money || 0) > 0.001));
}

describe('每年先扣提領（支出 − 收入），剩下的錢才算報酬', () => {
  it('固定報酬時：今年資產 = (去年資產 − 支出 + 收入) × (1 + 報酬)', () => {
    let checked = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const s = play({ assets: 1500, annualSpend: 48 }, seed);
      const rs = new Set(s.history.map((h) => h.realReturn.toFixed(10)));
      expect(rs.size, '固定市場每年報酬一樣').toBe(1);
      for (let i = 1; i < s.history.length; i++) {
        const a = s.history[i - 1];
        const b = s.history[i];
        if (touched(s, b.yearIndex) || touched(s, a.yearIndex)) continue;
        const base = a.assets - b.spending + b.income;
        if (base <= 0) continue;
        expect(b.assets, `seed ${seed} age ${b.age}`).toBeCloseTo(base * (1 + b.realReturn), 6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('提領大於報酬時，資產每年的變化 = 報酬 × 去年的變化：越領越少，跌得越來越快', () => {
    // 純公式：A(t+1) = (A(t) − W)(1 + r)。A 往下走時，下一年的減少比這一年多。
    const r = 0.03;
    const W = 60;
    let A = 1000;
    const deltas = [];
    for (let t = 0; t < 10; t++) {
      const next = (A - W) * (1 + r);
      deltas.push(next - A);
      A = next;
    }
    for (let t = 1; t < deltas.length; t++) {
      expect(deltas[t]).toBeLessThan(deltas[t - 1]);
      expect(deltas[t] - deltas[t - 1]).toBeCloseTo(r * deltas[t - 1], 9);
    }
  });

  it('引擎裡也一樣：固定報酬、沒有事件的連續年份，資產減少的幅度逐年變大', () => {
    let pairs = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const s = play({ assets: 1500, annualSpend: 80, partner: false, kids: false }, seed);
      const H = s.history;
      for (let i = 2; i < H.length; i++) {
        if ([i - 1, i].some((k) => touched(s, H[k].yearIndex))) continue;
        // 支出只會一樣或變多（醫療隨年齡），收入不變的年份
        if (H[i].assets <= 0 || H[i].spending < H[i - 1].spending - 1e-9 || Math.abs(H[i - 1].income - H[i].income) > 1e-9) continue;
        const d1 = H[i - 1].assets - H[i - 2].assets;
        const d2 = H[i].assets - H[i - 1].assets;
        if (d1 >= 0) continue;
        expect(d2, `seed ${seed} age ${H[i].age}`).toBeLessThan(d1);
        pairs++;
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });
});

describe('說錢變少的事件，數字也真的變少', () => {
  it('資產見底、一張一張對發票：寫出存款和還能撐幾年，而且那一年是入不敷出', () => {
    let n = 0;
    let negative = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const inputs = E.randomInputs(seed, 2026);
      const s = E.runToEnd(E.createGame({ inputs, seed, library: ctx.library, market: ctx.market }), 'random');
      for (const e of s.log) {
        if (e.kind !== 'decision' || !(e.eventId === 'th_wealth_30' || e.eventId.startsWith('money_low'))) continue;
        n++;
        expect(e.text).toMatch(/\d[\d,]* 萬/);
        expect(e.text).toMatch(/撐|夠用/);
        expect(e.text).not.toMatch(/\{(assets|runway)\}/);
        const h = s.history.find((x) => x.yearIndex === e.yearIndex);
        if (h.income - h.spending < 0) negative++;
      }
    }
    expect(n).toBeGreaterThan(50);
    expect(negative / n).toBeGreaterThan(0.9);
  });
});
