import { describe, it, expect } from 'vitest';
import { simulatePath, simulateAll, successRateOf, cutNeedsByYear, needsByYear, flexRateLimit } from '../../src/domain/simulate.js';
import { applyScenario } from '../../src/domain/scenarios.js';

const seq = (returns, startYear = 2000) => ({
  startYear,
  years: returns.map((stock, i) => ({ year: startYear + i, stock, bond: 0, cash: 0, inflation: 0 })),
});
const zeros = (n) => new Array(n).fill(0);
// 20-year plan: the cut rule can act in the first 5 years (it stops 15 years before the end)
const plan = {
  savings: 100,
  spending: 10,
  retireAge: 60,
  years: 20,
  weights: { stock: 1, bond: 0, cash: 0 },
};
const flex = { trigger: 0.2, cut: 0.1 };

describe('flexible spending (withdrawal-rate guardrail)', () => {
  it('cuts only base spending, by the set share', () => {
    const p = { ...plan, flex };
    const cut = cutNeedsByYear(p, needsByYear(p));
    expect(cut[0]).toBeCloseTo(9, 12);
  });

  it('triggers at 1.2 × the first year withdrawal rate', () => {
    expect(flexRateLimit({ ...plan, flex })).toBeCloseTo(0.12, 12);
    expect(flexRateLimit(plan)).toBe(Infinity);
  });

  it('spends less once the withdrawal rate passes the limit', () => {
    // -30% in year 1: (100-10)*0.7 = 63, and 10/63 = 15.9% > 12%, so year 2 spends 9 instead of 10
    const p = { ...plan, flex };
    const r = simulatePath(p, seq([-0.3, ...zeros(19)]));
    expect(r.firstCutAge).toBe(61);
    expect(r.cutYears).toBe(4); // ages 61–64; the rule stops 15 years before the end
    expect(r.real[2]).toBeCloseTo(63 - 9, 9);
    const off = simulatePath(plan, seq([-0.3, ...zeros(19)]));
    expect(off.cutYears).toBe(0);
    expect(off.real[2]).toBeCloseTo(63 - 10, 9);
  });

  it('does not cut in the last 15 years, when the balance is meant to run down', () => {
    const p = { ...plan, savings: 300, flex };
    const r = simulatePath(p, seq([0, 0, 0, 0, 0, 0, -0.6, ...zeros(13)]));
    expect(r.cutYears).toBe(0);
  });

  it('does not cut in a year that needs no withdrawal', () => {
    const p = { ...plan, flex, incomes: [{ startAge: 61, annual: 10 }] };
    const r = simulatePath(p, seq([-0.5, ...zeros(19)]));
    expect(r.cutYears).toBe(0);
  });

  it('turns a failure into a success when the cut is enough', () => {
    // 200 needed over 20 years from 190: fails in the last year; halving years 2–5 saves 20
    const p = { ...plan, savings: 190 };
    const s = seq(zeros(20));
    expect(simulatePath(p, s).ruinAge).toBe(79);
    const f = { ...p, flex: { trigger: 0, cut: 0.5 } };
    expect(simulatePath(f, s).ruinAge).toBeNull();
  });

  it('the fast success rate agrees with the full simulation', () => {
    const p = { ...plan, flex };
    const seqs = [seq([-0.3, -0.2, ...zeros(18)]), seq(new Array(20).fill(0.1)), seq([-0.5, -0.5, ...zeros(18)])];
    const full = simulateAll(p, seqs).filter((r) => r.ruinAge === null).length / seqs.length;
    expect(successRateOf(p, seqs)).toBeCloseTo(full, 12);
  });
});

describe('replay at a later age', () => {
  it('puts the historical stretch at the given offset', () => {
    const market = [2006, 2007, 2008, 2009].map((year, i) => ({ year, stock: [0.1, 0.05, -0.4, 0.2][i], bond: 0, cash: 0, inflation: 0 }));
    const base = [seq([0.01, 0.02, 0.03, 0.04, 0.05])];
    const out = applyScenario(base, { kind: 'replay', fromYear: 2008, length: 1, offset: 3 }, market);
    expect(out[0].years.map((y) => y.stock)).toEqual([0.01, 0.02, 0.03, -0.4, 0.05]);
  });
});
