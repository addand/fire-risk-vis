import { historicalSequences, blockBootstrapSequences } from '../domain/sequences.js';
import { applyScenario } from '../domain/scenarios.js';
import { recenterReturns } from '../domain/returnAssumptions.js';
import { horizonYears } from './inputs.js';

/** Market years under the chosen return assumption (history as is, or re-centred). */
export function marketYearsFor(dataset, inputs) {
  if (inputs.returnMode !== 'forward') return dataset.years;
  return recenterReturns(dataset.years, {
    stock: inputs.fwdStockPct / 100,
    bond: inputs.fwdBondPct / 100,
    cash: inputs.fwdCashPct / 100,
  });
}

/**
 * Build the return sequences for a run. Sequences are built once and reused
 * across spending levels so curves and searches use common random numbers.
 */
export function buildSequences(dataset, inputs, scenario = { kind: 'normal' }) {
  const years = horizonYears(inputs);
  const market = marketYearsFor(dataset, inputs);
  const base =
    inputs.source === 'mc'
      ? blockBootstrapSequences(market, years, {
          n: inputs.mcPaths,
          blockLength: inputs.blockLength,
          seed: inputs.seed,
        })
      : historicalSequences(market, years);
  if (base.length === 0) {
    throw new Error(`資料只有 ${dataset.years.length} 年，不足以模擬 ${years} 年的歷史循環；請改用 Monte Carlo 或縮短規劃年齡`);
  }
  return applyScenario(base, scenario, market);
}
