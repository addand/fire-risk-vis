import { normalizeWeights } from '../domain/portfolio.js';

/**
 * Which assets each dataset offers, and which input fields hold each asset's
 * share (`pct`) and forward-looking real return (`fwd`).
 *
 * Taiwan ('tw') is a Taiwan investor's menu in NTD: US stocks and US bonds held
 * unhedged through 複委託 (US-listed ETFs, 30% dividend withholding), Taiwan
 * stocks, and NTD time deposits. The US dataset keeps the original site's
 * stock/bond/cash (USD); it is no longer in the UI but anchors the tests on
 * the 4% rule literature.
 */
export const ASSET_SETS = Object.freeze({
  tw: Object.freeze([
    { key: 'usStock', pct: 'usStockPct', fwd: 'fwdUsStockPct', kind: 'stock', label: '美股', short: '美股' },
    { key: 'twStock', pct: 'twStockPct', fwd: 'fwdStockPct', kind: 'stock', label: '台股', short: '台股' },
    { key: 'usBond', pct: 'usBondPct', fwd: 'fwdBondPct', kind: 'bond', label: '美債', short: '美債' },
    { key: 'cash', pct: 'cashPct', fwd: 'fwdCashPct', kind: 'cash', label: '台幣定存', short: '定存' },
  ]),
  us: Object.freeze([
    { key: 'stock', pct: 'stockPct', fwd: 'fwdStockPct', kind: 'stock', label: '股票', short: '股' },
    { key: 'bond', pct: 'bondPct', fwd: 'fwdBondPct', kind: 'bond', label: '債券', short: '債' },
    { key: 'cash', pct: 'cashPct', fwd: 'fwdCashPct', kind: 'cash', label: '現金', short: '現金' },
  ]),
});

/** US withholding applies to these assets' income (field = that asset's yearly income yield). */
export const WITHHELD_YIELDS = Object.freeze({ tw: Object.freeze({ usStock: 'usDivYield', usBond: 'usBondYield' }) });

export function assetsFor(datasetId) {
  return ASSET_SETS[datasetId] ?? ASSET_SETS.us;
}

/** Every input field that holds an asset share, across datasets. */
export const PCT_FIELDS = Object.freeze([...new Set(Object.values(ASSET_SETS).flat().map((a) => a.pct))]);

/** Asset shares in percent, keyed by asset (e.g. { usStock: 60, twStock: 20, … }). */
export function allocationOf(inputs) {
  return Object.fromEntries(assetsFor(inputs.datasetId).map((a) => [a.key, Number(inputs[a.pct]) || 0]));
}

/** The plan's weights (fractions that sum to 1) from the inputs. */
export function weightsFromInputs(inputs) {
  const alloc = allocationOf(inputs);
  return normalizeWeights(Object.fromEntries(Object.entries(alloc).map(([k, v]) => [k, v / 100])));
}

/** Assets held in USD (their NTD return carries the exchange rate). */
export function foreignKeys(datasetId) {
  return datasetId === 'tw' ? ['usStock', 'usBond'] : [];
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

/**
 * Ready-made mixes for a Taiwan investor (V11 compares them; the panel offers
 * them as one-click starting points). The shares are illustrations, not advice.
 */
export const TEMPLATES = Object.freeze([
  {
    id: 'global',
    label: '全球市值型',
    note: '美股為主、台股為輔，約 8 成股票',
    mix: { usStockPct: 60, twStockPct: 20, usBondPct: 15, cashPct: 5 },
  },
  {
    id: 'twFocus',
    label: '台股為主',
    note: '熟悉的本地市場，但集中在少數權值股',
    mix: { usStockPct: 15, twStockPct: 60, usBondPct: 20, cashPct: 5 },
  },
  {
    id: 'us6040',
    label: '美股美債 60/40',
    note: '經典股債配置，全部在美國',
    mix: { usStockPct: 60, twStockPct: 0, usBondPct: 40, cashPct: 0 },
  },
  {
    id: 'income',
    label: '保守收息',
    note: '一半在美債、一成定存',
    mix: { usStockPct: 20, twStockPct: 20, usBondPct: 50, cashPct: 10 },
  },
]);

/** The template that matches the inputs' mix, or null for a custom mix. */
export function matchingTemplate(inputs) {
  if (inputs.datasetId !== 'tw') return null;
  return TEMPLATES.find((t) => Object.entries(t.mix).every(([k, v]) => Math.abs((Number(inputs[k]) || 0) - v) < 1e-9)) ?? null;
}
