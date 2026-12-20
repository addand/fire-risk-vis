/**
 * Market scenarios used only for stress tests (V5). Each transforms the
 * return sequences; none changes the main success rate shown in V0–V4.
 *
 * Scenario shapes:
 *  { kind: 'normal' }
 *  { kind: 'replay', fromYear, length, offset? }   force a historical stretch onto the first years (or from year `offset`)
 *  { kind: 'worst', length, offset? } / { kind: 'best', length, offset? }  worst/best stock window in the data
 *  { kind: 'volatility', factor }          r' = mean + factor * (r - mean) for stocks
 */

/** Index of the worst (sign=-1) or best (sign=+1) cumulative stock window. */
export function extremeWindow(marketYears, length, sign) {
  let bestIdx = 0;
  let bestVal = -Infinity;
  for (let i = 0; i + length <= marketYears.length; i++) {
    let g = 1;
    for (let k = 0; k < length; k++) {
      const m = marketYears[i + k];
      g *= (1 + m.stock) / (1 + m.inflation);
    }
    const v = sign * g;
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  return marketYears.slice(bestIdx, bestIdx + length);
}

function overlay(sequences, stretch, offset = 0) {
  return sequences.map((s) => ({
    startYear: s.startYear,
    years: [...s.years.slice(0, offset), ...stretch, ...s.years.slice(offset + stretch.length)],
  }));
}

/**
 * @param {Array<{startYear:number|null, years:object[]}>} sequences
 * @param {object} scenario
 * @param {object[]} marketYears full dataset, needed for replay/extreme windows
 */
export function applyScenario(sequences, scenario, marketYears) {
  switch (scenario.kind) {
    case 'normal':
      return sequences;
    case 'replay': {
      const start = marketYears.findIndex((m) => m.year === scenario.fromYear);
      if (start < 0) throw new Error(`year ${scenario.fromYear} not in data`);
      return overlay(sequences, marketYears.slice(start, start + scenario.length), scenario.offset ?? 0);
    }
    case 'worst':
      return overlay(sequences, extremeWindow(marketYears, scenario.length, -1), scenario.offset ?? 0);
    case 'best':
      return overlay(sequences, extremeWindow(marketYears, scenario.length, +1), scenario.offset ?? 0);
    case 'volatility': {
      const mean = marketYears.reduce((s, m) => s + m.stock, 0) / marketYears.length;
      return sequences.map((s) => ({
        startYear: s.startYear,
        // a stock can't lose more than everything
        years: s.years.map((m) => ({ ...m, stock: Math.max(-0.99, mean + scenario.factor * (m.stock - mean)) })),
      }));
    }
    default:
      throw new Error(`unknown scenario ${scenario.kind}`);
  }
}
