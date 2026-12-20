import { successRateOf, simulatePath, needsByYear } from '../domain/simulate.js';
import { realPortfolioReturn, annualized } from '../domain/portfolio.js';
import { historicalSequences } from '../domain/sequences.js';
import { realReturn } from '../domain/returnAssumptions.js';
import { planFromInputs, horizonYears, savingYears, currentAgeOf } from './inputs.js';
import { buildSequences, marketYearsFor } from './buildSequences.js';
import { stockKeys } from './assets.js';
import { findMaxWithdrawal } from './findMaxWithdrawal.js';

/**
 * "What if" use cases for the review's P1 items: one-click variants, a
 * feasibility grid, a sensitivity ranking and the return-order experiment.
 *
 * With saving years, retiring later means more years of saving and growth
 * (the simulation runs from today). A plan that starts on the retirement day
 * keeps its savings as entered, so retiring later there only shortens the
 * plan and changes benefits; the presenters say which case applies.
 */

const MIN_YEARS = 5;

/**
 * Inputs for retiring at `age` instead. With saving years, today stays where
 * it is and the saving runs until the new age (never earlier than today).
 * A plan that starts on the retirement day moves today along with it.
 */
export function atRetireAge(inputs, age) {
  if (savingYears(inputs) === 0) return { ...inputs, retireAge: age, currentAge: age };
  return { ...inputs, retireAge: Math.max(age, currentAgeOf(inputs)) };
}

/** Retirement ages a variant may use: not before today when the plan saves first. */
function earliestRetireAge(inputs) {
  return savingYears(inputs) > 0 ? currentAgeOf(inputs) : 30;
}

// Round monthly steps in each currency, about the same share of a typical budget:
// NT$10,000 less / NT$30,000 more in Taiwan mode, $300 less / $1,000 more in US mode.
const WHAT_IF_STEPS = {
  tw: { less: 10_000, more: 30_000, save: 10_000, lessText: '1 萬', moreText: '3 萬', saveText: '1 萬' },
  us: { less: 300, more: 1_000, save: 300, lessText: '$300', moreText: '$1,000', saveText: '$300' },
};

/** The three one-click variants (each is an input patch, so it can be applied as is). */
export function whatIfPatches(inputs) {
  const step = WHAT_IF_STEPS[inputs.datasetId] ?? WHAT_IF_STEPS.tw;
  const out = [];
  if (inputs.planEndAge - (inputs.retireAge + 5) >= MIN_YEARS) {
    const later = atRetireAge(inputs, inputs.retireAge + 5);
    out.push({ id: 'later', label: '晚 5 年退休', patch: { retireAge: later.retireAge, currentAge: later.currentAge } });
  }
  if (savingYears(inputs) > 0) {
    out.push({ id: 'saveMore', label: `每月多存 ${step.saveText}`, patch: { monthlySave: (inputs.monthlySave ?? 0) + step.save } });
  }
  if (inputs.spending > step.less * 12) {
    out.push({ id: 'spendLess', label: `每月少花 ${step.lessText}`, patch: { spending: inputs.spending - step.less * 12 } });
  }
  const hasOther = inputs.pensionMonthly > 0;
  out.push({
    id: 'income',
    label: hasOther ? `其他退休收入每月多 ${step.moreText}` : `退休後每月多 ${step.moreText} 收入（${inputs.retireAge} 歲起）`,
    patch: {
      pensionMonthly: (inputs.pensionMonthly || 0) + step.more,
      pensionClaimAge: hasOther ? inputs.pensionClaimAge : inputs.retireAge,
    },
  });
  return out;
}

/** Success rate at current spending and the highest spending that meets the target, per variant. */
export function whatIfs(dataset, inputs, { baseSequences = null } = {}) {
  return whatIfPatches(inputs).flatMap(({ id, label, patch }) => {
    const next = { ...inputs, ...patch };
    const sequences = (patch.currentAge !== undefined && patch.currentAge !== inputs.currentAge) || !baseSequences ? trySequences(dataset, next) : baseSequences;
    if (!sequences) return [];
    const max = findMaxWithdrawal(dataset, next, inputs.target, { sequences });
    return [{ id, label, patch, successRate: successRateOf(planFromInputs(next), sequences), maxSpending: max.spending }];
  });
}

