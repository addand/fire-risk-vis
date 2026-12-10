import { createRng, randomInt } from './rng.js';

/**
 * Return sequences: the market years each simulated path experiences.
 * A sequence is { startYear: number|null, years: MarketYear[] }.
 */

/**
 * Every overlapping historical cycle of length `horizon` (the original
 * site's method). Start years run from first year to lastYear - horizon + 1.
 */
export function historicalSequences(marketYears, horizon) {
  const out = [];
  for (let i = 0; i + horizon <= marketYears.length; i++) {
    out.push({ startYear: marketYears[i].year, years: marketYears.slice(i, i + horizon) });
  }
  return out;
}

/**
 * Circular block bootstrap: draw whole years in contiguous blocks so the
 * stock/bond/inflation correlation and some serial correlation survive.
 * @param {Array<object>} marketYears
 * @param {number} horizon
 * @param {{n:number, blockLength:number, seed:number}} opts
 */
export function blockBootstrapSequences(marketYears, horizon, { n, blockLength, seed }) {
  if (blockLength < 1) throw new Error('blockLength must be >= 1');
  const rng = createRng(seed);
  const len = marketYears.length;
  const out = [];
  for (let p = 0; p < n; p++) {
    const years = [];
    while (years.length < horizon) {
      const start = randomInt(rng, len);
      for (let k = 0; k < blockLength && years.length < horizon; k++) {
        years.push(marketYears[(start + k) % len]);
      }
    }
    out.push({ startYear: null, years });
  }
  return out;
}
