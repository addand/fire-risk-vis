import { simulateAll, successRateOf, needsByYear, FLEX_LAST_YEARS, startAgeOf, retireIndex } from '../domain/simulate.js';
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
  quantile,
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
  const startAge = startAgeOf(plan);
  const R = retireIndex(plan);
  const endAge = startAge + plan.years;
  const incomeAge = firstIncomeAge(plan);
  const failed = paths.filter((p) => p.ruinAge !== null);
  const tail = tailPaths(paths, { field: inputs.display ?? 'real' });
  const worstPathIndex = tail[0]?.pathIndex ?? null;
  const firstWithdrawal = needsByYear(plan)[R] ?? 0;
  const retireBalance = balanceAt(paths, R);
  // what a spending rate is measured against: today's savings when the plan starts at
  // retirement, otherwise the median balance on the retirement day
  const basis = R === 0 ? plan.savings : retireBalance.p50;
  return {
    plan,
    paths,
    startAge,
    retireIndex: R,
    accumulating: R > 0,
    retireBalance,
    basis,
    // what leaves the portfolio in the first retirement year (spending + premiums + uplift + tax − income), not the base spending
    firstWithdrawal,
    firstWithdrawalRate: basis > 0 ? firstWithdrawal / basis : 0,
    pathCount: paths.length,
    successRate: success,
    successInterval:
      inputs.source === 'mc'
        ? wilsonInterval(Math.round(success * paths.length), paths.length)
        : null,
    bands: balanceBands(paths, startAge, inputs.display ?? 'real'),
    // ruin only happens after retirement, so V3 starts on the retirement day
    failureCurve: failureCurve(paths, plan.retireAge, plan.years - R),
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
    flex: plan.flex ? flexStats(paths, plan) : null,
    failedBeforeIncomeShare:
      incomeAge === null || failed.length === 0
        ? null
        : failed.filter((p) => p.ruinAge < incomeAge).length / failed.length,
  };
}

/** Real balance quantiles on the retirement day (index R). */
export function balanceAt(paths, R) {
  const v = paths.map((p) => p.real[R]);
  return { p10: quantile(v, 0.1), p25: quantile(v, 0.25), p50: quantile(v, 0.5), p75: quantile(v, 0.75), p90: quantile(v, 0.9) };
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
  const end = startAgeOf(plan) + plan.years;
  for (let t = 0; from + t <= end; t++) {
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
    aliveAtEnd: weightAt(end),
  };
}

/**
 * Flexible spending: how many paths ever had to cut, from what age, and for
 * how many years. Answers "will I have to tighten, by how much and when?".
 */
export function flexStats(paths, plan) {
  const cut = paths.filter((p) => p.cutYears > 0);
  const ages = cut.map((p) => p.firstCutAge).sort((a, b) => a - b);
  const years = cut.map((p) => p.cutYears).sort((a, b) => a - b);
  const mid = (arr) => (arr.length ? arr[Math.floor((arr.length - 1) / 2)] : null);
  // share of all paths on reduced spending at each age (V7)
  const R = retireIndex(plan);
  const counts = new Array(plan.years - R).fill(0);
  for (const p of cut) p.cuts?.forEach((c, t) => { if (t >= R) counts[t - R] += c; });
  return {
    trigger: plan.flex.trigger,
    cut: plan.flex.cut,
    cutShare: cut.length / paths.length,
    medianFirstCutAge: mid(ages),
    medianCutYears: mid(years),
    // base spending given up in a year on reduced spending (today's money, before tax)
    cutAmount: plan.spending * plan.flex.cut,
    lastCutAge: startAgeOf(plan) + plan.years - FLEX_LAST_YEARS - 1,
    byAge: counts.map((c, t) => ({ age: plan.retireAge + t, share: paths.length ? c / paths.length : 0 })),
  };
}

/** Success rate of the same plan with flexible spending switched on (for the headline's what-if line). */
export function flexComparison(inputs, sequences) {
  return { successRate: successRateOf(planFromInputs({ ...inputs, flexEnabled: true }), sequences) };
}
