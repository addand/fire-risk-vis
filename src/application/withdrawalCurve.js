import { successRateOf } from '../domain/simulate.js';
import { wilsonInterval } from '../domain/statistics.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';

/**
 * Range of spending rates (spending ÷ savings) that V4 should show: it always
 * contains the current setting and the highest rate that meets the target,
 * with room on both sides. A fixed 2%–7% axis hid the answer whenever it fell
 * below 2% (e.g. Taiwan with forward-looking returns, about 1.6%).
 * @returns {{from:number, to:number, step:number}}
 */
export function curveRange(rates, { points = 50, minSpan = 0.03 } = {}) {
  const valid = rates.filter((r) => Number.isFinite(r) && r >= 0);
  const lo0 = valid.length ? Math.min(...valid) : 0.02;
  const hi0 = valid.length ? Math.max(...valid) : 0.07;
  let from = Math.floor((lo0 * 0.6) / 0.005) * 0.005;
  let to = Math.ceil((Math.max(hi0, 0.001) * 1.4) / 0.005) * 0.005;
  if (to - from < minSpan) {
    const extra = minSpan - (to - from);
    from = Math.max(0, from - extra / 2);
    to = from + minSpan;
  }
  from = Math.max(0, Math.round(from * 1e6) / 1e6);
  to = Math.round(to * 1e6) / 1e6;
  return { from, to, step: (to - from) / points };
}

/**
 * Use case (V4): success rate as a function of the spending rate
 * (base spending ÷ savings), by default 2%–7% in 0.1% steps (51 points);
 * the controller passes a range from curveRange so the answer is on screen.
 */
export function withdrawalCurve(
  dataset,
  inputs,
  { sequences = buildSequences(dataset, inputs), from = 0.02, to = 0.07, step = 0.001, withoutIncome = false, basis = null } = {},
) {
  const base = planFromInputs(inputs);
  // spending rate = spending ÷ basis (median balance on the retirement day when the plan saves first)
  const ref = basis ?? base.savings;
  if (withoutIncome) base.incomes = [];
  const points = [];
  const count = Math.round((to - from) / step);
  for (let i = 0; i <= count; i++) {
    const rate = from + i * step;
    const spending = rate * ref;
    const s = successRateOf({ ...base, spending }, sequences);
    points.push({
      rate,
      spending,
      successRate: s,
      interval:
        inputs.source !== 'historical' ? wilsonInterval(Math.round(s * sequences.length), sequences.length) : null,
    });
  }
  return points;
}
