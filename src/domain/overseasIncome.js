import { realPortfolioReturn } from './portfolio.js';

/**
 * Overseas income (海外所得) of a Taiwan resident holding US-listed ETFs, per
 * simulated path and year, for the 最低稅負制 (basic income tax) warning.
 *
 * Overseas income in a year = gross dividends/interest of the US assets +
 * gains realized when US assets are sold (to rebalance or to withdraw); a
 * loss on a sale only offsets that year's gains.
 * Gains use the average cost method: one cost basis per asset, in nominal
 * NTD (tax looks at nominal gains, so inflation alone creates taxable gains).
 * The money held on day one is assumed to have no unrealized gain.
 *
 * The path's balances come from the simulation itself: the amount invested
 * in year t (after that year's saving, withdrawal and one-off amounts) is
 * balance[t+1] / (1 + portfolio return of year t), split by the weights.
 * Results are in today's money; the thresholds (100 萬 to report overseas
 * income, 750 萬 basic deduction) are assumed to keep pace with prices.
 *
 * @param {object} plan  needs plan.weights and plan.fee
 * @param {{years:object[]}} sequence
 * @param {{real:Float64Array, ruinAge:number|null}} path from simulatePath
 * @param {Record<string,string>} yieldFields asset → its income-yield field, e.g. { usStock: 'usDivYield' }
 * @returns {Float64Array} overseas income per year, today's money (0 after ruin)
 */
export function overseasIncomeByYear(plan, sequence, path, yieldFields) {
  const n = path.real.length - 1;
  const out = new Float64Array(n);
  const keys = Object.keys(yieldFields).filter((k) => (plan.weights[k] ?? 0) > 0);
  if (!keys.length) return out;
  const fee = plan.fee ?? 0;
  let cpi = 1;
  const held = {}; // nominal value of each US asset after this year's rebalancing
  const basis = {};
  for (let t = 0; t < n; t++) {
    const m = sequence.years[t];
    const r = realPortfolioReturn(m, plan.weights, fee);
    const invested = path.real[t + 1] / (1 + r); // real, after this year's flows
    if (!(invested > 0)) break;
    let gains = 0; // a loss only offsets gains of the same year, not dividends
    let dividends = 0;
    for (const k of keys) {
      const target = plan.weights[k] * invested * cpi; // nominal
      if (t === 0) {
        held[k] = target;
        basis[k] = target;
      } else if (target < held[k]) {
        // sell: realize the gain on the part sold, average cost
        const sold = held[k] - target;
        const costOfSold = basis[k] * (sold / held[k]);
        gains += sold - costOfSold;
        basis[k] -= costOfSold;
      } else {
        basis[k] += target - held[k];
      }
      held[k] = target;
      // this year's dividend/interest, gross, paid in USD and counted in NTD
      const div = target * (m[yieldFields[k]] ?? 0) * (1 + (m.fxChange ?? 0));
      dividends += div;
      // the asset grows by its return (which already reinvested the dividend net of withholding)
      held[k] = target * (1 + m[k] - fee);
      basis[k] += div * 0.7; // the reinvested dividend (after 30% withholding) is new cost
    }
    out[t] = (Math.max(0, gains) + dividends) / cpi;
    cpi *= 1 + m.inflation;
  }
  return out;
}

/** Overseas income thresholds of the 最低稅負制, today's money. */
export const OVERSEAS_REPORT_THRESHOLD = 1_000_000;
export const BASIC_DEDUCTION = 7_500_000;
