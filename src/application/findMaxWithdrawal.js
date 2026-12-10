import { simulateAll } from '../domain/simulate.js';
import { successRate } from '../domain/statistics.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';

/**
 * Use case (T4): the highest annual spending whose success rate is still
 * >= target. Success rate is monotonically non-increasing in spending, so
 * a bisection over [0, upper] converges.
 * @returns {{spending:number, rate:number, successRate:number}}
 */
export function findMaxWithdrawal(
  dataset,
  inputs,
  target,
  { sequences = buildSequences(dataset, inputs), step = 100, iterations = 30 } = {},
) {
  const base = planFromInputs(inputs);
  const rateAt = (spending) => successRate(simulateAll({ ...base, spending }, sequences));
  let lo = 0;
  let hi = Math.max(base.savings * 0.2, base.spending * 2);
  if (rateAt(lo) < target) return { spending: 0, rate: 0, successRate: rateAt(0) };
  while (rateAt(hi) >= target) hi *= 2;
  for (let i = 0; i < iterations && hi - lo > step; i++) {
    const mid = (lo + hi) / 2;
    if (rateAt(mid) >= target) lo = mid;
    else hi = mid;
  }
  const spending = Math.floor(lo / step) * step;
  return { spending, rate: spending / base.savings, successRate: rateAt(spending) };
}
