import { applyPatch, inputsFromLink } from '../application/index.js';
import { presentMain, presentExplore, exploreMeta } from './presenters/pageVM.js';
import { createWorkerRunner, createInlineRunner } from './simulationRunner.js';

/**
 * Controller: owns the current inputs and publishes one view model for all
 * views. The UI only calls `update(patch)` and renders what `subscribe` hands it.
 *
 * Each change runs in two steps: the main charts first (analysePlan), then
 * the slower extras (explorePlan) once the browser has painted. A newer change
 * replaces an older one still running.
 *
 * @param repository  MarketDataRepository (application/ports.js)
 * @param initial     what the link carries (decodeHash)
 * @param options.runner  where the simulation runs (simulationRunner.js); by default
 *                        a Web Worker when `useWorker`, otherwise the caller's thread
 */
export function createController(repository, initial = {}, { useWorker = true, runner = null } = {}) {
  let inputs = inputsFromLink(initial);
  const sim = runner ?? (useWorker ? createWorkerRunner() : createInlineRunner());
  const listeners = new Set();
  const exploreListeners = new Set();
  const statusListeners = new Set();
  const emitStatus = (status) => statusListeners.forEach((fn) => fn(status));

  async function computeMain(inp) {
    const dataset = await repository.load(inp.datasetId);
    return presentMain(dataset, inp, await sim.run('main', dataset, inp));
  }

  async function computeExplore(vm) {
    const dataset = await repository.load(vm.inputs.datasetId);
    return presentExplore(vm, await sim.run('explore', dataset, vm.inputs, exploreMeta(vm)));
  }

  let pending = Promise.resolve();
  let version = 0;
  function publish() {
    const v = ++version;
    emitStatus({ phase: 'main', busy: true });
    pending = pending
      // one snapshot for the whole run: an update while the data loads must not
      // mix the old dataset with the new inputs
      .then(() => (v === version ? computeMain(inputs) : null))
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
      inputs = applyPatch(inputs, patch);
      return publish();
    },
    refresh: publish,
  };
}
