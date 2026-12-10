import { simulateAll } from '../domain/simulate.js';
import { successRate, wilsonInterval } from '../domain/statistics.js';
import { planFromInputs } from './inputs.js';
import { buildSequences } from './buildSequences.js';

/**
 * Use case (V4): success rate as a function of the withdrawal rate,
 * default 2%–7% in 0.1% steps (51 points).
 */
export function withdrawalCurve(
  dataset,
  inputs,
  { sequences = buildSequences(dataset, inputs), from = 0.02, to = 0.07, step = 0.001, withoutIncome = false } = {},
) {
  const base = planFromInputs(inputs);
  if (withoutIncome) base.incomes = [];
  const points = [];
  const count = Math.round((to - from) / step);
  for (let i = 0; i <= count; i++) {
    const rate = from + i * step;
    const spending = rate * base.savings;
    const s = successRate(simulateAll({ ...base, spending }, sequences));
    points.push({
      rate,
      spending,
      successRate: s,
      interval:
        inputs.source === 'mc' ? wilsonInterval(Math.round(s * sequences.length), sequences.length) : null,
    });
  }
  return points;
}
