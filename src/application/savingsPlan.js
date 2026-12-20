import { successRateOf } from '../domain/simulate.js';
import { planFromInputs, savingYears, currentAgeOf } from './inputs.js';
import { buildSequences } from './buildSequences.js';
import { assetsFor, TEMPLATES, matchingTemplate, mixText, stockShare } from './assets.js';
import { FORWARD_SOURCES, sourcePatch } from './forwardAssumptions.js';

/**
 * The same plan under each institution's forward-looking returns (V0): how
 * much the answer depends on whose forecast is used.
 */
export function compareForwardSources(dataset, inputs, target) {
  if (dataset.id !== 'tw') return null;
  return FORWARD_SOURCES.map((s) => {
    const inp = { ...inputs, returnMode: 'forward', ...sourcePatch(s) };
    const seqs = buildSequences(dataset, inp);
    return {
      id: s.id,
      label: s.label,
      tone: s.tone,
      successRate: successRateOf(planFromInputs(inp), seqs),
      required: findRequiredSaving(dataset, inp, target, { sequences: seqs }),
    };
  });
}

/**
 * Use cases for the saving years: how much to save each month from today,
 * which asset mix needs the least saving, and the balance to have at
 * each milestone age to stay on track.
 *
 * The success rate does not fall as the monthly saving rises (more money in,
 * same returns), so a bisection finds the smallest saving that meets the target.
 */

/** Round monthly steps the answers are given in. */
export function savingStep(inputs) {
  return inputs.datasetId === 'us' ? 10 : 100;
}

/**
 * Smallest monthly saving (today's money) whose success rate is >= target.
 * @returns {{monthly:number, successRate:number, reachable:boolean}|null} null when
 *   there are no saving years (today is the retirement day)
 */
export function findRequiredSaving(dataset, inputs, target, { sequences = null, step = savingStep(inputs), cap = 1e8 } = {}) {
  if (savingYears(inputs) === 0) return null;
  const seqs = sequences ?? buildSequences(dataset, inputs);
  const base = planFromInputs({ ...inputs, monthlySave: 0 });
  const rateAt = (m) => successRateOf({ ...base, contribution: m * 12 }, seqs);
  const r0 = rateAt(0);
  if (r0 >= target) return { monthly: 0, successRate: r0, reachable: true };
  let lo = 0;
  let hi = Math.max(1000, base.spending / 12);
  while (rateAt(hi) < target) {
    lo = hi;
    hi *= 2;
    // a plan that fails even with an absurd saving (e.g. one saving year and a huge one-off expense)
    if (hi > cap) return { monthly: cap, successRate: rateAt(cap), reachable: false };
  }
  while (hi - lo > step) {
    const mid = (lo + hi) / 2;
    if (rateAt(mid) >= target) hi = mid;
    else lo = mid;
  }
  let monthly = Math.ceil(hi / step) * step;
  // the bisection stops within one step of the edge; the round amount below may still pass
  while (monthly - step >= 0 && rateAt(monthly - step) >= target) monthly -= step;
  return { monthly, successRate: rateAt(monthly), reachable: true };
}

/**
 * Mixes to compare (V11): the person's own mix and the ready-made templates
 * (Taiwan data). A template equal to the current mix is marked current
 * instead of being listed twice. Each item carries the input patch that
 * switches to it.
 */
export function allocationCandidates(inputs) {
  const own = Object.fromEntries(assetsFor(inputs.datasetId).map((a) => [a.pct, Number(inputs[a.pct]) || 0]));
  const same = matchingTemplate(inputs);
  const templates = inputs.datasetId === 'tw' ? TEMPLATES : [];
  const items = [];
  if (!same) items.push({ id: 'current', label: '你的組合', note: '左側設定的比例', patch: own, current: true });
  for (const t of templates) items.push({ id: t.id, label: t.label, note: t.note, patch: { ...t.mix }, current: t === same });
  return items.map((it) => {
    const inp = { ...inputs, ...it.patch };
    return { ...it, mixText: mixText(inp), stockShare: stockShare(inp) };
  });
}

/**
 * Required monthly saving for each mix (V11). The same return sequences are
 * used for every mix, so the differences come from the mix alone.
 * `best` is the mix with the smallest saving (the lower stock share on a tie).
 */
