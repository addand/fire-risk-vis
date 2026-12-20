import { marketFor, safely } from '../../application/index.js';
import { presentSummary, naturalFrequencySentence } from './summaryPresenter.js';
import { currencyFormatter, compactMoney, zeroMoney } from './format.js';
import { chartTitles, sequenceHint } from './chartTitles.js';
import { fanChartVM, tailLensVM, failureCurveVM, withdrawalCurveVM, scenarioVM, sequenceRiskVM, cashflowVM } from './chartViewModels.js';
import { presentWhatIfs, feasibilityVM, tornadoVM, experimentVM } from './explorePresenter.js';
import { savingsPlanVM, savingsExploreVM, forwardSourcesVM } from './savingsPresenter.js';
import { methodNotesVM } from './methodNotes.js';
import { footerVM } from './footer.js';
import { RETURN_MODE } from './panelOptions.js';

/**
 * The page's view model: one object every view reads. Built in two steps,
 * like the computation: `presentMain` from analysePlan's data, then
 * `presentExplore` fills vm.explore from explorePlan's data.
 */

// the method notes depend only on the dataset: build them once per dataset
const notesCache = new WeakMap();
function notesFor(dataset) {
  if (!notesCache.has(dataset)) notesCache.set(dataset, marketFor(dataset).forwardSources ? methodNotesVM(dataset) : null);
  return notesCache.get(dataset);
}

export function presentMain(dataset, inp, data) {
  const { report, basis, maxW, curve, noIncomeCurve, required, otherReport, otherMaxW, otherRequired, benefits, flexAlt, methodAlt, cashflow, scenarios } = data;
  const market = marketFor(dataset);
  const money = currencyFormatter(dataset.currency);
  const compact = compactMoney(dataset.currency);
  const uplift = inp.upliftEnabled
    ? [
        { age: inp.uplift1Age, pct: inp.uplift1Pct },
        { age: inp.uplift2Age, pct: inp.uplift2Pct },
      ].sort((a, b) => a.age - b.age)
    : null;

  const vm = {
    inputs: inp,
    dataset: {
      id: dataset.id,
      name: dataset.name,
      currency: dataset.currency,
      firstYear: dataset.firstYear,
      lastYear: dataset.lastYear,
      source: dataset.source,
    },
    market: { id: market.id, currency: market.currency, taiwanRules: market.taiwanRules },
    modeLabel: (RETURN_MODE[inp.returnMode] ?? RETURN_MODE.historical).short,
    money,
    compact,
    benefits,
    summary: presentSummary({ report, maxWithdrawal: maxW, inputs: inp, dataset, money, otherMaxW, otherReport, flexAlt, required, otherRequired, methodAlt }),
    savings: savingsPlanVM({ report, required, inputs: inp, money }),
    fan: fanChartVM(report, { checkAge: inp.checkAge, uplift, money, display: inp.display }),
    tail: tailLensVM(report, { display: inp.display, money }),
    failure: failureCurveVM(report, {
      target: inp.target,
      checkAge: inp.checkAge,
      source: inp.source,
      sentence: naturalFrequencySentence(report, inp),
      longevity: report.longevity,
    }),
    cashflow: cashflowVM(cashflow, { money, compact, flex: report.flex }),
    curve: withdrawalCurveVM(curve, {
      target: inp.target,
      currentRate: inp.spending / basis,
      basisLabel: report.accumulating ? `${inp.retireAge} 歲退休時資產中位數 ${compact(basis)}` : '退休時資產',
      maxWithdrawal: maxW,
      noIncomePoints: noIncomeCurve,
    }),
    scenarios: scenarioVM(scenarios, { fmt: (v) => (v <= 0 ? zeroMoney(dataset.currency) : compact(v)) }),
    sequenceRisk: sequenceRiskVM(report),
    successRate: report.successRate,
    snapshot: {
      successRate: report.successRate,
      maxSpending: maxW.spending,
      medianRuinAge: report.medianRuinAge,
      required: required?.monthly ?? null,
    },
    basis,
    methodNotes: notesFor(dataset),
    footer: footerVM(dataset),
    explore: null, // filled in a second step so the main charts show first
  };
  vm.sequenceRisk.hint = sequenceHint(vm.sequenceRisk.stats, inp.source !== 'historical' ? '模擬路徑' : '歷史循環');
  vm.titles = chartTitles(vm);
  return vm;
}

/** What explorePlan needs to know from step 1. */
export function exploreMeta(vm) {
  return {
    basis: vm.basis,
    maxSpending: vm.snapshot.maxSpending,
    required: vm.snapshot.required,
    accumBands: vm.fan.bands.filter((b) => b.age <= vm.inputs.retireAge),
  };
}

export function presentExplore(vm, raw) {
  const inp = vm.inputs;
  const money = vm.money;
  const plan =
    vm.savings.active && (raw.alloc || raw.milestones || raw.levers)
      ? safely('savingsPlan', () =>
          savingsExploreVM({ alloc: raw.alloc, milestones: raw.milestones, levers: raw.levers, inputs: inp, money, compact: vm.compact, required: vm.snapshot.required }),
        )
      : null;
  return {
    savingsPlan: plan,
    forwardSources: raw.forwardSources ? safely('forwardSources', () => forwardSourcesVM(raw.forwardSources, { money, inputs: inp })) : null,
    whatIfs: raw.whatIfs
      ? safely('whatIfs', () => presentWhatIfs(raw.whatIfs, { base: { successRate: vm.snapshot.successRate }, inputs: inp, money, target: inp.target }))
      : null,
    feasibility: raw.feasibility
      ? safely('feasibility', () => feasibilityVM(raw.feasibility, { target: inp.target, money, currency: vm.dataset.currency }))
      : null,
    tornado: raw.tornado ? safely('tornado', () => tornadoVM(raw.tornado)) : null,
    experiment: raw.experiment ? safely('experiment', () => experimentVM(raw.experiment, { money, compact: vm.compact })) : null,
  };
}
