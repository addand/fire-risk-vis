/**
 * Forward-looking return assumptions ("adjusted historical" simulation).
 *
 * Historical years keep their shape (crashes, volatility, the stock/bond/
 * inflation correlation), but each asset's real returns are rescaled so their
 * geometric mean over the whole sample equals a chosen forward-looking real
 * return:  (1 + r'ₜ) = (1 + rₜ) × (1 + target) / (1 + historical mean).
 * It keeps history's risk while dropping the assumption that the future will
 * repeat history's average return. Sources are listed in README.md.
 */
export function realReturn(m, key) {
  return (1 + m[key]) / (1 + m.inflation) - 1;
}

/** Geometric-mean real return of an asset over the sample. */
export function geometricRealMean(marketYears, key) {
  let logSum = 0;
  for (const m of marketYears) logSum += Math.log(1 + realReturn(m, key));
  return Math.exp(logSum / marketYears.length) - 1;
}

/**
 * @param {object[]} marketYears nominal market years
 * @param {Record<string, number|null|undefined>} targets real geometric mean per asset key
 *   (fractions), e.g. { stock: 0.05 } or { usStock: 0.045, twStock: 0.05 }; missing/null = keep history
 * @returns {object[]} new market years with nominal returns implied by the shifted real returns
 */
export function recenterReturns(marketYears, targets) {
  const factor = {};
  for (const [k, t] of Object.entries(targets)) {
    if (t === undefined || t === null || marketYears[0]?.[k] === undefined) continue;
    factor[k] = (1 + t) / (1 + geometricRealMean(marketYears, k));
  }
  return marketYears.map((m) => {
    const out = { ...m };
    for (const k in factor) out[k] = (1 + realReturn(m, k)) * factor[k] * (1 + m.inflation) - 1;
    return out;
  });
}
