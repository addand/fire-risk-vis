/**
 * Portfolio arithmetic. All inputs are plain numbers; no DOM, no D3.
 *
 * A "market year" is { year, stock, bond, cash, inflation } with nominal returns.
 * Weights are fractions that sum to 1 and are rebalanced every year.
 */

/**
 * @param {{stock:number,bond:number,cash:number}} weights fractions
 */
export function normalizeWeights(weights) {
  const s = weights.stock + weights.bond + weights.cash;
  if (!(s > 0)) throw new Error('weights must sum to a positive number');
  return { stock: weights.stock / s, bond: weights.bond / s, cash: weights.cash / s };
}

/** Nominal portfolio return after fees for one market year. */
export function nominalPortfolioReturn(marketYear, weights, fee = 0) {
  return (
    weights.stock * marketYear.stock +
    weights.bond * marketYear.bond +
    weights.cash * marketYear.cash -
    fee
  );
}

/** Real (inflation-adjusted) portfolio return after fees for one market year. */
export function realPortfolioReturn(marketYear, weights, fee = 0) {
  return (1 + nominalPortfolioReturn(marketYear, weights, fee)) / (1 + marketYear.inflation) - 1;
}

/** Geometric mean annual return of a list of simple returns. */
export function annualized(returns) {
  if (returns.length === 0) return NaN;
  const growth = returns.reduce((g, r) => g * (1 + r), 1);
  return Math.pow(growth, 1 / returns.length) - 1;
}
