/**
 * US dividend withholding for a Taiwan resident who holds US-listed ETFs
 * (複委託, e.g. VOO, VT, BND). The US withholds 30% of every dividend paid to a
 * non-resident without a tax treaty, and Taiwan has none with the US for this.
 * Capital gains are not taxed by the US.
 *
 * The dividend is a fraction `yield` of the holding at the start of the year,
 * paid in USD, so in NTD return terms the loss is
 *     rate × yield × (1 + change in NTD per USD)
 * i.e. (1 + r_USD − rate·yield)(1 + fx) − 1 = (1 + r_USD)(1 + fx) − 1 − rate·yield·(1 + fx).
 * It is subtracted from the year's NTD return, after any re-centring of the
 * average return, so a forward-looking assumption is still a gross return.
 */

/** Default for 複委託 holdings of US-domiciled ETFs. */
export const US_WITHHOLDING_RATE = 0.3;

/**
 * @param {object[]} marketYears
 * @param {Record<string, string>} yieldFields asset key → field with that asset's income yield,
 *   e.g. { usStock: 'usDivYield', usBond: 'usBondYield' }
 * @param {number} rate withholding rate (0.3)
 */
export function applyWithholding(marketYears, yieldFields, rate = US_WITHHOLDING_RATE) {
  if (!(rate > 0)) return marketYears;
  return marketYears.map((m) => {
    const out = { ...m };
    const fx = 1 + (m.fxChange ?? 0);
    for (const [asset, field] of Object.entries(yieldFields)) {
      if (m[asset] === undefined || m[field] === undefined) continue;
      out[asset] = m[asset] - rate * m[field] * fx;
    }
    return out;
  });
}

/** Average yearly return lost to withholding, per asset (for the notes). */
export function withholdingDrag(marketYears, yieldFields, rate = US_WITHHOLDING_RATE) {
  const out = {};
  for (const [asset, field] of Object.entries(yieldFields)) {
    const xs = marketYears.filter((m) => m[field] !== undefined);
    out[asset] = xs.length ? xs.reduce((s, m) => s + rate * m[field] * (1 + (m.fxChange ?? 0)), 0) / xs.length : 0;
  }
  return out;
}
