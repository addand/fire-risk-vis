import { describe, it, expect } from 'vitest';
import {
  laborInsuranceStatutoryAge,
  laborInsuranceMonthly,
  laborInsuranceLumpSum,
  nationalPensionMonthly,
  laborPensionMonthly,
  projectLaborPension,
  LP_MAX_SALARY,
} from '../../src/domain/taiwanBenefits.js';

describe('勞保老年年金', () => {
  it('statutory age rises from 60 (born 1957) to 65 (born 1962 or later)', () => {
    expect(laborInsuranceStatutoryAge(1950)).toBe(60);
    expect(laborInsuranceStatutoryAge(1957)).toBe(60);
    expect(laborInsuranceStatutoryAge(1959)).toBe(62);
    expect(laborInsuranceStatutoryAge(1962)).toBe(65);
    expect(laborInsuranceStatutoryAge(1990)).toBe(65);
  });
  it('takes the higher of formula A and B, with salary capped at 45,800', () => {
    // B = 45,800 × 30 × 1.55% = 21,297 > A = 10,648.5 + 3,000
    expect(laborInsuranceMonthly({ salary: 50_000, years: 30 })).toBeCloseTo(21_297);
    // short record, low salary: A wins (20,000 × 15 × 0.775% + 3,000 = 5,325 > 4,650)
    expect(laborInsuranceMonthly({ salary: 20_000, years: 15 })).toBeCloseTo(5_325);
  });
  it('pays no annuity under 15 years; the lump sum is one month per year', () => {
    expect(laborInsuranceMonthly({ salary: 40_000, years: 14 })).toBe(0);
    expect(laborInsuranceLumpSum({ salary: 40_000, years: 10 })).toBe(400_000);
    expect(laborInsuranceLumpSum({ salary: 40_000, years: 40 })).toBe(40_000 * 45);
  });
});

describe('國保老年年金', () => {
  it('uses only formula B when another old-age benefit is received', () => {
    expect(nationalPensionMonthly({ years: 10, hasOtherOldAgeBenefit: true })).toBeCloseTo(21_103 * 10 * 0.013);
  });
  it('otherwise takes the higher of A and B', () => {
    expect(nationalPensionMonthly({ years: 10, hasOtherOldAgeBenefit: false })).toBeCloseTo(21_103 * 10 * 0.0065 + 4_049);
    expect(nationalPensionMonthly({ years: 0, hasOtherOldAgeBenefit: false })).toBe(0);
  });
});

describe('勞退月退休金', () => {
  it('spreads the balance over the remaining years as an annuity', () => {
    const m = laborPensionMonthly(3_000_000, 25);
    expect(m * 12 * 25).toBeGreaterThan(3_000_000); // interest makes the total exceed the balance
    expect(laborPensionMonthly(3_000_000, 25, 0)).toBeCloseTo(10_000);
  });
  it('accumulates employer 6% + voluntary 0–6% capped at 150,000 and compounds through waitYears', () => {
    const base = projectLaborPension({ currentBalance: 1_000_000, salary: 200_000, selfPct: 0, contributeYears: 10, waitYears: 5, realReturnPct: 3 });
    expect(base.cappedSalary).toBe(LP_MAX_SALARY);
    expect(base.employerMonthly).toBe(9_000);
    expect(base.selfMonthly).toBe(0);
    const withSelf = projectLaborPension({ currentBalance: 1_000_000, salary: 200_000, selfPct: 6, contributeYears: 10, waitYears: 5, realReturnPct: 3 });
    expect(withSelf.selfMonthly).toBe(9_000);
    expect(withSelf.annualSelfExempt).toBe(108_000);
    expect(withSelf.projectedBalance).toBeGreaterThan(base.projectedBalance);
  });
  it('passes through currentBalance unchanged when already retired (contributeYears = 0)', () => {
    const retired = projectLaborPension({ currentBalance: 3_000_000, salary: 80_000, selfPct: 6, contributeYears: 0, waitYears: 5 });
    expect(retired.projectedBalance).toBe(3_000_000);
  });
});
