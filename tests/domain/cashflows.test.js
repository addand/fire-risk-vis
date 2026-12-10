import { describe, it, expect } from 'vitest';
import { laborInsuranceAnnual, withdrawalAt, shockYearsOutsideHorizon } from '../../src/domain/cashflows.js';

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

describe('shockYearsOutsideHorizon', () => {
  it('counts LTC years past the end of the simulation', () => {
    const plan = { retireAge: 40, years: 30 };
    expect(shockYearsOutsideHorizon(plan, { startAge: 77, years: 8 })).toBe(8);
    expect(shockYearsOutsideHorizon(plan, { startAge: 66, years: 8 })).toBe(4);
    expect(shockYearsOutsideHorizon(plan, { startAge: 50, years: 8 })).toBe(0);
  });
});
