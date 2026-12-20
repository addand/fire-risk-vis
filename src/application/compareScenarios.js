import { simulateAll, retireIndex, startAgeOf } from '../domain/simulate.js';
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
  { id: 'both2022', label: '股債雙殺：2022 重演', scenario: { kind: 'replay', fromYear: 2022, length: 1 } },
  { id: 'late2008', label: '75 歲遇到 2008 金融海嘯', scenario: { kind: 'replay', fromYear: 2008, length: 1, atAge: 75 } },
  { id: 'boom', label: '暴漲：歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：股票波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

/** Taiwan stress scenarios anchored on Taiwan's own market history. */
export const TW_SCENARIOS = Object.freeze([
  { id: 'normal', label: '一般', scenario: { kind: 'normal' } },
  { id: 'crash1990', label: '股市泡沫破裂：1990 重演', scenario: { kind: 'replay', fromYear: 1990, length: 1 } },
  { id: 'crash2000', label: '網路泡沫：2000 重演', scenario: { kind: 'replay', fromYear: 2000, length: 1 } },
  { id: 'crash2008', label: '金融海嘯：2008 重演', scenario: { kind: 'replay', fromYear: 2008, length: 1 } },
  { id: 'both2022', label: '股債雙殺：2022 重演', scenario: { kind: 'replay', fromYear: 2022, length: 1 } },
  // a Taiwan investor's own risk: from Dec 1985 to Dec 1987 NTD per USD fell from 39.85 to 28.91
  // (−27.5%), so US assets lost that much in NTD on top of their own return. Only the currency
  // move is applied: replaying the whole of 1986–87 would also replay Taiwan's stock boom.
  { id: 'ntd1986', label: '新台幣大升值：1986–87 匯率', scenario: { kind: 'currency', change: -0.275, length: 2 } },
  { id: 'late2008', label: '75 歲遇到 2008 金融海嘯', scenario: { kind: 'replay', fromYear: 2008, length: 1, atAge: 75 } },
  { id: 'boom', label: '暴漲：你的組合歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：美股與台股波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

/**
 * Spending-side scenarios for the old-age uplift (醫療＋長照). They change the
 * plan, not the market, and only apply when the uplift is on.
 */
export const UPLIFT_SCENARIOS = Object.freeze([
  {
    id: 'upliftEarly',
    label: '老年加成提早 5 年',
    scenario: { kind: 'normal' },
    patch: (inp) => ({ uplift1Age: inp.uplift1Age - 5, uplift2Age: inp.uplift2Age - 5, ltcAge: inp.ltcAge - 5 }),
  },
  {
    id: 'medInflation',
    label: '醫療通膨：醫療與長照每年多漲 2%',
    scenario: { kind: 'normal' },
    patch: (inp) => ({ upliftGrowthPct: (inp.upliftGrowthPct ?? 0) + 2 }),
  },
]);

export function scenariosFor(datasetId, inputs = {}) {
  const market = datasetId === 'tw' ? TW_SCENARIOS : US_SCENARIOS;
  return inputs.upliftEnabled ? [...market, ...UPLIFT_SCENARIOS] : market;
}

/** Use case: terminal balance point + interval and success rate per scenario. */
export function compareScenarios(dataset, inputs, scenarios = US_SCENARIOS) {
  const normal = buildSequences(dataset, inputs);
  const basePlan = planFromInputs(inputs);
  const horizon = basePlan.years;
  const R = retireIndex(basePlan);
  const placed = scenarios
    .map((s) => {
      // a historical stretch lands on the first retirement years, where it hurts most
      if (s.scenario.atAge === undefined) {
        return ['replay', 'best', 'worst', 'currency'].includes(s.scenario.kind) ? { ...s, scenario: { offset: R, ...s.scenario } } : s;
      }
      const offset = s.scenario.atAge - startAgeOf(basePlan);
      // a crash "at 75" only makes sense if 75 falls inside the plan
      if (offset < 0 || offset >= horizon) return null;
      return { ...s, scenario: { ...s.scenario, offset } };
    })
    .filter(Boolean);
  return placed.map(({ id, label, scenario, patch }) => {
    const plan = planFromInputs(patch ? { ...inputs, ...patch(inputs) } : inputs);
    const sequences = scenario.kind === 'normal' ? normal : buildSequences(dataset, inputs, scenario);
    const paths = simulateAll(plan, sequences);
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
