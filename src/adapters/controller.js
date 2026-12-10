import {
  DEFAULT_INPUTS,
  TAIWAN_OVERRIDES,
  buildSequences,
  runSimulation,
  findMaxWithdrawal,
  withdrawalCurve,
  compareScenarios,
  US_SCENARIOS,
} from '../application/index.js';
import { RISK_PROFILES } from '../domain/riskProfiles.js';
import { presentSummary } from './presenters/summaryPresenter.js';
import { currencyFormatter, compactMoney } from './presenters/format.js';
import {
  fanChartVM,
  ruinDotsVM,
  failureCurveVM,
  withdrawalCurveVM,
  scenarioVM,
  sequenceRiskVM,
} from './presenters/chartViewModels.js';

/**
 * Controller: owns the current inputs, calls the use cases and publishes
 * one view model for all views. The UI only calls `update(patch)` and
 * renders what `subscribe` hands it.
 */
export function createController(repository, initial = {}) {
  let inputs = { ...DEFAULT_INPUTS, ...initial };
  const listeners = new Set();

  async function compute() {
    const dataset = await repository.load(inputs.datasetId);
    const money = currencyFormatter(dataset.currency);
    const sequences = buildSequences(dataset, inputs);
    const report = runSimulation(dataset, inputs, sequences);
    const maxW = findMaxWithdrawal(dataset, inputs, inputs.target, { sequences });
    const curve = withdrawalCurve(dataset, inputs, { sequences });
    const hasIncome = report.incomeAge !== null;
    const noIncomeCurve = hasIncome ? withdrawalCurve(dataset, inputs, { sequences, withoutIncome: true }) : null;
    const ltcBaseline = inputs.ltcEnabled
      ? runSimulation(dataset, { ...inputs, ltcEnabled: false }, sequences).successRate
      : undefined;
    const scenarios = dataset.id === 'us' ? US_SCENARIOS : (dataset.scenarios ?? US_SCENARIOS.slice(0, 1));
    const ltc = inputs.ltcEnabled ? { startAge: inputs.ltcStartAge, endAge: inputs.ltcStartAge + inputs.ltcYears } : null;

    return {
      inputs,
      dataset: { id: dataset.id, name: dataset.name, currency: dataset.currency, firstYear: dataset.firstYear, lastYear: dataset.lastYear },
      money,
      compact: compactMoney(dataset.currency),
      summary: presentSummary({ report, maxWithdrawal: maxW, inputs, dataset, money, ltcBaseline }),
      fan: fanChartVM(report, { checkAge: inputs.checkAge, ltc, money, display: inputs.display }),
      dots: ruinDotsVM(report),
      failure: failureCurveVM(report, { target: inputs.target, checkAge: inputs.checkAge }),
      curve: withdrawalCurveVM(curve, {
        target: inputs.target,
        currentRate: inputs.spending / inputs.savings,
        maxWithdrawal: maxW,
        noIncomePoints: noIncomeCurve,
      }),
      scenarios: scenarioVM(compareScenarios(dataset, inputs, scenarios)),
      sequenceRisk: sequenceRiskVM(report),
      successRate: report.successRate,
    };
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
        Object.assign(next, patch.datasetId === 'tw' ? TAIWAN_OVERRIDES : {
          savings: DEFAULT_INPUTS.savings, spending: DEFAULT_INPUTS.spending, source: DEFAULT_INPUTS.source,
        });
      }
      inputs = next;
      return publish();
    },
    refresh: publish,
  };
}
