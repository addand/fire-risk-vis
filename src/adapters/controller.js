import {
  INITIAL_INPUTS,
  TAIWAN_OVERRIDES,
  US_OVERRIDES,
  sanitizeInputs,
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
import { methodNotesVM } from './presenters/methodNotes.js';
import { computeMainData, computeExploreData } from './simulationEngine.js';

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
 * Lazy Web Worker client: caches datasets inside the worker so repeated slider
 * tweaks only pass the tiny inputs object. Falls back cleanly in Node/Vitest.
 */
function createWorkerClient() {
  if (typeof Worker === 'undefined') return null;
  let worker = null;
  let reqId = 0;
  const sentDatasets = new Set();
  const pending = new Map();

  function ensureWorker() {
    if (worker) return worker;
    try {
      worker = new Worker(new URL('./simulationWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const { id, ok, payload, error } = e.data;
        const job = pending.get(id);
        if (!job) return;
        pending.delete(id);
        if (ok) job.resolve(payload);
        else job.reject(new Error(error?.message ?? 'Worker simulation error'));
      };
      worker.onerror = (err) => {
        for (const [, job] of pending) job.reject(err);
        pending.clear();
        worker?.terminate();
        worker = null;
        sentDatasets.clear();
      };
      return worker;
    } catch {
      return null;
    }
  }

  return {
    run(kind, dataset, inputs, meta = null) {
      const w = ensureWorker();
      if (!w) return Promise.resolve(kind === 'main' ? computeMainData(dataset, inputs) : computeExploreData(dataset, inputs, meta));
      const id = ++reqId;
      const needDataset = !sentDatasets.has(dataset.id);
      if (needDataset) sentDatasets.add(dataset.id);
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        w.postMessage({
          id,
          kind,
          datasetId: dataset.id,
          dataset: needDataset ? dataset : null,
          inputs,
          meta,
        });
      });
    },
  };
}

/**
 * Controller: owns the current inputs, delegates heavy Monte Carlo / grid
 * work to the Web Worker (when available), and publishes one view model for
 * all views. The UI only calls `update(patch)` and renders what `subscribe`
 * hands it.
 */
