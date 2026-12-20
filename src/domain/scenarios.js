/**
 * Market scenarios used only for stress tests (V5). Each transforms the
 * return sequences; none changes the main success rate shown in V0–V4.
 *
 * Scenario shapes:
 *  { kind: 'normal' }
 *  { kind: 'replay', fromYear, length, offset? }   force a historical stretch onto the first years (or from year `offset`)
 *  { kind: 'worst', length, offset? } / { kind: 'best', length, offset? }  worst/best window in the data
 *     (for the portfolio's own mix when `weights` are given, otherwise for `stock`)
 *  { kind: 'volatility', factor }          r' = mean + factor * (r - mean) for every stock asset
 *  { kind: 'currency', change, length, offset? }  the home currency rises: assets held in USD lose
 *     `change` (e.g. −0.275) in home-currency terms, spread evenly over `length` years from `offset`
 */
import { realPortfolioReturn } from './portfolio.js';

/**
 * The worst (sign=-1) or best (sign=+1) cumulative real window of `length` years,
 * for a portfolio with `weights` (default: the `stock` asset alone).
 */
export function extremeWindow(marketYears, length, sign, weights = { stock: 1 }) {
  let bestIdx = 0;
  let bestVal = -Infinity;
  for (let i = 0; i + length <= marketYears.length; i++) {
    let g = 1;
    for (let k = 0; k < length; k++) {
      g *= 1 + realPortfolioReturn(marketYears[i + k], weights);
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
 * @param {{weights?:Record<string,number>, stockKeys?:string[], foreignKeys?:string[]}} [opts] the
 *   portfolio mix (for the best/worst window), which assets are stocks (volatility) and which are
 *   held in a foreign currency (currency)
 */
export function applyScenario(sequences, scenario, marketYears, { weights = { stock: 1 }, stockKeys = ['stock'], foreignKeys = [] } = {}) {
  switch (scenario.kind) {
    case 'normal':
      return sequences;
    case 'replay': {
      const start = marketYears.findIndex((m) => m.year === scenario.fromYear);
      if (start < 0) throw new Error(`year ${scenario.fromYear} not in data`);
      return overlay(sequences, marketYears.slice(start, start + scenario.length), scenario.offset ?? 0);
    }
    case 'worst':
      return overlay(sequences, extremeWindow(marketYears, scenario.length, -1, weights), scenario.offset ?? 0);
    case 'best':
      return overlay(sequences, extremeWindow(marketYears, scenario.length, +1, weights), scenario.offset ?? 0);
    case 'volatility': {
      const keys = stockKeys.filter((k) => marketYears[0]?.[k] !== undefined);
      const mean = Object.fromEntries(keys.map((k) => [k, marketYears.reduce((s, m) => s + m[k], 0) / marketYears.length]));
      return sequences.map((s) => ({
        startYear: s.startYear,
        years: s.years.map((m) => {
          const out = { ...m };
          // a stock can't lose more than everything
          for (const k of keys) out[k] = Math.max(-0.99, mean[k] + scenario.factor * (m[k] - mean[k]));
          return out;
        }),
      }));
    }
    case 'currency': {
      const per = (1 + scenario.change) ** (1 / scenario.length) - 1;
      const from = scenario.offset ?? 0;
      return sequences.map((s) => ({
        startYear: s.startYear,
        years: s.years.map((m, t) => {
          if (t < from || t >= from + scenario.length) return m;
          const out = { ...m };
          for (const k of foreignKeys) if (m[k] !== undefined) out[k] = (1 + m[k]) * (1 + per) - 1;
          return out;
        }),
      }));
    }
    default:
      throw new Error(`unknown scenario ${scenario.kind}`);
  }
}
