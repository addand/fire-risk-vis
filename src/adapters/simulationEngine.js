/**
 * Pure, serializable simulation computation engine.
 * Can run either inside a Web Worker (browser) or directly on the caller thread
 * (Vitest / Node / fallback), with zero DOM or function references in outputs.
 */
import {
  taiwanBenefits,
  cashflowTable,
  buildSequences,
  runSimulation,
  flexComparison,
  findMaxWithdrawal,
  withdrawalCurve,
  curveRange,
  compareScenarios,
  scenariosFor,
  whatIfs,
  feasibilityGrid,
  sensitivity,
  sequenceExperiments,
  findRequiredSaving,
  compareAllocations,
  compareForwardSources,
  savingMilestones,
  savingLevers,
} from '../application/index.js';

/**
 * Step 1 computation: core simulation report, max withdrawal, withdrawal curve,
 * required monthly saving, comparison return mode, alternative MC method, and
 * stress scenarios. Returns plain structured-cloneable data.
 */
export function computeMainData(dataset, inputs) {
  const sequences = buildSequences(dataset, inputs);
  const report = runSimulation(dataset, inputs, sequences);
  const basis = report.basis;
  const maxW = findMaxWithdrawal(dataset, inputs, inputs.target, { sequences, basis });
  const range = curveRange([inputs.spending / basis, maxW.rate]);
  const curve = withdrawalCurve(dataset, inputs, { sequences, basis, ...range });
  const hasIncome = report.incomeAge !== null;
  const noIncomeCurve = hasIncome
    ? withdrawalCurve(dataset, inputs, { sequences, basis, withoutIncome: true, ...range })
    : null;
  const required = findRequiredSaving(dataset, inputs, inputs.target, { sequences });

  // the same question under the other return assumption (history as is vs forward-looking)
  const otherMode = inputs.returnMode === 'forward' ? 'historical' : 'forward';
  const otherInputs = { ...inputs, returnMode: otherMode };
  const otherSequences = buildSequences(dataset, otherInputs);
  const otherReport = runSimulation(dataset, otherInputs, otherSequences);
  const otherMaxW = findMaxWithdrawal(dataset, otherInputs, inputs.target, {
    sequences: otherSequences,
    basis: otherReport.basis,
  });
  const otherRequired = findRequiredSaving(dataset, otherInputs, inputs.target, {
    sequences: otherSequences,
  });

  const benefits = dataset.id === 'tw' ? taiwanBenefits(inputs) : null;
  const flexAlt = inputs.flexEnabled ? null : flexComparison(inputs, sequences);

  // the same plan under the other way of making paths: block bootstrap vs Student-t
  const altSource = inputs.source === 'student' ? 'mc' : 'student';
  const altInputs = { ...inputs, source: altSource };
  const altSequences = buildSequences(dataset, altInputs);
  const methodAlt = {
    source: altSource,
    successRate: runSimulation(dataset, altInputs, altSequences).successRate,
    required: findRequiredSaving(dataset, altInputs, inputs.target, { sequences: altSequences }),
  };

  const cashflow = cashflowTable(inputs);
  const scenarios = compareScenarios(dataset, inputs, scenariosFor(dataset.id, inputs));

  return {
    report,
    basis,
    maxW,
    curve,
    noIncomeCurve,
    required,
    otherReport,
    otherMaxW,
    otherRequired,
    benefits,
    flexAlt,
    methodAlt,
    cashflow,
    scenarios,
  };
}

/**
 * Step 2 computation: savings levers/milestones/allocations, forward sources,
 * one-click what-ifs, feasibility contour grid, sensitivity tornado, and
 * sequence-of-returns order experiments. Returns plain structured-cloneable data.
 */
export function computeExploreData(dataset, inputs, meta) {
  const safely = (name, fn) => {
    try {
      return fn();
    } catch (err) {
      console.error(`${name} failed`, err);
      return null;
    }
  };

  const savingActive = inputs.currentAge < inputs.retireAge;
  const sequences = savingActive ? buildSequences(dataset, inputs) : null;
  const alloc = savingActive
    ? safely('allocation', () => compareAllocations(dataset, inputs, inputs.target, { sequences }))
    : null;
  const milestones = savingActive
    ? safely('milestones', () =>
        savingMilestones(dataset, inputs, inputs.target, { bands: meta.accumBands }),
      )
    : null;
  const levers = savingActive
    ? safely('levers', () =>
        savingLevers(dataset, inputs, inputs.target, {
          sequences,
          base: { monthly: meta.required ?? 0 },
          best: alloc?.best ?? null,
        }),
      )
    : null;

  return {
    alloc,
    milestones,
    levers,
    forwardSources: safely('forwardSources', () =>
      compareForwardSources(dataset, inputs, inputs.target),
    ),
    whatIfs: safely('whatIfs', () => whatIfs(dataset, inputs)),
    feasibility: safely('feasibility', () =>
      feasibilityGrid(dataset, inputs, { include: [meta.maxSpending] }),
    ),
    tornado: safely('tornado', () => sensitivity(dataset, inputs)),
    experiment: safely('experiment', () =>
      sequenceExperiments(dataset, inputs, { basis: meta.basis }),
    ),
  };
}