/**
 * Sequences for a variant, or null when the variant cannot be simulated
 * (a historical plan longer than the data). The variants then leave that
 * case out instead of failing the whole analysis.
 */
function trySequences(dataset, inputs) {
  try {
    return buildSequences(dataset, inputs);
  } catch {
    return null;
  }
}

/**
 * Success rate over retirement age × monthly base spending (V8).
 * Ages run ±5 around the current one where the plan still has MIN_YEARS;
 * monthly spending runs over round numbers around the current amount.
 */
export function feasibilityGrid(dataset, inputs, { ageSpan = 5, columns = 11, include = [] } = {}) {
  const ages = [];
  const earliest = Math.max(30, earliestRetireAge(inputs));
  for (let a = inputs.retireAge - ageSpan; a <= inputs.retireAge + ageSpan; a++) {
    if (a >= earliest && inputs.planEndAge - a >= MIN_YEARS) ages.push(a);
  }
  // monthly levels on round numbers that cover the current amount and any amount in `include`
  // (e.g. the highest spending that meets the goal), with some room on both sides
  const marks = [inputs.spending, ...include.filter((v) => v > 0)].map((v) => v / 12);
  const low = Math.min(...marks) * 0.75;
  const high = Math.max(...marks) * 1.25;
  const step = niceStep((high - low) / (columns - 1));
  const spendings = [];
  for (let m = Math.max(step, Math.floor(low / step) * step); spendings.length < columns; m += step) spendings.push(m * 12);
  const cells = [];
  for (const retireAge of [...ages]) {
    const at = atRetireAge(inputs, retireAge);
    const sequences = trySequences(dataset, at);
    if (!sequences) {
      ages.splice(ages.indexOf(retireAge), 1);
      continue;
    }
    const plan = planFromInputs(at);
    for (const spending of spendings) {
      cells.push({ retireAge, spending, patch: { retireAge, currentAge: at.currentAge, spending }, successRate: successRateOf({ ...plan, spending }, sequences) });
    }
  }
  return { ages, spendings, cells, current: { retireAge: inputs.retireAge, spending: inputs.spending }, saving: savingYears(inputs) > 0 ? inputs.monthlySave ?? 0 : null };
}

/** A round step near `x`: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(x) {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
}

/** Market years with every stock asset's real return moved by `dp` (e.g. 0.02) each year. */
export function shiftStockReturns(marketYears, dp, keys = ['stock']) {
  return marketYears.map((m) => {
    const out = { ...m };
    for (const k of keys) if (m[k] !== undefined) out[k] = (1 + realReturn(m, k) + dp) * (1 + m.inflation) - 1;
    return out;
  });
}

/**
 * Sensitivity of the success rate at current spending (V9, tornado).
 * Each factor has a low and a high setting; `controllable` marks what the
 * person can choose (spending, retirement age, fees) versus what they can't.
 */
