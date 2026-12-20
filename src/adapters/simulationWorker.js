/**
 * Web Worker running Monte Carlo simulations and exploration grids off the
 * UI main thread so sliders, dragging, brushing, and HOPs animation stay 60 FPS.
 */
import { computeMainData, computeExploreData } from './simulationEngine.js';

const datasetCache = new Map();

self.onmessage = (event) => {
  const { id, kind, datasetId, dataset, inputs, meta } = event.data;
  try {
    if (dataset) datasetCache.set(datasetId, dataset);
    const ds = datasetCache.get(datasetId);
    if (!ds) throw new Error(`Worker missing dataset: ${datasetId}`);
    const payload =
      kind === 'main'
        ? computeMainData(ds, inputs)
        : computeExploreData(ds, inputs, meta);
    self.postMessage({ id, ok: true, payload });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: { message: err?.message ?? String(err), stack: err?.stack ?? '' },
    });
  }
};
