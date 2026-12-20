import { realPortfolioReturn, annualized } from './portfolio.js';
import { withdrawalAt } from './cashflows.js';

/**
 * @typedef {Object} Plan
 * @property {number} savings      portfolio at startAge (real = today's money)
 * @property {number} spending     annual spending in retirement, constant in real terms
 * @property {number} retireAge
 * @property {number} [startAge]   age the simulation starts (today); defaults to retireAge.
 *   From startAge to retireAge − 1 the path is in its saving years: `contribution` goes in
 *   at the start of each year, then the year's return applies.
 * @property {number} [contribution] annual saving before retirement (today's money)
 * @property {number} years        simulated years, startAge .. startAge + years
 * @property {{stock:number,bond:number,cash:number}} weights  fractions, rebalanced yearly
 * @property {number} [taxRate]    average tax rate on withdrawals
 * @property {number} [fee]        annual investment fee
 * @property {Array<{startAge:number, annual:number}>} [incomes]
 * @property {Array<{startAge:number, years:number, annual:number}>} [shocks]  fixed extra costs, e.g. premiums
 * @property {{tiers:Array<{age:number,pct:number}>, care?:{age:number,annual:number}|null, growth?:number}} [uplift]  old-age spending uplift (醫療 %) and long-term care (長照, fixed amount)
 * @property {Array<{age:number, amount:number}>} [lumps]  one-off amounts added to the portfolio at
 *   the start of that year, e.g. 勞保老年一次金; negative for a one-off expense (a car, a wedding)
 * @property {{trigger:number, cut:number}|null} [flex]  flexible spending (Guyton & Klinger's
 *   capital-preservation guardrail): in a year whose withdrawal rate (that year's full withdrawal ÷
 *   the portfolio at the start of the year) is above (1 + trigger) × the first year's rate, base
 *   spending is cut by `cut`. A year with nothing to withdraw never triggers, and, as in Guyton &
 *   Klinger, the rule stops 15 years before the end of the plan, when a falling balance is the plan
 *   working as intended rather than a warning.
 */

/**
 * @typedef {Object} PathResult
 * @property {number|null} startYear  historical start year (null for Monte Carlo)
 * @property {Float64Array} real      balance at the start of each year, length years+1
 * @property {Float64Array} nominal   same in nominal money
 * @property {number|null} ruinAge    age at which the portfolio could not fund the year
 * @property {number} earlyReturn     annualized real portfolio return of the first 10 years
 * @property {number} cutYears        years spent on reduced spending (flexible spending only)
 * @property {number|null} firstCutAge  first age with reduced spending
 * @property {Uint8Array|null} cuts    1 in each year spent on reduced spending (flexible spending only)
 */

/** Age at which the simulation starts (today, or retirement when there are no saving years). */
export function startAgeOf(plan) {
  return plan.startAge ?? plan.retireAge;
}

/** Index of the first retirement year in a path (0 when the plan starts at retirement). */
export function retireIndex(plan) {
  return Math.max(0, plan.retireAge - startAgeOf(plan));
}

/**
 * Simulate one path. Timing: withdraw at the start of the year, then apply
 * the year's return (the more conservative convention).
 * @param {Plan} plan
 * @param {{startYear:number|null, years:Array<object>}} sequence market years, length >= plan.years
 * @returns {PathResult}
 */
export function simulatePath(plan, sequence, needs = null, returns = null, cutNeeds = null) {
  const n = plan.years;
  const real = new Float64Array(n + 1);
  const nominal = new Float64Array(n + 1);
  const fee = plan.fee ?? 0;
  let b = plan.savings;
  let cpi = 1;
  let ruinAge = null;
  let cutYears = 0;
  let firstCutAge = null;
  const cuts = plan.flex ? new Uint8Array(n) : null;
  const start = startAgeOf(plan);
  const R = retireIndex(plan);
  // the guardrail is set on the first retirement year's withdrawal rate, which depends on
  // what this path has saved by then
  let flexRate = Infinity;
  const flexUntil = n - FLEX_LAST_YEARS;
  if (plan.flex && !cutNeeds) cutNeeds = cutNeedsByYear(plan, needs ?? needsByYear(plan));
  const realReturns = [];
  real[0] = b;
  nominal[0] = b;
  for (let t = 0; t < n; t++) {
    const m = sequence.years[t];
    const r = returns ? returns[t] : realPortfolioReturn(m, plan.weights, fee);
    if (t >= R && t < R + 10) realReturns.push(r);
    if (t === R && plan.flex) flexRate = flexLimitAt(plan, needs ? needs[R] : withdrawalAt(plan, plan.retireAge), b);
    if (ruinAge === null && plan.lumps) {
      for (const l of plan.lumps) if (l.age === start + t) b += l.amount;
    }
    if (ruinAge === null) {
      let need = needs ? needs[t] : withdrawalAt(plan, start + t);
      // b <= 0 only after a one-off expense took everything: no rule to apply, the path is ruined below
      if (t < flexUntil && b > 0 && need > 0 && need > flexRate * b) {
        need = cutNeeds[t];
        cutYears++;
        cuts[t] = 1;
        if (firstCutAge === null) firstCutAge = start + t;
      }
      if (need > b) {
        ruinAge = start + t;
        b = 0;
      } else {
        b = (b - need) * (1 + r);
      }
    }
    cpi *= 1 + m.inflation;
    real[t + 1] = b;
    nominal[t + 1] = b * cpi;
  }
  return {
    startYear: sequence.startYear,
    real,
    nominal,
    ruinAge,
    earlyReturn: annualized(realReturns),
    cutYears,
    firstCutAge,
    cuts,
  };
}

