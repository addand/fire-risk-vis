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
  { sequences = buildSequences(dataset, inputs), step = 100, iterations = 30 } = {},
) {
  const base = planFromInputs(inputs);
  const rateAt = (spending) => successRateOf({ ...base, spending }, sequences);
  let lo = 0;
  let hi = Math.max(base.savings * 0.2, base.spending * 2);
  const first = (spending) => withdrawalAt({ ...base, spending }, base.retireAge);
  const pack = (spending) => ({
    spending,
    rate: base.savings > 0 ? spending / base.savings : 0,
    successRate: rateAt(spending),
    firstWithdrawal: first(spending),
    firstRate: base.savings > 0 ? first(spending) / base.savings : 0,
  });
  if (rateAt(lo) < target) return pack(0);
  while (rateAt(hi) >= target) hi *= 2;
  for (let i = 0; i < iterations && hi - lo > step; i++) {
    const mid = (lo + hi) / 2;
    if (rateAt(mid) >= target) lo = mid;
    else hi = mid;
  }
  return pack(Math.floor(lo / step) * step);
}
