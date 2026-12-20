import { marketFor } from './markets.js';

/** Annualized real return of one asset over the whole dataset (fraction, e.g. 0.093). */
export function realCagr(dataset, key) {
  let g = 1;
  for (const m of dataset.years) g *= (1 + m[key]) / (1 + m.inflation);
  return g ** (1 / dataset.years.length) - 1;
}

/**
 * The dataset's annualized real return per asset of its market, in the
 * market's order, e.g. [{ key: 'usStock', label: '美股', kind: 'stock', real: 0.093 }, …].
 */
export function historicalRealReturns(dataset) {
  return marketFor(dataset)
    .assets.filter((a) => dataset.years[0]?.[a.key] !== undefined)
    .map((a) => ({ key: a.key, label: a.label, kind: a.kind, real: realCagr(dataset, a.key) }));
}
