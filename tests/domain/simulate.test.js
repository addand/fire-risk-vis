import { describe, it, expect } from 'vitest';
import { simulatePath } from '../../src/domain/simulate.js';
import { realPortfolioReturn, annualized, normalizeWeights } from '../../src/domain/portfolio.js';

const flat = (stock, inflation = 0, n = 5) => ({
  startYear: 2000,
  years: Array.from({ length: n }, (_, i) => ({ year: 2000 + i, stock, bond: 0, cash: 0, inflation })),
});
const basePlan = {
  savings: 100,
  spending: 10,
  retireAge: 60,
  years: 5,
  weights: { stock: 1, bond: 0, cash: 0 },
};

describe('portfolio', () => {
  it('computes real return after fee', () => {
    const m = { stock: 0.1, bond: 0.02, cash: 0, inflation: 0.02 };
    const r = realPortfolioReturn(m, { stock: 0.5, bond: 0.5, cash: 0 }, 0.01);
    expect(r).toBeCloseTo((1 + 0.06 - 0.01) / 1.02 - 1, 12);
  });
  it('annualizes geometric returns', () => {
    expect(annualized([0.1, -0.1])).toBeCloseTo(Math.sqrt(1.1 * 0.9) - 1, 12);
  });
  it('normalizes weights', () => {
    expect(normalizeWeights({ stock: 80, bond: 20, cash: 0 })).toEqual({ stock: 0.8, bond: 0.2, cash: 0 });
  });
});

describe('simulatePath', () => {
  it('withdraws at the start of the year, then applies the return', () => {
    const p = simulatePath(basePlan, flat(0.1));
    expect(p.real[1]).toBeCloseTo((100 - 10) * 1.1, 10);
    expect(p.real[2]).toBeCloseTo((99 - 10) * 1.1, 10);
    expect(p.ruinAge).toBeNull();
  });

  it('records the age at which a year cannot be funded', () => {
    const p = simulatePath({ ...basePlan, spending: 30 }, flat(0));
    // 100 -> 70 -> 40 -> 10 -> cannot fund 30 at t=3
    expect(p.ruinAge).toBe(63);
    expect(Array.from(p.real)).toEqual([100, 70, 40, 10, 0, 0]);
  });

  it('keeps spending constant in real terms: nominal balance grows with CPI', () => {
    const p = simulatePath({ ...basePlan, spending: 0 }, flat(0.03, 0.03));
    expect(p.real[5]).toBeCloseTo(100, 8);
    expect(p.nominal[5]).toBeCloseTo(100 * 1.03 ** 5, 8);
  });

  it('grosses up withdrawals for tax', () => {
    const p = simulatePath({ ...basePlan, taxRate: 0.2 }, flat(0));
    expect(p.real[1]).toBeCloseTo(100 - 12.5, 10);
  });

  it('reduces withdrawals by retirement income from its start age', () => {
    const plan = { ...basePlan, incomes: [{ startAge: 62, annual: 10 }] };
    const p = simulatePath(plan, flat(0));
    expect(Array.from(p.real)).toEqual([100, 90, 80, 80, 80, 80]);
  });

  it('adds long-term-care spending during the shock window', () => {
    const plan = { ...basePlan, shocks: [{ startAge: 61, years: 2, annual: 5 }] };
    const p = simulatePath(plan, flat(0));
    expect(Array.from(p.real)).toEqual([100, 90, 75, 60, 50, 40]);
  });

  it('reports the annualized real return of the first 10 years', () => {
    const p = simulatePath(basePlan, flat(0.05, 0, 5));
    expect(p.earlyReturn).toBeCloseTo(0.05, 12);
  });
});

describe('one-off inflows', () => {
  it('adds a lump sum to the balance at its age, before that year withdrawal', () => {
    const plan = { ...basePlan, lumps: [{ age: 62, amount: 50 }] };
    const seq = flat(0, 0, plan.years);
    const with_ = simulatePath(plan, seq);
    const without = simulatePath(basePlan, seq);
    expect(with_.real.at(-1) - without.real.at(-1)).toBeCloseTo(50);
  });
});

describe('successRateOf', async () => {
  const { successRateOf, simulateAll } = await import('../../src/domain/simulate.js');
  it('agrees with the full simulation', () => {
    const seqs = [flat(0.05, 0.02, 5), flat(-0.3, 0.02, 5), flat(0, 0, 5)];
    for (const spending of [5, 20, 25, 40]) {
      const plan = { ...basePlan, spending, lumps: [{ age: 62, amount: 10 }] };
      const full = simulateAll(plan, seqs).filter((p) => p.ruinAge === null).length / seqs.length;
      expect(successRateOf(plan, seqs)).toBe(full);
    }
  });
});
