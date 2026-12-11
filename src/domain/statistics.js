/**
 * Summary statistics over simulated paths. Pure functions.
 */

/** Linear-interpolated quantile of a sorted numeric array (q in [0,1]). */
export function quantileSorted(sorted, q) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function quantile(values, q) {
  return quantileSorted([...values].sort((a, b) => a - b), q);
}

/** Share of paths that never ran out of money. */
export function successRate(paths) {
  if (paths.length === 0) return NaN;
  return paths.filter((p) => p.ruinAge === null).length / paths.length;
}

/**
 * Percentile bands of the balance at every age.
 * @param {string} field 'real' | 'nominal'
 * @returns {Array<{age:number, p5:number, p25:number, p50:number, p75:number, p95:number}>}
 */
export function balanceBands(paths, retireAge, field = 'real') {
  const n = paths[0][field].length;
  const out = [];
  const col = new Float64Array(paths.length);
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < paths.length; i++) col[i] = paths[i][field][t];
    col.sort();
    out.push({
      age: retireAge + t,
      p5: quantileSorted(col, 0.05),
      p25: quantileSorted(col, 0.25),
      p50: quantileSorted(col, 0.5),
      p75: quantileSorted(col, 0.75),
      p95: quantileSorted(col, 0.95),
    });
  }
  return out;
}

/**
 * Cumulative share of paths ruined at or before each age (step CDF), for ages
 * retireAge .. retireAge + years. A path with ruinAge 64 counts from age 64,
 * so the step lines up with the V3 rug tick at 64.
 */
export function failureCurve(paths, retireAge, years) {
  const out = [];
  for (let t = 0; t <= years; t++) {
    const age = retireAge + t;
    const ruined = paths.filter((p) => p.ruinAge !== null && p.ruinAge <= age).length;
    out.push({ age, share: ruined / paths.length });
  }
  return out;
}

/** Share of paths ruined at or before the given age. */
export function failureBy(paths, age) {
  return paths.filter((p) => p.ruinAge !== null && p.ruinAge <= age).length / paths.length;
}

/**
 * Quantile dot plot data for ruin ages: `dots` dots, each representing
 * 1/dots of the paths. Survivors get ruinAge = null.
 */
export function ruinAgeDots(paths, dots = 50) {
  const order = paths
    .map((p, i) => ({ i, key: p.ruinAge === null ? Infinity : p.ruinAge }))
    .sort((a, b) => a.key - b.key || a.i - b.i);
  const out = [];
  for (let i = 0; i < dots; i++) {
    const idx = Math.min(order.length - 1, Math.floor(((i + 0.5) / dots) * order.length));
    const { key, i: pathIndex } = order[idx];
    out.push({ index: i, ruinAge: key === Infinity ? null : key, pathIndex });
  }
  return out;
}

/** Median ruin age among failed paths, or null if none failed. */
export function medianRuinAge(paths) {
  const ages = paths.filter((p) => p.ruinAge !== null).map((p) => p.ruinAge);
  return ages.length ? quantile(ages, 0.5) : null;
}

/** Earliest ruin age, or null. */
export function earliestRuinAge(paths) {
  const ages = paths.filter((p) => p.ruinAge !== null).map((p) => p.ruinAge);
  return ages.length ? Math.min(...ages) : null;
}

/** Terminal balance summary (point + interval). */
export function terminalSummary(paths, field = 'real') {
  const vals = paths.map((p) => p[field][p[field].length - 1]).sort((a, b) => a - b);
  return {
    p5: quantileSorted(vals, 0.05),
    p25: quantileSorted(vals, 0.25),
    p50: quantileSorted(vals, 0.5),
    p75: quantileSorted(vals, 0.75),
    p95: quantileSorted(vals, 0.95),
  };
}

/** Wilson score interval for a proportion (used for Monte Carlo success rates). */
export function wilsonInterval(successes, n, z = 1.645) {
  if (n === 0) return [NaN, NaN];
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/**
 * Tail paths for V2: every ruined path, plus the worst paths by terminal balance
 * below the `q` quantile. Sorted worst first.
 * Ruined paths are always included, even beyond `max`; survivors fill the
 * remaining slots up to `max`.
 * @returns {Array<{pathIndex:number, startYear:number|null, ruinAge:number|null,
 *                  terminal:number, minBalance:number}>}
 */
export function tailPaths(paths, { field = 'real', q = 0.1, max = 15 } = {}) {
  const rows = paths.map((p, pathIndex) => {
    const values = p[field];
    let minBalance = Infinity;
    for (let t = 0; t < values.length; t++) if (values[t] < minBalance) minBalance = values[t];
    return { pathIndex, startYear: p.startYear, ruinAge: p.ruinAge, terminal: values[values.length - 1], minBalance };
  });
  const ruined = rows
    .filter((r) => r.ruinAge !== null)
    .sort((a, b) => a.ruinAge - b.ruinAge || a.minBalance - b.minBalance || a.pathIndex - b.pathIndex);
  const cutoff = quantile(rows.map((r) => r.terminal), q);
  const room = Math.max(0, max - ruined.length);
  const survivors = rows
    .filter((r) => r.ruinAge === null && r.terminal < cutoff)
    .sort((a, b) => a.terminal - b.terminal || a.pathIndex - b.pathIndex)
    .slice(0, room);
  return [...ruined, ...survivors];
}

/** Every ruined path, unsampled, for the V3 rug. Sorted by ruin age, then path index. */
export function failureList(paths) {
  return paths
    .map((p, pathIndex) => ({ pathIndex, startYear: p.startYear, ruinAge: p.ruinAge }))
    .filter((r) => r.ruinAge !== null)
    .sort((a, b) => a.ruinAge - b.ruinAge || a.pathIndex - b.pathIndex);
}
