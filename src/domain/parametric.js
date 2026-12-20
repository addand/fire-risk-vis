import { createRng } from './rng.js';

/**
 * Parametric Monte Carlo: a multivariate Student-t on log real returns.
 *
 * Fit (from the market years it is given, so a forward-looking assumption and
 * the US withholding carry through):
 *   x_t = ( ln(1 + real return of each asset), ln(1 + inflation) )
 *   μ = mean of x_t, Σ = sample covariance of x_t
 * Sample, one independent year at a time:
 *   x = μ + L z · sqrt((ν − 2) / W),   z ~ N(0, I),  W ~ χ²(ν),  L Lᵀ = Σ (Cholesky)
 * The factor sqrt((ν − 2)/W) gives the t its fat tails while keeping the
 * covariance equal to Σ (for ν > 2). Because μ is the mean of the log real
 * returns, each asset's geometric mean real return stays what the data had.
 * Nominal returns are rebuilt as (1 + real)(1 + inflation) − 1.
 *
 * Unlike the block bootstrap it can produce years that never happened (a
 * worse crash than any in the sample), but every year is independent of the
 * last (no momentum, no mean reversion), and the shape of the tails is an
 * assumption (ν).
 */

/** Lower-triangular L with L Lᵀ = A (A symmetric positive semi-definite). */
export function cholesky(A) {
  const n = A.length;
  const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) L[i][j] = Math.sqrt(Math.max(s, 0));
      else L[i][j] = L[j][j] > 0 ? s / L[j][j] : 0;
    }
  }
  return L;
}

/** Fitted parameters for `keys` (asset fields of the market years). */
export function fitLogReturns(marketYears, keys) {
  const rows = marketYears.map((m) => [...keys.map((k) => Math.log((1 + m[k]) / (1 + m.inflation))), Math.log(1 + m.inflation)]);
  const n = rows.length;
  const d = keys.length + 1;
  const mu = new Array(d).fill(0);
  for (const r of rows) for (let i = 0; i < d; i++) mu[i] += r[i] / n;
  const cov = Array.from({ length: d }, () => new Array(d).fill(0));
  for (const r of rows) {
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) cov[i][j] += ((r[i] - mu[i]) * (r[j] - mu[j])) / (n - 1);
  }
  return { keys, mu, cov };
}

/** Standard normal by Box–Muller. */
function normal(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** χ² with integer ν degrees of freedom (sum of squares). */
function chiSquare(rng, nu) {
  let s = 0;
  for (let i = 0; i < nu; i++) {
    const z = normal(rng);
    s += z * z;
  }
  return s;
}

/**
 * @param {object[]} marketYears market years to fit on
 * @param {number} horizon years per path
 * @param {{n:number, seed:number, df?:number, keys:string[], extras?:Record<string,number>}} opts
 *   df = ν (integer ≥ 3; Infinity = multivariate normal); `extras` are fields copied
 *   into every generated year (e.g. the average dividend yield, for the withholding and
 *   the overseas income)
 */
export function studentTSequences(marketYears, horizon, { n, seed, df = 5, keys, extras = {} }) {
  const fit = fitLogReturns(marketYears, keys);
  const L = cholesky(fit.cov);
  const d = fit.mu.length;
  const rng = createRng(seed);
  const z = new Float64Array(d);
  const out = [];
  for (let p = 0; p < n; p++) {
    const years = [];
    for (let t = 0; t < horizon; t++) {
      for (let i = 0; i < d; i++) z[i] = normal(rng);
      const scale = Number.isFinite(df) ? Math.sqrt((df - 2) / chiSquare(rng, df)) : 1;
      const m = { year: null, ...extras };
      const x = new Float64Array(d);
      for (let i = 0; i < d; i++) {
        let s = 0;
        for (let k = 0; k <= i; k++) s += L[i][k] * z[k];
        x[i] = fit.mu[i] + s * scale;
      }
      const infl = Math.exp(x[d - 1]) - 1;
      m.inflation = infl;
      keys.forEach((k, i) => { m[k] = Math.max(-0.99, Math.exp(x[i]) * (1 + infl) - 1); });
      years.push(m);
    }
    out.push({ startYear: null, years });
  }
  return out;
}
