import { simulateAll } from '../domain/simulate.js';
import {
  successRate,
  balanceBands,
  failureCurve,
  failureBy,
  tailPaths,
  failureList,
  medianRuinAge,
  earliestRuinAge,
  terminalSummary,
  wilsonInterval,
} from '../domain/statistics.js';
import { planFromInputs, firstIncomeAge } from './inputs.js';
import { survival, ageWhenSurvivalBelow } from '../domain/lifeTable.js';
import { buildSequences } from './buildSequences.js';

/**
 * Use case: run the full simulation for the current inputs and summarise it.
 * Returns plain data (a report) that presenters turn into view models.
 */
export function runSimulation(dataset, inputs, sequences = buildSequences(dataset, inputs)) {
  const plan = planFromInputs(inputs);
  const paths = simulateAll(plan, sequences);
  const success = successRate(paths);
  const endAge = plan.retireAge + plan.years;
  const incomeAge = firstIncomeAge(plan);
  const failed = paths.filter((p) => p.ruinAge !== null);
  const tail = tailPaths(paths, { field: inputs.display ?? 'real' });
  const worstPathIndex = tail[0]?.pathIndex ?? null;
  return {
    plan,
    paths,
    pathCount: paths.length,
    successRate: success,
    successInterval:
      inputs.source === 'mc'
        ? wilsonInterval(Math.round(success * paths.length), paths.length)
        : null,
    bands: balanceBands(paths, plan.retireAge, inputs.display ?? 'real'),
    failureCurve: failureCurve(paths, plan.retireAge, plan.years),
    failureByCheckAge: failureBy(paths, inputs.checkAge ?? endAge),
    tail,
    failures: failureList(paths),
    worstPathIndex,
    // same first-10-year annualized real portfolio return that V6 plots (computed in domain/simulate.js)
    worstFirstDecadeReturn: worstPathIndex === null ? null : paths[worstPathIndex].earlyReturn,
    medianRuinAge: medianRuinAge(paths),
    earliestRuinAge: earliestRuinAge(paths),
    terminal: terminalSummary(paths, inputs.display ?? 'real'),
    incomeAge,
    longevity: inputs.datasetId === 'tw' ? longevityStats(paths, plan, inputs.sex) : null,
    failedBeforeIncomeShare:
      incomeAge === null || failed.length === 0
        ? null
        : failed.filter((p) => p.ruinAge < incomeAge).length / failed.length,
  };
}

/**
 * Money-before-life risk with Taiwan's 114 life table: a path that runs out at
 * age a only matters if the retiree is still alive at a, so each ruined path
 * is weighted by P(alive at a | alive at retirement).
 */
export function longevityStats(paths, plan, sex) {
  const from = plan.retireAge;
  const n = paths.length;
  const weightAt = (a) => survival(sex, from, a);
  const curve = [];
  for (let t = 0; t <= plan.years; t++) {
    const age = from + t;
    let w = 0;
    for (const p of paths) if (p.ruinAge !== null && p.ruinAge <= age) w += weightAt(p.ruinAge);
    curve.push({ age, share: w / n, alive: weightAt(age) });
  }
  return {
    sex,
    outliveShare: curve.at(-1).share,
    curve,
    age5: ageWhenSurvivalBelow(sex, from, 0.05),
    aliveAtEnd: weightAt(from + plan.years),
  };
}
