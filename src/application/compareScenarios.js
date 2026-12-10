import { simulateAll } from '../domain/simulate.js';
import { successRate, terminalSummary } from '../domain/statistics.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';

/** Stress-test scenarios (V5). Anchored on historical events, not invented numbers. */
export const US_SCENARIOS = Object.freeze([
  { id: 'normal', label: '一般', scenario: { kind: 'normal' } },
  { id: 'crash1929', label: '股災：1929–31 重演', scenario: { kind: 'replay', fromYear: 1929, length: 3 } },
  { id: 'stag1973', label: '停滯性通膨：1973–74 重演', scenario: { kind: 'replay', fromYear: 1973, length: 2 } },
  { id: 'crash2000', label: '網路泡沫：2000–02 重演', scenario: { kind: 'replay', fromYear: 2000, length: 3 } },
  { id: 'crash2008', label: '金融海嘯：2008 重演', scenario: { kind: 'replay', fromYear: 2008, length: 1 } },
  { id: 'boom', label: '暴漲：歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：股票波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

/** Taiwan stress scenarios anchored on Taiwan's own market history. */
export const TW_SCENARIOS = Object.freeze([
  { id: 'normal', label: '一般', scenario: { kind: 'normal' } },
  { id: 'crash1990', label: '股市泡沫破裂：1990 重演', scenario: { kind: 'replay', fromYear: 1990, length: 1 } },
  { id: 'crash2000', label: '網路泡沫：2000 重演', scenario: { kind: 'replay', fromYear: 2000, length: 1 } },
  { id: 'crash2008', label: '金融海嘯：2008 重演', scenario: { kind: 'replay', fromYear: 2008, length: 1 } },
  { id: 'boom', label: '暴漲：歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：股票波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

export function scenariosFor(datasetId) {
  return datasetId === 'tw' ? TW_SCENARIOS : US_SCENARIOS;
}

/** Use case: terminal balance point + interval and success rate per scenario. */
export function compareScenarios(dataset, inputs, scenarios = US_SCENARIOS) {
  const plan = planFromInputs(inputs);
  return scenarios.map(({ id, label, scenario }) => {
    const paths = simulateAll(plan, buildSequences(dataset, inputs, scenario));
    const failed = paths.filter((p) => p.ruinAge !== null).length / paths.length;
    return {
      id,
      label,
      successRate: successRate(paths),
      failedShare: failed,
      terminal: terminalSummary(paths, inputs.display ?? 'real'),
    };
  });
}
