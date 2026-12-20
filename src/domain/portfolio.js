/**
 * Portfolio arithmetic. All inputs are plain numbers; no DOM, no D3.
 *
 * A "market year" is { year, inflation, ...assets } with nominal returns per
 * asset, e.g. { stock, bond, cash } (US data) or { usStock, twStock, usBond,
 * cash } (a Taiwan investor, all in NTD). Weights are fractions keyed by the
 * same asset names; they sum to 1 and are rebalanced every year.
 */

/**
 * @param {Record<string, number>} weights non-negative amounts per asset
 * @returns {Record<string, number>} fractions that sum to 1
 */
export function normalizeWeights(weights) {
  const s = Object.values(weights).reduce((a, b) => a + b, 0);
  if (!(s > 0)) throw new Error('weights must sum to a positive number');
  return Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v / s]));
}

/** Nominal portfolio return after fees for one market year. */
export function nominalPortfolioReturn(marketYear, weights, fee = 0) {
  let r = 0;
  for (const k in weights) {
    if (weights[k] !== 0) r += weights[k] * marketYear[k];
  }
  return r - fee;
}

/** Real (inflation-adjusted) portfolio return after fees for one market year. */
export function realPortfolioReturn(marketYear, weights, fee = 0) {
  return (1 + nominalPortfolioReturn(marketYear, weights, fee)) / (1 + marketYear.inflation) - 1;
}

/** A stable text key for a set of weights (for caches). */
export function weightsKey(weights) {
  return Object.keys(weights).sort().map((k) => `${k}:${weights[k]}`).join('|');
}

/** Geometric mean annual return of a list of simple returns. */
export function annualized(returns) {
  if (returns.length === 0) return NaN;
  const growth = returns.reduce((g, r) => g * (1 + r), 1);
  return Math.pow(growth, 1 / returns.length) - 1;
}