/** Guyton & Klinger switch the cut rule off for the last 15 years of the plan. */
export const FLEX_LAST_YEARS = 15;

/**
 * Flexible spending trigger: the withdrawal rate above which a year's base
 * spending is cut, = (1 + trigger) × the first year's withdrawal rate.
 * Infinity when flexible spending is off.
 */
export function flexRateLimit(plan, needs = null) {
  return flexLimitAt(plan, needs ? needs[retireIndex(plan)] : withdrawalAt(plan, plan.retireAge), plan.savings);
}

/** Guardrail for a path that reaches retirement with `balance` and first withdraws `first`. */
export function flexLimitAt(plan, first, balance) {
  if (!plan.flex || !(balance > 0)) return Infinity;
  const base = first > 0 ? first : plan.spending / (1 - (plan.taxRate ?? 0));
  if (!(base > 0)) return Infinity;
  return (1 + plan.flex.trigger) * (base / balance);
}

/**
 * Withdrawal in a year on reduced spending: base spending is cut by
 * plan.flex.cut; premiums, the old-age uplift and care are not.
 */
export function cutNeedsByYear(plan, needs = needsByYear(plan)) {
  const out = new Float64Array(plan.years);
  if (!plan.flex) return out.fill(NaN);
  const cut = (plan.spending * plan.flex.cut) / (1 - (plan.taxRate ?? 0));
  for (let t = 0; t < plan.years; t++) out[t] = Math.max(0, needs[t] - cut);
  return out;
}

/** Withdrawal needed in each year of the plan (same for every path). */
export function needsByYear(plan) {
  const out = new Float64Array(plan.years);
  const start = startAgeOf(plan);
  for (let t = 0; t < plan.years; t++) out[t] = withdrawalAt(plan, start + t);
  return out;
}

// Real portfolio returns per sequence, cached for the weights/fee they were computed with:
// the same sequences are re-simulated many times at different spending levels.
const returnCache = new WeakMap();
function returnsFor(sequence, plan) {
  const key = `${plan.weights.stock}|${plan.weights.bond}|${plan.weights.cash}|${plan.fee ?? 0}|${plan.years}`;
  let entry = returnCache.get(sequence);
  if (!entry || entry.key !== key) {
    const r = new Float64Array(plan.years);
    for (let t = 0; t < plan.years; t++) r[t] = realPortfolioReturn(sequence.years[t], plan.weights, plan.fee ?? 0);
    entry = { key, r };
    returnCache.set(sequence, entry);
  }
  return entry.r;
}

/** Simulate every sequence with the same plan. */
export function simulateAll(plan, sequences) {
  const needs = needsByYear(plan);
  const cutNeeds = plan.flex ? cutNeedsByYear(plan, needs) : null;
  return sequences.map((s) => simulatePath(plan, s, needs, returnsFor(s, plan), cutNeeds));
}

/**
 * Share of sequences that fund every year: the same rule as simulatePath,
 * without recording balances. Used by searches that only need the rate.
 */
export function successRateOf(plan, sequences) {
  const needs = needsByYear(plan);
  const cutNeeds = plan.flex ? cutNeedsByYear(plan, needs) : null;
  const flexUntil = plan.years - FLEX_LAST_YEARS;
  const start = startAgeOf(plan);
  const R = retireIndex(plan);
  const lumpAt = new Map();
  for (const l of plan.lumps ?? []) lumpAt.set(l.age - start, (lumpAt.get(l.age - start) ?? 0) + l.amount);
  let ok = 0;
  for (const s of sequences) {
    const r = returnsFor(s, plan);
    let b = plan.savings;
    let ruined = false;
    let flexRate = Infinity;
    for (let t = 0; t < plan.years; t++) {
      if (t === R && plan.flex) flexRate = flexLimitAt(plan, needs[R], b);
      if (lumpAt.size) b += lumpAt.get(t) ?? 0;
      const need = t < flexUntil && b > 0 && needs[t] > 0 && needs[t] > flexRate * b ? cutNeeds[t] : needs[t];
      if (need > b) { ruined = true; break; }
      b = (b - need) * (1 + r[t]);
    }
    if (!ruined) ok++;
  }
  return ok / sequences.length;
}
