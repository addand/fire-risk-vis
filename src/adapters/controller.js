import {
  INITIAL_INPUTS,
  TAIWAN_OVERRIDES,
  US_OVERRIDES,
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

/**
 * Controller: owns the current inputs, calls the use cases and publishes
 * one view model for all views. The UI only calls `update(patch)` and
 * renders what `subscribe` hands it.
 */
export function createController(repository, initial = {}) {
  let inputs = { ...INITIAL_INPUTS, ...initial };
  const listeners = new Set();

  async function compute() {
    const dataset = await repository.load(inputs.datasetId);
    const money = currencyFormatter(dataset.currency);
    const sequences = buildSequences(dataset, inputs);
    const report = runSimulation(dataset, inputs, sequences);
    const maxW = findMaxWithdrawal(dataset, inputs, inputs.target, { sequences });
    const range = curveRange([inputs.spending / inputs.savings, maxW.rate]);
    const curve = withdrawalCurve(dataset, inputs, { sequences, ...range });
    const hasIncome = report.incomeAge !== null;
    const noIncomeCurve = hasIncome ? withdrawalCurve(dataset, inputs, { sequences, withoutIncome: true, ...range }) : null;
    // the same question under the other return assumption (history as is vs forward-looking)
    const otherMode = inputs.returnMode === 'forward' ? 'historical' : 'forward';
    const otherInputs = { ...inputs, returnMode: otherMode };
    const otherSequences = buildSequences(dataset, otherInputs);
    const otherMaxW = findMaxWithdrawal(dataset, otherInputs, inputs.target, { sequences: otherSequences });
    const otherReport = runSimulation(dataset, otherInputs, otherSequences);
    const uplift = inputs.upliftEnabled
      ? [
          { age: inputs.uplift1Age, pct: inputs.uplift1Pct },
          { age: inputs.uplift2Age, pct: inputs.uplift2Pct },
        ].sort((a, b) => a.age - b.age)
      : null;
    const benefits = dataset.id === 'tw' ? taiwanBenefits(inputs) : null;
    const flexAlt = inputs.flexEnabled ? null : flexComparison(inputs, sequences);

    const vm = {
      inputs,
      dataset: { id: dataset.id, name: dataset.name, currency: dataset.currency, firstYear: dataset.firstYear, lastYear: dataset.lastYear, source: dataset.source },
      money,
      compact: compactMoney(dataset.currency),
      benefits,
      summary: presentSummary({ report, maxWithdrawal: maxW, inputs, dataset, money, otherMaxW, otherReport, flexAlt }),
      fan: fanChartVM(report, { checkAge: inputs.checkAge, uplift, money, display: inputs.display }),
      tail: tailLensVM(report, { display: inputs.display, money }),
      failure: failureCurveVM(report, {
        target: inputs.target,
        checkAge: inputs.checkAge,
        source: inputs.source,
        sentence: naturalFrequencySentence(report, inputs),
        longevity: report.longevity,
      }),
      cashflow: cashflowVM(cashflowTable(inputs), { money, compact: compactMoney(dataset.currency) }),
      curve: withdrawalCurveVM(curve, {
        target: inputs.target,
        currentRate: inputs.spending / inputs.savings,
        maxWithdrawal: maxW,
        noIncomePoints: noIncomeCurve,
      }),
      scenarios: scenarioVM(compareScenarios(dataset, inputs, scenariosFor(dataset.id, inputs)), {
        fmt: (v) => (v <= 0 ? (dataset.currency === 'TWD' ? '0 元' : '$0') : compactMoney(dataset.currency)(v)),
      }),
      sequenceRisk: sequenceRiskVM(report),
      successRate: report.successRate,
    };
    vm.sequenceRisk.hint = sequenceHint(vm.sequenceRisk.stats, inputs.source === 'mc' ? '模擬路徑' : '歷史循環');
    vm.titles = chartTitles(vm);
    return vm;
  }

  let pending = Promise.resolve();
  function publish() {
    pending = pending
      .then(compute)
      .then((vm) => listeners.forEach((fn) => fn(vm)))
      .catch((err) => listeners.forEach((fn) => fn({ error: err })));
    return pending;
  }

  return {
    get inputs() {
      return inputs;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    update(patch) {
      const next = { ...inputs, ...patch };
      if (patch.riskProfile && RISK_PROFILES[patch.riskProfile]) next.target = RISK_PROFILES[patch.riskProfile].target;
      if (patch.datasetId && patch.datasetId !== inputs.datasetId) {
        Object.assign(next, patch.datasetId === 'tw' ? TAIWAN_OVERRIDES : US_OVERRIDES, patch);
      }
      inputs = next;
      return publish();
    },
    refresh: publish,
  };
}
