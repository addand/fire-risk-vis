import { normalizeWeights } from '../domain/portfolio.js';
import { MARKETS, marketFor, TEMPLATES } from './markets.js';

export { TEMPLATES };

/**
 * Asset helpers over the inputs: shares, weights, forward targets and the
 * template that matches. What each market holds lives in markets.js.
 */

export function assetsFor(datasetId) {
  return marketFor(datasetId).assets;
}

/** Every input field that holds an asset share, across datasets. */
export const PCT_FIELDS = Object.freeze([...new Set(Object.values(MARKETS).flatMap((m) => m.assets).map((a) => a.pct))]);

/** Asset shares in percent, keyed by asset (e.g. { usStock: 60, twStock: 20, … }). */
export function allocationOf(inputs) {
  return Object.fromEntries(assetsFor(inputs.datasetId).map((a) => [a.key, Number(inputs[a.pct]) || 0]));
}

/** The plan's weights (fractions that sum to 1) from the inputs. */
export function weightsFromInputs(inputs) {
  const alloc = allocationOf(inputs);
  return normalizeWeights(Object.fromEntries(Object.entries(alloc).map(([k, v]) => [k, v / 100])));
}

export function stockKeys(datasetId) {
  return assetsFor(datasetId).filter((a) => a.kind === 'stock').map((a) => a.key);
}

/** Total stock share in percent of the whole mix. */
export function stockShare(inputs) {
  const assets = assetsFor(inputs.datasetId);
  const total = assets.reduce((s, a) => s + (Number(inputs[a.pct]) || 0), 0);
  if (!(total > 0)) return 0;
  return (assets.filter((a) => a.kind === 'stock').reduce((s, a) => s + (Number(inputs[a.pct]) || 0), 0) / total) * 100;
}

/** Forward-looking real-return targets per asset key (fractions). */
export function forwardTargets(inputs) {
  return Object.fromEntries(assetsFor(inputs.datasetId).map((a) => [a.key, inputs[a.fwd] === undefined || inputs[a.fwd] === null ? null : inputs[a.fwd] / 100]));
}

/** A short text for a mix, e.g. 「美股 60／台股 20／美債 15／定存 5」 (zero shares left out). */
export function mixText(inputs, sep = '／') {
  const parts = assetsFor(inputs.datasetId)
    .filter((a) => (Number(inputs[a.pct]) || 0) > 0)
    .map((a) => `${a.short} ${Math.round(inputs[a.pct] * 10) / 10}`);
  return parts.length ? parts.join(sep) : '—';
}

/** The template that matches the inputs' mix, or null for a custom mix. */
export function matchingTemplate(inputs) {
  return marketFor(inputs.datasetId).templates.find((t) => Object.entries(t.mix).every(([k, v]) => Math.abs((Number(inputs[k]) || 0) - v) < 1e-9)) ?? null;
}
