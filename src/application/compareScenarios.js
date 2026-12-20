import { simulateAll, retireIndex, startAgeOf } from '../domain/simulate.js';
import { successRate, terminalSummary } from '../domain/statistics.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';
import { marketFor, US_SCENARIOS, TW_SCENARIOS } from './markets.js';

export { US_SCENARIOS, TW_SCENARIOS };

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
  const market = marketFor(datasetId).scenarios;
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
