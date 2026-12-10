import { historicalSequences, blockBootstrapSequences } from '../domain/sequences.js';
import { applyScenario } from '../domain/scenarios.js';

/**
 * Build the return sequences for a run. Sequences are built once and reused
 * across spending levels so curves and searches use common random numbers.
 */
export function buildSequences(dataset, inputs, scenario = { kind: 'normal' }) {
  const base =
    inputs.source === 'mc'
      ? blockBootstrapSequences(dataset.years, inputs.years, {
          n: inputs.mcPaths,
          blockLength: inputs.blockLength,
          seed: inputs.seed,
        })
      : historicalSequences(dataset.years, inputs.years);
  if (base.length === 0) {
    throw new Error(`資料只有 ${dataset.years.length} 年，不足以模擬 ${inputs.years} 年的歷史循環`);
  }
  return applyScenario(base, scenario, dataset.years);
}
