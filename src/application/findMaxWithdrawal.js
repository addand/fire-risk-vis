import { successRateOf } from '../domain/simulate.js';
import { withdrawalAt } from '../domain/cashflows.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';

/**
 * Use case (T4): the highest annual spending whose success rate is still
 * >= target. Success rate is monotonically non-increasing in spending, so
 * a bisection over [0, upper] converges.
 * `rate` is the base-spending rate (spending ÷ savings). `firstWithdrawal`
 * is what actually leaves the portfolio in the first year at that spending
 * (plus premiums, uplift and tax, minus income), and `firstRate` its share
 * of savings: the two differ, so they are reported separately.
 * @returns {{spending:number, rate:number, successRate:number, firstWithdrawal:number, firstRate:number}}
 */
export function findMaxWithdrawal(
  dataset,
  inputs,
  target,
  { sequences = buildSequences(dataset, inputs), step = 100, iterations = 30, basis = null } = {},
) {
  const base = planFromInputs(inputs);
  // rates are measured against `basis` (the median balance on the retirement day when the
  // plan has saving years); with no saving years it is today's savings
  const ref = basis ?? base.savings;
  const rateAt = (spending) => successRateOf({ ...base, spending }, sequences);
  let lo = 0;
  let hi = Math.max(ref * 0.2, base.spending * 2, 1000);
  const first = (spending) => withdrawalAt({ ...base, spending }, base.retireAge);
  const pack = (spending) => ({
    spending,
    rate: ref > 0 ? spending / ref : 0,
    successRate: rateAt(spending),
    firstWithdrawal: first(spending),
    firstRate: ref > 0 ? first(spending) / ref : 0,
  });
  if (rateAt(lo) < target) return pack(0);
  // with target 0 (or a plan that never fails) every spending passes: stop at a cap
  for (let k = 0; k < 40 && rateAt(hi) >= target; k++) hi *= 2;
  for (let i = 0; i < iterations && hi - lo > step; i++) {
    const mid = (lo + hi) / 2;
    if (rateAt(mid) >= target) lo = mid;
    else hi = mid;
  }
  return pack(Math.floor(lo / step) * step);
}
