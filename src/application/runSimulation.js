import { simulateAll } from '../domain/simulate.js';
import {
  successRate,
  balanceBands,
  failureCurve,
  failureBefore,
  tailPaths,
  failureList,
  medianRuinAge,
  earliestRuinAge,
  terminalSummary,
  wilsonInterval,
} from '../domain/statistics.js';
import { planFromInputs, firstIncomeAge } from './inputs.js';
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
    failureBeforeCheckAge: failureBefore(paths, inputs.checkAge ?? endAge + 1),
    tail,
    failures: failureList(paths),
    worstPathIndex,
    // same first-10-year annualized real portfolio return that V6 plots (computed in domain/simulate.js)
    worstFirstDecadeReturn: worstPathIndex === null ? null : paths[worstPathIndex].earlyReturn,
    medianRuinAge: medianRuinAge(paths),
    earliestRuinAge: earliestRuinAge(paths),
    terminal: terminalSummary(paths, inputs.display ?? 'real'),
    incomeAge,
    failedBeforeIncomeShare:
      incomeAge === null || failed.length === 0
        ? null
        : failed.filter((p) => p.ruinAge < incomeAge).length / failed.length,
  };
}