export function createController(repository, initial = {}, { useWorker = true } = {}) {
  // a link that names the other dataset starts from that dataset's defaults
  // (e.g. #data=us must not carry the Taiwan persona's 勞保, 國保 and 健保)
  const switched = initial.datasetId && initial.datasetId !== INITIAL_INPUTS.datasetId;
  const base = switched ? { ...INITIAL_INPUTS, ...(initial.datasetId === 'tw' ? TAIWAN_OVERRIDES : US_OVERRIDES) } : INITIAL_INPUTS;
  let inputs = sanitizeInputs(resolveOldLink(initial, { ...base, ...initial }), base);
  const listeners = new Set();
  const exploreListeners = new Set();
  const statusListeners = new Set();
  const workerClient = useWorker ? createWorkerClient() : null;
  // the method notes depend only on the dataset: build them once per dataset
  const notesCache = new Map();
  const notesFor = (dataset) => {
    if (!notesCache.has(dataset)) notesCache.set(dataset, dataset.id === 'tw' ? methodNotesVM(dataset) : null);
    return notesCache.get(dataset);
  };

  function emitStatus(busy) {
    statusListeners.forEach((fn) => fn(busy));
  }

  function buildMainVM(dataset, inp, data) {
    const {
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
    } = data;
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
      money,
      compact,
      benefits,
      summary: presentSummary({
        report,
        maxWithdrawal: maxW,
        inputs: inp,
        dataset,
        money,
        otherMaxW,
        otherReport,
        flexAlt,
        required,
        otherRequired,
        methodAlt,
      }),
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
        basisLabel: report.accumulating
          ? `${inp.retireAge} 歲退休時資產中位數 ${compact(basis)}`
          : '退休時資產',
        maxWithdrawal: maxW,
        noIncomePoints: noIncomeCurve,
      }),
      scenarios: scenarioVM(scenarios, {
        fmt: (v) => (v <= 0 ? (dataset.currency === 'TWD' ? '0 元' : '$0') : compact(v)),
      }),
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
      explore: null, // filled in a second step so the main charts show first
    };
    vm.sequenceRisk.hint = sequenceHint(vm.sequenceRisk.stats, inp.source !== 'historical' ? '模擬路徑' : '歷史循環');
    vm.titles = chartTitles(vm);
    return vm;
  }

  function buildExploreVM(vm, raw) {
    const inp = vm.inputs;
    const money = vm.money;
    const safely = (name, fn) => {
      try {
        return fn();
      } catch (err) {
        console.error(`${name} failed`, err);
        return null;
      }
    };
    const plan =
      vm.savings.active && (raw.alloc || raw.milestones || raw.levers)
        ? safely('savingsPlan', () =>
            savingsExploreVM({
              alloc: raw.alloc,
              milestones: raw.milestones,
              levers: raw.levers,
              inputs: inp,
              money,
              compact: vm.compact,
              required: vm.snapshot.required,
            }),
          )
        : null;
    return {
      savingsPlan: plan,
      forwardSources: raw.forwardSources
        ? safely('forwardSources', () => forwardSourcesVM(raw.forwardSources, { money, inputs: inp }))
        : null,
      whatIfs: raw.whatIfs
        ? safely('whatIfs', () =>
            presentWhatIfs(raw.whatIfs, {
              base: { successRate: vm.snapshot.successRate },
              inputs: inp,
              money,
              target: inp.target,
            }),
          )
        : null,
      feasibility: raw.feasibility
        ? safely('feasibility', () =>
            feasibilityVM(raw.feasibility, {
              target: inp.target,
              money,
              currency: vm.dataset.currency,
            }),
          )
        : null,
      tornado: raw.tornado ? safely('tornado', () => tornadoVM(raw.tornado)) : null,
      experiment: raw.experiment
        ? safely('experiment', () =>
            experimentVM(raw.experiment, { money, compact: vm.compact }),
          )
        : null,
    };
  }

  async function compute() {
    // one snapshot for the whole run: an update while the data loads must not
    // mix the old dataset with the new inputs
    const inp = current();
    const dataset = await repository.load(inp.datasetId);
    const data = workerClient
      ? await workerClient.run('main', dataset, inp)
      : computeMainData(dataset, inp);
    return buildMainVM(dataset, inp, data);
  }

  /**
   * Second step: one-click variants, feasibility contour grid, tornado,
   * order experiment, and saving plan milestones. Runs off-thread in Worker.
   */
  async function computeExplore(vm) {
    const dataset = await repository.load(vm.inputs.datasetId);
    const inp = vm.inputs;
    const meta = {
      basis: vm.basis,
      maxSpending: vm.snapshot.maxSpending,
      required: vm.snapshot.required,
      accumBands: vm.fan.bands.filter((b) => b.age <= inp.retireAge),
    };
    const raw = workerClient
      ? await workerClient.run('explore', dataset, inp, meta)
      : computeExploreData(dataset, inp, meta);
    return buildExploreVM(vm, raw);
  }

  let pending = Promise.resolve();
  let version = 0;
  function publish() {
    const v = ++version;
    emitStatus({ phase: 'main', busy: true });
    pending = pending
      .then(() => (v === version ? compute() : null))
      .then((vm) => {
        // a newer change arrived while this one computed: its result replaces this one
        if (!vm || v !== version) return;
        listeners.forEach((fn) => fn(vm));
        emitStatus({ phase: 'explore', busy: true });
        // let the browser paint the main charts before the extra work
        setTimeout(() => {
          if (v !== version) return;
          computeExplore(vm)
            .then((ex) => {
              if (v !== version) return;
              vm.explore = ex;
              exploreListeners.forEach((fn) => fn(vm));
              emitStatus({ phase: 'idle', busy: false });
            })
            .catch((err) => {
              console.error(err);
              if (v === version) emitStatus({ phase: 'idle', busy: false });
            });
        }, 0);
      })
      .catch((err) => {
        if (v === version) {
          emitStatus({ phase: 'idle', busy: false });
          listeners.forEach((fn) => fn({ error: err }));
        }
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
    /** Live status notifications ({ phase: 'main'|'explore'|'idle', busy: boolean }). */
    subscribeStatus(fn) {
      statusListeners.add(fn);
      return () => statusListeners.delete(fn);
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
