import { normalizeWeights } from '../domain/portfolio.js';
import { laborInsuranceAnnual } from '../domain/cashflows.js';

/**
 * Inputs as the user sets them (percentages, monthly amounts). The use
 * cases translate them into a domain Plan.
 */
export const DEFAULT_INPUTS = Object.freeze({
  datasetId: 'us',
  savings: 1_000_000,
  spending: 40_000,
  retireAge: 40,
  years: 30,
  stockPct: 80,
  bondPct: 20,
  cashPct: 0,
  taxPct: 0,
  feePct: 0.3,
  riskProfile: 'balanced',
  target: 0.95,
  checkAge: null, // null = end of retirement
  source: 'historical', // 'historical' | 'mc'
  mcPaths: 2000,
  blockLength: 5,
  seed: 20261210,
  display: 'real', // 'real' | 'nominal'
  // retirement income (勞保 / 勞退, or "other retirement income" in US mode)
  pensionMonthly: 0,
  pensionClaimAge: 65,
  pensionStatutoryAge: 65,
  laborPensionMonthly: 0,
  laborPensionAge: 60,
  // long-term care shock (長照)
  ltcEnabled: false,
  ltcStartAge: 77,
  ltcYears: 8,
  ltcMonthly: 0, // Taiwan default comes from TAIWAN_OVERRIDES; US users enter their own
  ltcSubsidyMonthly: 0,
});

/** Taiwan-mode overrides (NTD, keeps the 4% withdrawal rate). */
export const TAIWAN_OVERRIDES = Object.freeze({
  datasetId: 'tw',
  savings: 30_000_000,
  spending: 1_200_000,
  source: 'mc',
  ltcMonthly: 22_000, // 家總 2023 survey: average ~NT$21,923 per month
});

/** @returns {import('../domain/simulate.js').Plan} */
export function planFromInputs(inp) {
  const incomes = [];
  if (inp.pensionMonthly > 0) {
    incomes.push({
      startAge: inp.pensionClaimAge,
      annual: laborInsuranceAnnual(inp.pensionMonthly, inp.pensionClaimAge, inp.pensionStatutoryAge),
    });
  }
  if (inp.laborPensionMonthly > 0) {
    incomes.push({ startAge: inp.laborPensionAge, annual: inp.laborPensionMonthly * 12 });
  }
  const shocks = [];
  if (inp.ltcEnabled) {
    shocks.push({
      startAge: inp.ltcStartAge,
      years: inp.ltcYears,
      annual: Math.max(0, inp.ltcMonthly - inp.ltcSubsidyMonthly) * 12,
    });
  }
  return {
    savings: inp.savings,
    spending: inp.spending,
    retireAge: inp.retireAge,
    years: inp.years,
    weights: normalizeWeights({
      stock: inp.stockPct / 100,
      bond: inp.bondPct / 100,
      cash: inp.cashPct / 100,
    }),
    taxRate: inp.taxPct / 100,
    fee: inp.feePct / 100,
    incomes,
    shocks,
  };
}

/** First age at which any retirement income starts, or null. */
export function firstIncomeAge(plan) {
  if (!plan.incomes.length) return null;
  return Math.min(...plan.incomes.map((i) => i.startAge));
}
