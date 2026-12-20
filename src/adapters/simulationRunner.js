import { analysePlan, explorePlan } from '../application/index.js';

/**
 * Where the simulation runs. Two adapters behind one interface:
 *
 *   run('main' | 'explore', dataset, inputs, meta?) → Promise<plain data>
 *
 *  - inline: on the caller's thread (tests, Node, browsers without module workers);
 *  - worker: in a Web Worker, so sliders, brushing and the HOPs animation stay
 *    smooth. The worker keeps each dataset after the first message, so later
 *    runs only send the small inputs object.
 *
 * A worker that cannot start falls back to inline for good. A module worker
 * that fails to load does not throw from `new Worker()`: it fires `error`
 * before its first message, so that case also switches to inline and reruns
 * the waiting runs there. An error after the worker has answered once is a
 * crash of that run: the waiting runs fail and the next run starts a fresh worker.
 */

const USE_CASES = { main: analysePlan, explore: explorePlan };

export function createInlineRunner() {
  return {
    run(kind, dataset, inputs, meta = null) {
      try {
        return Promise.resolve(USE_CASES[kind](dataset, inputs, meta));
      } catch (err) {
        return Promise.reject(err);
      }
    },
  };
}

export function createWorkerRunner() {
  const inline = createInlineRunner();
  if (typeof Worker === 'undefined') return inline;
  let worker = null;
  let failed = false; // the worker never started: use inline from now on
  let started = false; // the worker has answered at least once
  let reqId = 0;
  const sentDatasets = new Set();
  const pending = new Map();

  function ensureWorker() {
    if (worker || failed) return worker;
    try {
      worker = new Worker(new URL('./simulationWorker.js', import.meta.url), { type: 'module' });
    } catch {
      failed = true;
      return null;
    }
    worker.onmessage = (e) => {
      started = true;
      const { id, ok, payload, error } = e.data;
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      if (ok) job.resolve(payload);
      else job.reject(new Error(error?.message ?? 'Worker simulation error'));
    };
    worker.onerror = (err) => {
      const jobs = [...pending.values()];
      pending.clear();
      worker?.terminate();
      worker = null;
      sentDatasets.clear();
      if (!started) {
        failed = true;
        for (const job of jobs) inline.run(job.kind, job.dataset, job.inputs, job.meta).then(job.resolve, job.reject);
      } else {
        for (const job of jobs) job.reject(err);
      }
    };
    return worker;
  }

  return {
    run(kind, dataset, inputs, meta = null) {
      const w = ensureWorker();
      if (!w) return inline.run(kind, dataset, inputs, meta);
      const id = ++reqId;
      const needDataset = !sentDatasets.has(dataset.id);
      if (needDataset) sentDatasets.add(dataset.id);
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject, kind, dataset, inputs, meta });
        w.postMessage({ id, kind, datasetId: dataset.id, dataset: needDataset ? dataset : null, inputs, meta });
      });
    },
  };
}