export function sensitivity(dataset, inputs) {
  const baseSeq = buildSequences(dataset, inputs);
  // null when that setting cannot be simulated (a historical plan longer than the data)
  const rate = (inp, seq = null) => {
    const s = seq ?? trySequences(dataset, inp);
    return s ? successRateOf(planFromInputs(inp), s) : null;
  };
  const sameSeq = (patch) => rate({ ...inputs, ...patch }, baseSeq);
  const stockShift = (dp) => {
    // marketYearsFor already took the withholding off: the shifted years must not lose it twice
    const shifted = { ...dataset, years: shiftStockReturns(marketYearsFor(dataset, inputs), dp, stockKeys(inputs.datasetId)), netOfWithholding: true };
    return successRateOf(planFromInputs(inputs), buildSequences(shifted, { ...inputs, returnMode: 'historical' }));
  };
  const factors = [
    { id: 'stock', label: '股票每年實質報酬', controllable: false, low: { label: '−2 個百分點', rate: stockShift(-0.02) }, high: { label: '+2 個百分點', rate: stockShift(0.02) } },
    { id: 'spending', label: '每月基本支出', controllable: true, low: { label: '+20%', rate: sameSeq({ spending: inputs.spending * 1.2 }) }, high: { label: '−20%', rate: sameSeq({ spending: inputs.spending * 0.8 }) } },
    { id: 'savings', label: savingYears(inputs) > 0 ? '目前資產' : '退休時資產', controllable: true, low: { label: '−20%', rate: sameSeq({ savings: inputs.savings * 0.8 }) }, high: { label: '+20%', rate: sameSeq({ savings: inputs.savings * 1.2 }) } },
    { id: 'fee', label: '每年管理費', controllable: true, low: { label: '1%', rate: sameSeq({ feePct: 1 }) }, high: { label: '0%', rate: sameSeq({ feePct: 0 }) } },
  ];
  if (savingYears(inputs) > 0 && inputs.monthlySave > 0) {
    factors.push({ id: 'monthlySave', label: '每月存款', controllable: true, low: { label: '−20%', rate: sameSeq({ monthlySave: inputs.monthlySave * 0.8 }) }, high: { label: '+20%', rate: sameSeq({ monthlySave: inputs.monthlySave * 1.2 }) } });
  }
  const ageLow = inputs.retireAge - 5;
  const ageHigh = inputs.retireAge + 5;
  if (ageLow >= Math.max(30, earliestRetireAge(inputs)) && inputs.planEndAge - ageHigh >= MIN_YEARS) {
    factors.push({ id: 'retireAge', label: '退休年齡', controllable: true, low: { label: `${ageLow} 歲`, rate: rate(atRetireAge(inputs, ageLow)) }, high: { label: `${ageHigh} 歲`, rate: rate(atRetireAge(inputs, ageHigh)) } });
  }
  if (inputs.planEndAge - 5 - inputs.retireAge >= MIN_YEARS) {
    factors.push({ id: 'planEnd', label: '要撐到幾歲', controllable: false, low: { label: `${inputs.planEndAge + 10} 歲`, rate: rate({ ...inputs, planEndAge: inputs.planEndAge + 10 }) }, high: { label: `${inputs.planEndAge - 5} 歲`, rate: rate({ ...inputs, planEndAge: inputs.planEndAge - 5 }) } });
  }
  if (inputs.upliftEnabled) {
    factors.push({ id: 'uplift', label: '老年醫療加成', controllable: false, low: { label: '提早 5 年', rate: sameSeq({ uplift1Age: inputs.uplift1Age - 5, uplift2Age: inputs.uplift2Age - 5 }) }, high: { label: '不加成', rate: sameSeq({ uplift1Pct: 0, uplift2Pct: 0 }) } });
    if (inputs.ltcMonthly > 0) {
      factors.push({ id: 'ltc', label: '長照每月費用', controllable: false, low: { label: '加倍', rate: sameSeq({ ltcMonthly: inputs.ltcMonthly * 2 }) }, high: { label: '不需要', rate: sameSeq({ ltcMonthly: 0 }) } });
    }
  }
  const base = successRateOf(planFromInputs(inputs), baseSeq);
  const usable = factors.filter((f) => f.low.rate !== null && f.high.rate !== null);
  for (const f of usable) f.span = Math.abs(f.high.rate - f.low.rate);
  usable.sort((a, b) => b.span - a.span);
  return { base, factors: usable };
}

/**
 * Same returns, different order (V10). Takes one historical window (optionally
 * geometrically recentered to `targetAnnualized`, preserving its real crash and
 * boom shape) and replays it in different orders alongside a flat `steady`
 * baseline (what a naive fixed-CAGR FIRE calculator assumes). Without
 * withdrawals all orders—including `steady`—end at the exact same balance
 * because multiplication commutes; with withdrawals, early crashes hurt far more.
 */
