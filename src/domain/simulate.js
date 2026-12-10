import { realPortfolioReturn, annualized } from './portfolio.js';
import { withdrawalAt } from './cashflows.js';

/**
 * @typedef {Object} Plan
 * @property {number} savings      starting portfolio (real = today's money)
 * @property {number} spending     annual spending, constant in real terms
 * @property {number} retireAge
 * @property {number} years        retirement horizon
 * @property {{stock:number,bond:number,cash:number}} weights  fractions, rebalanced yearly
 * @property {number} [taxRate]    average tax rate on withdrawals
 * @property {number} [fee]        annual investment fee
 * @property {Array<{startAge:number, annual:number}>} [incomes]
 * @property {Array<{startAge:number, years:number, annual:number}>} [shocks]
 */

/**
 * @typedef {Object} PathResult
 * @property {number|null} startYear  historical start year (null for Monte Carlo)
 * @property {Float64Array} real      balance at the start of each year, length years+1
 * @property {Float64Array} nominal   same in nominal money
 * @property {number|null} ruinAge    age at which the portfolio could not fund the year
 * @property {number} earlyReturn     annualized real portfolio return of the first 10 years
 */

/**
 * Simulate one path. Timing: withdraw at the start of the year, then apply
 * the year's return (the more conservative convention).
 * @param {Plan} plan
 * @param {{startYear:number|null, years:Array<object>}} sequence market years, length >= plan.years
 * @returns {PathResult}
 */
export function simulatePath(plan, sequence) {
  const n = plan.years;
  const real = new Float64Array(n + 1);
  const nominal = new Float64Array(n + 1);
  const fee = plan.fee ?? 0;
  let b = plan.savings;
  let cpi = 1;
  let ruinAge = null;
  const realReturns = [];
  real[0] = b;
  nominal[0] = b;
  for (let t = 0; t < n; t++) {
    const m = sequence.years[t];
    const r = realPortfolioReturn(m, plan.weights, fee);
    if (t < 10) realReturns.push(r);
    if (ruinAge === null) {
      const need = withdrawalAt(plan, plan.retireAge + t);
      if (need > b) {
        ruinAge = plan.retireAge + t;
        b = 0;
      } else {
        b = (b - need) * (1 + r);
      }
    }
    cpi *= 1 + m.inflation;
    real[t + 1] = b;
    nominal[t + 1] = b * cpi;
  }
  return {
    startYear: sequence.startYear,
    real,
    nominal,
    ruinAge,
    earlyReturn: annualized(realReturns),
  };
}

/** Simulate every sequence with the same plan. */
export function simulateAll(plan, sequences) {
  return sequences.map((s) => simulatePath(plan, s));
}