export function compareAllocations(dataset, inputs, target, { sequences = null } = {}) {
  if (savingYears(inputs) === 0) return null;
  const seqs = sequences ?? buildSequences(dataset, inputs);
  const items = allocationCandidates(inputs).map((it) => {
    const inp = { ...inputs, ...it.patch };
    const req = findRequiredSaving(dataset, inp, target, { sequences: seqs });
    return {
      ...it,
      monthly: req.monthly,
      reachable: req.reachable,
      // success rate if the planned monthly saving stays the same
      successRate: successRateOf(planFromInputs(inp), seqs),
    };
  });
  const ok = items.filter((p) => p.reachable);
  const best = ok.length
    ? ok.reduce((a, b) => (b.monthly < a.monthly || (b.monthly === a.monthly && b.stockShare < a.stockShare) ? b : a))
    : null;
  return { items, best, current: items.find((p) => p.current) ?? null };
}

/**
 * Milestone ages: every `every` years from today until retirement, plus the
 * retirement age itself.
 */
export function milestoneAges(inputs, every = 5) {
  const start = currentAgeOf(inputs);
  const ages = [start];
  for (let a = start + every; a < inputs.retireAge; a += every) ages.push(a);
  if (inputs.retireAge > start) ages.push(inputs.retireAge);
  return ages;
}

/**
 * The safety line: for each milestone age, the smallest balance that keeps
 * the success rate (from that age on) >= target if the planned monthly
 * saving continues until retirement. Being above it at a check-up means the
 * plan is on track; below it, the saving or the plan has to change.
 * One-off amounts before that age are treated as already happened.
 * `bands` (V1's balance bands) adds where the plan is expected to be.
 * @returns {Array<{age:number, required:number|null, p25?:number, p50?:number, p75?:number}>}
 */
export function savingMilestones(dataset, inputs, target, { every = 5, bands = null, step = null } = {}) {
  if (savingYears(inputs) === 0) return [];
  const unit = step ?? (inputs.datasetId === 'us' ? 1_000 : 10_000);
  return milestoneAges(inputs, every).map((age) => {
    const at = { ...inputs, currentAge: age };
    let seqs;
    try {
      seqs = buildSequences(dataset, at);
    } catch {
      return { age, required: null };
    }
    const base = planFromInputs({ ...at, savings: 0 });
    const rateAt = (b) => successRateOf({ ...base, savings: b }, seqs);
    let required = 0;
    if (rateAt(0) < target) {
      let lo = 0;
      let hi = Math.max(unit, base.spending * 10);
      let reachable = true;
      while (rateAt(hi) < target) {
        lo = hi;
        hi *= 2;
        if (hi > 1e12) { reachable = false; break; }
      }
      if (!reachable) return { age, required: null, ...bandAt(bands, age) };
      while (hi - lo > unit) {
        const mid = (lo + hi) / 2;
        if (rateAt(mid) >= target) hi = mid;
        else lo = mid;
      }
      required = Math.ceil(hi / unit) * unit;
      while (required - unit >= 0 && rateAt(required - unit) >= target) required -= unit;
    }
    return { age, required, ...bandAt(bands, age) };
  });
}

function bandAt(bands, age) {
  const b = bands?.find((x) => x.age === age);
  return b ? { p25: b.p25, p50: b.p50, p75: b.p75 } : {};
}

// round monthly steps, the same as the one-click variants (explore.js)
const LEVER_STEPS = {
  tw: { less: 10_000, lessText: '1 萬' },
  us: { less: 300, lessText: '$300' },
};

/**
 * What lowers the monthly saving most: retiring a year later, spending a
 * round amount less each month in retirement, or the cheapest mix from the
 * mix comparison. Each lever is an input patch, so it can be applied.
 */
export function savingLevers(dataset, inputs, target, { sequences = null, base = null, best = null } = {}) {
  if (savingYears(inputs) === 0) return [];
  const seqs = sequences ?? buildSequences(dataset, inputs);
  const now = base ?? findRequiredSaving(dataset, inputs, target, { sequences: seqs });
  const step = LEVER_STEPS[inputs.datasetId] ?? LEVER_STEPS.tw;
  const levers = [];
  // the plan still ends at the same age, so the simulated years (and sequences) stay the same
  if (inputs.planEndAge - (inputs.retireAge + 1) >= 1) {
    levers.push({ id: 'later', label: '晚 1 年退休', patch: { retireAge: inputs.retireAge + 1 } });
  }
  if (inputs.spending > step.less * 12) {
    levers.push({ id: 'spendLess', label: `退休後每月少花 ${step.lessText}`, patch: { spending: inputs.spending - step.less * 12 } });
  }
  if (best && !best.current) {
    levers.push({ id: 'mix', label: `改用「${best.label}」（${best.mixText}）`, patch: best.patch });
  }
  return levers.map((l) => {
    const r = findRequiredSaving(dataset, { ...inputs, ...l.patch }, target, { sequences: seqs });
    return { ...l, monthly: r.monthly, reachable: r.reachable, saves: now.monthly - r.monthly };
  });
}
