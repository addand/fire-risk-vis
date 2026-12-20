import {
  INITIAL_INPUTS,
  TAIWAN_OVERRIDES,
  US_OVERRIDES,
  sanitizeInputs,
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
import { RISK_PROFILES } from '../domain/riskProfiles.js';
import { presentSummary, naturalFrequencySentence } from './presenters/summaryPresenter.js';
import { currencyFormatter, compactMoney } from './presenters/format.js';
import { chartTitles, sequenceHint } from './presenters/chartTitles.js';
import {
  fanChartVM,
  tailLensVM,
  failureCurveVM,
  withdrawalCurveVM,
  scenarioVM,
  sequenceRiskVM,
  cashflowVM,
} from './presenters/chartViewModels.js';
import { presentWhatIfs, feasibilityVM, tornadoVM, experimentVM } from './presenters/explorePresenter.js';
import { savingsPlanVM, savingsExploreVM, forwardSourcesVM } from './presenters/savingsPresenter.js';

/**
 * A link from before the saving years (`save` without `cur`) meant the money on the
 * retirement day: such a plan starts at retirement and saves nothing.
 */
function resolveOldLink(patch, merged) {
  if (!patch.startAtRetirement) return merged;
  const out = { ...merged, currentAge: merged.retireAge, monthlySave: 0 };
  delete out.startAtRetirement;
  return out;
}

/**
 * Controller: owns the current inputs, calls the use cases and publishes
 * one view model for all views. The UI only calls `update(patch)` and
 * renders what `subscribe` hands it.
 */
export function createController(repository, initial = {}) {
  // a link that names the other dataset starts from that dataset's defaults
  // (e.g. #data=us must not carry the Taiwan persona's 勞保, 國保 and 健保)
  const switched = initial.datasetId && initial.datasetId !== INITIAL_INPUTS.datasetId;
  const base = switched ? { ...INITIAL_INPUTS, ...(initial.datasetId === 'tw' ? TAIWAN_OVERRIDES : US_OVERRIDES) } : INITIAL_INPUTS;
  let inputs = sanitizeInputs(resolveOldLink(initial, { ...base, ...initial }), base);
  const listeners = new Set();

  async function compute() {
    // one snapshot for the whole run: an update while the data loads must not
    // mix the old dataset with the new inputs
    const inputs = current();
    const dataset = await repository.load(inputs.datasetId);
    const money = currencyFormatter(dataset.currency);
    const sequences = buildSequences(dataset, inputs);
    const report = runSimulation(dataset, inputs, sequences);
    const basis = report.basis;
    const maxW = findMaxWithdrawal(dataset, inputs, inputs.target, { sequences, basis });
    const range = curveRange([inputs.spending / basis, maxW.rate]);
    const curve = withdrawalCurve(dataset, inputs, { sequences, basis, ...range });
    const hasIncome = report.incomeAge !== null;
    const noIncomeCurve = hasIncome ? withdrawalCurve(dataset, inputs, { sequences, basis, withoutIncome: true, ...range }) : null;
    const required = findRequiredSaving(dataset, inputs, inputs.target, { sequences });
    // the same question under the other return assumption (history as is vs forward-looking)
    const otherMode = inputs.returnMode === 'forward' ? 'historical' : 'forward';
    const otherInputs = { ...inputs, returnMode: otherMode };
    const otherSequences = buildSequences(dataset, otherInputs);
    const otherReport = runSimulation(dataset, otherInputs, otherSequences);
    const otherMaxW = findMaxWithdrawal(dataset, otherInputs, inputs.target, { sequences: otherSequences, basis: otherReport.basis });
    const otherRequired = findRequiredSaving(dataset, otherInputs, inputs.target, { sequences: otherSequences });
    const uplift = inputs.upliftEnabled
      ? [
          { age: inputs.uplift1Age, pct: inputs.uplift1Pct },
          { age: inputs.uplift2Age, pct: inputs.uplift2Pct },
        ].sort((a, b) => a.age - b.age)
      : null;
    const benefits = dataset.id === 'tw' ? taiwanBenefits(inputs) : null;
    const flexAlt = inputs.flexEnabled ? null : flexComparison(inputs, sequences);
    // the same plan under the other way of making paths: block bootstrap is the main method,
    // the Student-t its comparison (and the other way round when the t is chosen)
    const altSource = inputs.source === 'student' ? 'mc' : 'student';
    const altInputs = { ...inputs, source: altSource };
    const altSequences = buildSequences(dataset, altInputs);
    const methodAlt = {
      source: altSource,
      successRate: runSimulation(dataset, altInputs, altSequences).successRate,
      required: findRequiredSaving(dataset, altInputs, inputs.target, { sequences: altSequences }),
    };

    const vm = {
      inputs,
      dataset: { id: dataset.id, name: dataset.name, currency: dataset.currency, firstYear: dataset.firstYear, lastYear: dataset.lastYear, source: dataset.source },
      money,
      compact: compactMoney(dataset.currency),
      benefits,
      summary: presentSummary({ report, maxWithdrawal: maxW, inputs, dataset, money, otherMaxW, otherReport, flexAlt, required, otherRequired, methodAlt }),
      savings: savingsPlanVM({ report, required, inputs, money }),
      fan: fanChartVM(report, { checkAge: inputs.checkAge, uplift, money, display: inputs.display }),
      tail: tailLensVM(report, { display: inputs.display, money }),
      failure: failureCurveVM(report, {
        target: inputs.target,
        checkAge: inputs.checkAge,
        source: inputs.source,
        sentence: naturalFrequencySentence(report, inputs),
        longevity: report.longevity,
      }),
      cashflow: cashflowVM(cashflowTable(inputs), { money, compact: compactMoney(dataset.currency), flex: report.flex }),
      curve: withdrawalCurveVM(curve, {
        target: inputs.target,
        currentRate: inputs.spending / basis,
        basisLabel: report.accumulating ? `${inputs.retireAge} 歲退休時資產中位數 ${compactMoney(dataset.currency)(basis)}` : '退休時資產',
        maxWithdrawal: maxW,
        noIncomePoints: noIncomeCurve,
      }),
      scenarios: scenarioVM(compareScenarios(dataset, inputs, scenariosFor(dataset.id, inputs)), {
        fmt: (v) => (v <= 0 ? (dataset.currency === 'TWD' ? '0 元' : '$0') : compactMoney(dataset.currency)(v)),
      }),
      sequenceRisk: sequenceRiskVM(report),
      successRate: report.successRate,
      snapshot: { successRate: report.successRate, maxSpending: maxW.spending, medianRuinAge: report.medianRuinAge, required: required?.monthly ?? null },
      basis,
      explore: null, // filled in a second step so the main charts show first
    };
    vm.sequenceRisk.hint = sequenceHint(vm.sequenceRisk.stats, inputs.source !== 'historical' ? '模擬路徑' : '歷史循環');
    vm.titles = chartTitles(vm);
    return vm;
  }

  /**
   * Second step: the one-click variants, the heatmap, the tornado and the
   * order experiment. They take a few hundred milliseconds more, so the main
   * charts are published first and these follow. A newer input change
   * supersedes an older one (`version`).
   */
  async function computeExplore(vm) {
    const dataset = await repository.load(vm.inputs.datasetId);
    const inp = vm.inputs;
    const money = vm.money;
    // each analysis on its own: one that fails leaves the others standing
    const safely = (name, fn) => {
      try {
        return fn();
      } catch (err) {
        console.error(`${name} failed`, err);
        return null;
      }
    };
    const sequences = vm.savings.active ? buildSequences(dataset, inp) : null;
    const alloc = vm.savings.active ? safely('allocation', () => compareAllocations(dataset, inp, inp.target, { sequences })) : null;
    const plan = vm.savings.active
      ? safely('savingsPlan', () => savingsExploreVM({
          alloc,
          milestones: savingMilestones(dataset, inp, inp.target, { bands: vm.fan.bands.filter((b) => b.age <= inp.retireAge) }),
          levers: savingLevers(dataset, inp, inp.target, { sequences, base: { monthly: vm.snapshot.required ?? 0 }, best: alloc?.best ?? null }),
          inputs: inp,
          money,
          compact: vm.compact,
          required: vm.snapshot.required,
        }))
      : null;
    return {
      savingsPlan: plan,
      forwardSources: safely('forwardSources', () => forwardSourcesVM(compareForwardSources(dataset, inp, inp.target), { money, inputs: inp })),
      whatIfs: safely('whatIfs', () => presentWhatIfs(whatIfs(dataset, inp), { base: { successRate: vm.snapshot.successRate }, inputs: inp, money, target: inp.target })),
      feasibility: safely('feasibility', () => feasibilityVM(feasibilityGrid(dataset, inp, { include: [vm.snapshot.maxSpending] }), { target: inp.target, money, currency: vm.dataset.currency })),
      tornado: safely('tornado', () => tornadoVM(sensitivity(dataset, inp))),
      experiment: safely('experiment', () => experimentVM(sequenceExperiments(dataset, inp, { basis: vm.basis }), { money, compact: vm.compact })),
    };
  }

  let pending = Promise.resolve();
  let version = 0;
  const exploreListeners = new Set();
  function publish() {
    const v = ++version;
    pending = pending
      .then(() => (v === version ? compute() : null))
      .then((vm) => {
        // a newer change arrived while this one computed: its result replaces this one
        if (!vm || v !== version) return;
        listeners.forEach((fn) => fn(vm));
        // let the browser paint the main charts before the extra work
        setTimeout(() => {
          if (v !== version) return;
          computeExplore(vm)
            .then((ex) => {
              if (v !== version) return;
              vm.explore = ex;
              exploreListeners.forEach((fn) => fn(vm));
            })
            .catch((err) => console.error(err));
        }, 0);
      })
      .catch((err) => {
        if (v === version) listeners.forEach((fn) => fn({ error: err }));
      });
    return pending;
  }

  function current() {
    return inputs;
  }

  return {
    get inputs() {
      return inputs;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Called again with the same vm once vm.explore is filled. */
    subscribeExplore(fn) {
      exploreListeners.add(fn);
      return () => exploreListeners.delete(fn);
    },
    update(patch) {
      const next = { ...inputs, ...patch };
      if (patch.riskProfile && RISK_PROFILES[patch.riskProfile]) next.target = RISK_PROFILES[patch.riskProfile].target;
      if (patch.datasetId && patch.datasetId !== inputs.datasetId) {
        Object.assign(next, patch.datasetId === 'tw' ? TAIWAN_OVERRIDES : US_OVERRIDES, patch);
      }
      inputs = sanitizeInputs(resolveOldLink(patch, next), inputs);
      return publish();
    },
    refresh: publish,
  };
}
