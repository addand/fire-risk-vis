import { historicalSequences, blockBootstrapSequences } from '../domain/sequences.js';
import { studentTSequences } from '../domain/parametric.js';
import { applyScenario } from '../domain/scenarios.js';
import { recenterReturns } from '../domain/returnAssumptions.js';
import { applyWithholding, withholdingDrag, US_WITHHOLDING_RATE } from '../domain/withholding.js';
import { horizonYears } from './inputs.js';
import { forwardTargets, weightsFromInputs, stockKeys } from './assets.js';
import { marketFor } from './markets.js';

/**
 * Market years under the chosen return assumption (history as is, or
 * re-centred), net of US dividend withholding where the dataset has it.
 * Re-centring works on gross returns, so a forward-looking assumption is a
 * gross return and the withholding still costs what it costs.
 */
export function marketYearsFor(dataset, inputs) {
  const years = inputs.returnMode === 'forward' ? recenterReturns(dataset.years, forwardTargets({ ...inputs, datasetId: dataset.id })) : dataset.years;
  const withheld = dataset.netOfWithholding ? null : marketFor(dataset).withheldYields;
  return withheld && Object.keys(withheld).length ? applyWithholding(years, withheld, US_WITHHOLDING_RATE) : years;
}

/**
 * What US withholding costs on average, per asset, as a fraction of the
 * holding each year (e.g. { usStock: 0.009, usBond: 0.017 }); null when the
 * dataset has no withheld assets. For the method notes.
 */
export function withholdingCost(dataset) {
  const withheld = marketFor(dataset).withheldYields;
  return Object.keys(withheld).length ? { rate: US_WITHHOLDING_RATE, byAsset: withholdingDrag(dataset.years, withheld, US_WITHHOLDING_RATE) } : null;
}

/** The average income yields of the withheld assets: generated years carry them for the overseas income. */
function averageYields(market, datasetId) {
  const fields = Object.values(marketFor(datasetId).withheldYields);
  return Object.fromEntries(fields.map((f) => [f, market.reduce((s, m) => s + (m[f] ?? 0), 0) / market.length]));
}

/**
 * Build the return sequences for a run. Sequences are built once and reused
 * across spending levels so curves and searches use common random numbers.
 */
export function buildSequences(dataset, inputs, scenario = { kind: 'normal' }) {
  const years = horizonYears(inputs);
  const weights = weightsFromInputs(inputs);
  const missing = Object.keys(weights).filter((k) => weights[k] > 0 && dataset.years[0]?.[k] === undefined);
  if (missing.length) throw new Error(`資料 ${dataset.id} 沒有 ${missing.join('、')} 的報酬`);
  const market = marketYearsFor(dataset, inputs);
  let base;
  if (inputs.source === 'mc') {
    base = blockBootstrapSequences(market, years, { n: inputs.mcPaths, blockLength: inputs.blockLength, seed: inputs.seed });
  } else if (inputs.source === 'student') {
    base = studentTSequences(market, years, {
      n: inputs.mcPaths,
      seed: inputs.seed,
      df: inputs.tDf,
      keys: marketFor(inputs).assets.map((a) => a.key).filter((k) => market[0]?.[k] !== undefined),
      extras: averageYields(market, dataset.id),
    });
  } else {
    base = historicalSequences(market, years);
  }
  if (base.length === 0) {
    throw new Error(`資料只有 ${dataset.years.length} 年，不足以模擬 ${years} 年的歷史循環；請改用 Monte Carlo 或縮短規劃年齡`);
  }
  return applyScenario(base, scenario, market, { weights, stockKeys: stockKeys(inputs.datasetId), foreignKeys: marketFor(inputs).foreignKeys });
}
