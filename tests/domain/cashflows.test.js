import { describe, it, expect } from 'vitest';
import { laborInsuranceAnnual, withdrawalAt, upliftAt, careAt, cashflowBreakdown } from '../../src/domain/cashflows.js';

describe('labor insurance claim-age adjustment', () => {
  it('is unchanged at the statutory age', () => {
    expect(laborInsuranceAnnual(20000, 65)).toBe(240000);
  });
  it('reduces 4% per year early, capped at 5 years', () => {
    expect(laborInsuranceAnnual(20000, 63)).toBeCloseTo(240000 * 0.92);
    expect(laborInsuranceAnnual(20000, 55)).toBeCloseTo(240000 * 0.8);
  });
  it('increases 4% per year late, capped at 20%', () => {
    expect(laborInsuranceAnnual(20000, 70)).toBeCloseTo(240000 * 1.2);
    expect(laborInsuranceAnnual(20000, 75)).toBeCloseTo(240000 * 1.2);
  });
});

describe('withdrawalAt', () => {
  it('never goes negative when income exceeds spending', () => {
    expect(withdrawalAt({ spending: 10, incomes: [{ startAge: 0, annual: 50 }] }, 40)).toBe(0);
  });
});

describe('old-age uplift', () => {
  const plan = { spending: 100, retireAge: 55, uplift: { tiers: [{ age: 65, pct: 0.25 }, { age: 75, pct: 0.67 }] } };
  it('applies the highest tier reached, relative to base spending', () => {
    expect(upliftAt(plan, 64)).toBe(0);
    expect(upliftAt(plan, 65)).toBeCloseTo(25);
    expect(upliftAt(plan, 80)).toBeCloseTo(67);
  });
  it('adds extra real growth per year since retirement', () => {
    expect(upliftAt({ ...plan, uplift: { ...plan.uplift, growth: 0.02 } }, 65)).toBeCloseTo(25 * 1.02 ** 10);
  });
  it('feeds the withdrawal together with premiums and income', () => {
    const p = { ...plan, shocks: [{ startAge: 55, years: 200, annual: 10 }], incomes: [{ startAge: 65, annual: 30 }] };
    expect(withdrawalAt(p, 70)).toBeCloseTo(100 + 25 + 10 - 30);
    expect(cashflowBreakdown(p, 70)).toMatchObject({ spending: 100, costs: 10, income: 30 });
  });
});

describe('long-term care (長照)', () => {
  const plan = { spending: 100, retireAge: 55, uplift: { tiers: [{ age: 75, pct: 0.45 }], care: { age: 75, annual: 264 } } };
  it('is a fixed amount from its start age, not a share of spending', () => {
    expect(careAt(plan, 74)).toBe(0);
    expect(careAt(plan, 75)).toBe(264);
    expect(careAt({ ...plan, spending: 50 }, 80)).toBe(264);
  });
  it('shares the uplift growth and feeds the withdrawal', () => {
    expect(careAt({ ...plan, uplift: { ...plan.uplift, growth: 0.02 } }, 75)).toBeCloseTo(264 * 1.02 ** 20);
    expect(withdrawalAt(plan, 80)).toBeCloseTo(100 + 45 + 264);
    expect(cashflowBreakdown(plan, 80)).toMatchObject({ uplift: 45, care: 264 });
  });
  it('is off without a care entry', () => {
    expect(careAt({ spending: 100, retireAge: 55 }, 90)).toBe(0);
  });
});
