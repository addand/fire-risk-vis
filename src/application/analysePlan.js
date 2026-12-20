import { taiwanBenefits } from './inputs.js';
import { buildSequences } from './buildSequences.js';
import { runSimulation, flexComparison } from './runSimulation.js';
import { findMaxWithdrawal } from './findMaxWithdrawal.js';
import { withdrawalCurve, curveRange } from './withdrawalCurve.js';
import { compareScenarios, scenariosFor } from './compareScenarios.js';
import { cashflowTable } from './cashflowTable.js';
import { whatIfs, feasibilityGrid, sensitivity, sequenceExperiments } from './explore.js';
import { findRequiredSaving, compareAllocations, compareForwardSources, savingMilestones, savingLevers } from './savingsPlan.js';
import { marketFor } from './markets.js';

/**
 * The two use cases the page runs on every change. Both are pure and return
 * plain structured-cloneable data, so they run the same inside a Web Worker
 * or on the caller's thread (tests, Node, fallback).
 *
 *   analysePlan  → everything the main charts need (step 1)
 *   explorePlan  → the slower what-ifs, grids and saving plan (step 2)
 */

/**
 * Run `fn`, log and return null if it throws: one failing extra must not take
 * the rest of the page down.
 */
export function safely(name, fn) {
  try {
    return fn();
  } catch (err) {
    console.error(`${name} failed`, err);
    return null;
  }
}

// Building sequences is the costly part; step 2 asks again for the same inputs
// step 1 just used. A one-entry cache (per worker) answers that repeat.
let lastKey = null;
let lastDataset = null;
let lastSequences = null;
function sequencesFor(dataset, inputs) {
  const key = JSON.stringify(inputs);
  if (dataset === lastDataset && key === lastKey) return lastSequences;
  lastSequences = buildSequences(dataset, inputs);
  lastDataset = dataset;
  lastKey = key;
  return lastSequences;
}

/** The plan under other inputs (e.g. the other return assumption): report, required saving and, if asked, the max withdrawal. */
function evaluate(dataset, inputs, target, { maxWithdrawal = false } = {}) {
  const sequences = buildSequences(dataset, inputs);
  const report = runSimulation(dataset, inputs, sequences);
  return {
    report,
    maxW: maxWithdrawal ? findMaxWithdrawal(dataset, inputs, target, { sequences, basis: report.basis }) : null,
    required: findRequiredSaving(dataset, inputs, target, { sequences }),
  };
}

/**
 * Step 1: core simulation report, max withdrawal, withdrawal curve, required
 * monthly saving, the same plan under the other return assumption and under
 * the other way of making paths, cash flows and stress scenarios.
 */
export function analysePlan(dataset, inputs) {
  const target = inputs.target;
  const sequences = sequencesFor(dataset, inputs);
  const report = runSimulation(dataset, inputs, sequences);
  const basis = report.basis;
  const maxW = findMaxWithdrawal(dataset, inputs, target, { sequences, basis });
  const range = curveRange([inputs.spending / basis, maxW.rate]);
  const curve = withdrawalCurve(dataset, inputs, { sequences, basis, ...range });
  const noIncomeCurve = report.incomeAge !== null
    ? withdrawalCurve(dataset, inputs, { sequences, basis, withoutIncome: true, ...range })
    : null;
  const required = findRequiredSaving(dataset, inputs, target, { sequences });

  // the same question under the other return assumption (history as is vs forward-looking)
  const other = evaluate(dataset, { ...inputs, returnMode: inputs.returnMode === 'forward' ? 'historical' : 'forward' }, target, { maxWithdrawal: true });

  // the same plan under the other way of making paths: block bootstrap vs Student-t
  const altSource = inputs.source === 'student' ? 'mc' : 'student';
  const alt = evaluate(dataset, { ...inputs, source: altSource }, target);

  return {
    report,
    basis,
    maxW,
    curve,
    noIncomeCurve,
    required,
    otherReport: other.report,
    otherMaxW: other.maxW,
    otherRequired: other.required,
    benefits: marketFor(dataset).taiwanRules ? taiwanBenefits(inputs) : null,
    flexAlt: inputs.flexEnabled ? null : flexComparison(inputs, sequences),
    methodAlt: { source: altSource, successRate: alt.report.successRate, required: alt.required },
    cashflow: cashflowTable(inputs),
    scenarios: compareScenarios(dataset, inputs, scenariosFor(dataset.id, inputs)),
  };
}

/**
 * Step 2: saving plan (mixes, milestones, levers), forward sources, one-click
 * what-ifs, the feasibility grid, the sensitivity tornado and the order
 * experiment. `meta` carries what step 1 found (basis, max spending, required
 * saving, the balance bands up to retirement).
 */
export function explorePlan(dataset, inputs, meta) {
  const target = inputs.target;
  const saving = inputs.currentAge < inputs.retireAge;
  const sequences = saving ? sequencesFor(dataset, inputs) : null;
  const alloc = saving ? safely('allocation', () => compareAllocations(dataset, inputs, target, { sequences })) : null;
  return {
    alloc,
    milestones: saving ? safely('milestones', () => savingMilestones(dataset, inputs, target, { bands: meta.accumBands })) : null,
    levers: saving
      ? safely('levers', () => savingLevers(dataset, inputs, target, { sequences, base: { monthly: meta.required ?? 0 }, best: alloc?.best ?? null }))
      : null,
    forwardSources: safely('forwardSources', () => compareForwardSources(dataset, inputs, target)),
    whatIfs: safely('whatIfs', () => whatIfs(dataset, inputs, { baseSequences: sequencesFor(dataset, inputs) })),
    feasibility: safely('feasibility', () => feasibilityGrid(dataset, inputs, { include: [meta.maxSpending] })),
    tornado: safely('tornado', () => sensitivity(dataset, inputs)),
    experiment: safely('experiment', () => sequenceExperiments(dataset, inputs, { basis: meta.basis })),
  };
}
