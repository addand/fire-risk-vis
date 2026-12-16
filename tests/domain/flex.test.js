import { describe, it, expect } from 'vitest';
import { simulatePath, simulateAll, successRateOf, cutNeedsByYear, needsByYear } from '../../src/domain/simulate.js';
import { applyScenario } from '../../src/domain/scenarios.js';

const seq = (returns, startYear = 2000) => ({
  startYear,
  years: returns.map((stock, i) => ({ year: startYear + i, stock, bond: 0, cash: 0, inflation: 0 })),
});
const plan = {
  savings: 100,
  spending: 10,
  retireAge: 60,
  years: 5,
  weights: { stock: 1, bond: 0, cash: 0 },
};

describe('flexible spending', () => {
  it('cuts only base spending, by the set share', () => {
    const p = { ...plan, flex: { trigger: 0.8, cut: 0.1 } };
    const cut = cutNeedsByYear(p, needsByYear(p));
    expect(cut[0]).toBeCloseTo(9, 12);
  });

  it('spends less once the balance falls below the trigger', () => {
    // -30% in year 1: (100-10)*0.7 = 63 < 80, so year 2 spends 9 instead of 10
    const p = { ...plan, flex: { trigger: 0.8, cut: 0.1 } };
    const r = simulatePath(p, seq([-0.3, 0, 0, 0, 0]));
    expect(r.firstCutAge).toBe(61);
    expect(r.cutYears).toBe(4);
    expect(r.real[2]).toBeCloseTo(63 - 9, 9);
    const off = simulatePath(plan, seq([-0.3, 0, 0, 0, 0]));
    expect(off.cutYears).toBe(0);
    expect(off.real[2]).toBeCloseTo(63 - 10, 9);
  });

  it('turns a failure into a success when the cut is enough', () => {
    const p = { ...plan, savings: 40, years: 5 };
    const s = seq([0, 0, 0, 0, 0]);
    expect(simulatePath(p, s).ruinAge).toBe(64);
    const f = { ...p, flex: { trigger: 1.01, cut: 0.2 } };
    expect(simulatePath(f, s).ruinAge).toBeNull();
  });

  it('the fast success rate agrees with the full simulation', () => {
    const p = { ...plan, flex: { trigger: 0.8, cut: 0.1 } };
    const seqs = [seq([-0.3, -0.2, 0, 0, 0]), seq([0.1, 0.1, 0.1, 0.1, 0.1]), seq([-0.5, -0.5, 0, 0, 0])];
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
