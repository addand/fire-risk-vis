/**
 * Web Worker running the simulation use cases off the UI main thread so
 * sliders, dragging, brushing, and HOPs animation stay smooth.
 * The page sends each dataset once; later messages only carry the inputs.
 */
import { analysePlan, explorePlan } from '../application/index.js';

const USE_CASES = { main: analysePlan, explore: explorePlan };
const datasetCache = new Map();

self.onmessage = (event) => {
  const { id, kind, datasetId, dataset, inputs, meta } = event.data;
  try {
    if (dataset) datasetCache.set(datasetId, dataset);
    const ds = datasetCache.get(datasetId);
    if (!ds) throw new Error(`Worker missing dataset: ${datasetId}`);
    self.postMessage({ id, ok: true, payload: USE_CASES[kind](ds, inputs, meta) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: { message: err?.message ?? String(err), stack: err?.stack ?? '' } });
  }
};