export function sequenceExperiment(dataset, original, { startYear = null, basis = null, targetAnnualized = null } = {}) {
  // retirement only: with saving years, start on the retirement day with the median balance
  const inputs = savingYears(original) > 0
    ? { ...original, currentAge: original.retireAge, monthlySave: 0, savings: basis ?? original.savings }
    : original;
  const years = horizonYears(inputs);
  const windows = historicalSequences(marketYearsFor(dataset, inputs), years);
  if (!windows.length) return null;
  const plan = planFromInputs(inputs);
  const returnsOf = (w) => w.years.map((m) => realPortfolioReturn(m, plan.weights, plan.fee ?? 0));
  const early = (r) => annualized(r.slice(0, Math.min(10, r.length)));
  let window = startYear !== null ? windows.find((w) => w.startYear === startYear) : null;
  if (!window) window = windows.reduce((a, b) => (early(returnsOf(b)) < early(returnsOf(a)) ? b : a));
  let r = returnsOf(window);
  if (targetAnnualized !== null && Number.isFinite(targetAnnualized)) {
    const g = annualized(r);
    const ratio = (1 + targetAnnualized) / (1 + g);
    r = r.map((v) => Math.max(-0.95, (1 + v) * ratio - 1));
  }
  const cagr = annualized(r);
  const worst = r.indexOf(Math.min(...r));
  const moved = (to) => {
    const rest = r.filter((_, i) => i !== worst);
    rest.splice(to, 0, r[worst]);
    return rest;
  };
  const pctTag = `${(cagr * 100).toFixed(1).replace(/\.0$/, '')}%`;
  const orders = [
    { id: 'original', label: `真實波動順序（${window.startYear}–${window.startYear + years - 1} 形狀）`, returns: r },
    { id: 'steady', label: `一般計算機（每年固定 ${pctTag}）`, returns: Array(r.length).fill(cagr) },
    { id: 'worstFirst', label: '早遇股災（最差一年放第 1 年）', returns: moved(0) },
    { id: 'worstLast', label: '晚遇股災（最差一年放最後一年）', returns: moved(r.length - 1) },
  ];
  const needs = needsByYear(plan);
  const zero = new Float64Array(years);
  const noLumps = { ...plan, lumps: [], flex: null };
  const run = (p, n, rets) => {
    const path = simulatePath(p, { startYear: window.startYear, years: window.years }, n, Float64Array.from(rets));
    return { balances: Array.from(path.real), ruinAge: path.ruinAge, end: path.real[years] };
  };
  return {
    startYear: window.startYear,
    years,
    retireAge: plan.retireAge,
    savings: plan.savings,
    startYears: windows.map((w) => w.startYear),
    annualized: cagr,
    orders: orders.map((o) => ({
      id: o.id,
      label: o.label,
      early: early(o.returns),
      withWithdrawals: run(plan, needs, o.returns),
      noWithdrawals: run(noLumps, zero, o.returns),
    })),
  };
}

export const ORDER_PRESETS = [
  { id: 'pessimistic', label: '悲觀 4%', rate: 0.04 },
  { id: 'neutral', label: '中性 6%', rate: 0.06 },
  { id: 'optimistic', label: '樂觀 8%', rate: 0.08 },
];

/**
 * Intuitive return-order experiment presets (悲觀 4% / 中性 6% / 樂觀 8%,
 * real after-inflation) using the most recent full historical window's real
 * crash/volatility shape so users can compare a naive steady calculator against
 * early vs late market crashes at familiar annualized return levels.
 */
export function sequenceExperiments(dataset, inputs, { basis = null } = {}) {
  const probe = sequenceExperiment(dataset, inputs, { basis });
  if (!probe) return null;
  const latestStart = Math.max(...probe.startYears);
  const byPreset = new Map();
  for (const p of ORDER_PRESETS) {
    byPreset.set(p.id, {
      ...sequenceExperiment(dataset, inputs, { startYear: latestStart, basis, targetAnnualized: p.rate }),
      presetId: p.id,
      presetLabel: p.label,
    });
  }
  return { presets: ORDER_PRESETS, defaultPreset: 'neutral', byPreset };
}
