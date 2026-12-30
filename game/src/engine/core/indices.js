/** 健康與幸福的每年更新。 */
import { V, clamp, clampIndex } from '../config/assumptions.js';
import { timedSum, lifestyleRatio } from './finance.js';
import { randomInt } from './streams.js';

export function naturalDecay(age) {
  for (const [below, d] of V.health.decay) if (age < below) return d;
  return V.health.decay[V.health.decay.length - 1][1];
}

/** 幸福對健康衰退的倍率：clamp(1 − 0.01 × (幸福 − 50), 0.5, 1.5)。 */
export function happinessDecayFactor(happiness) {
  return clamp(1 - V.health.happinessFactor * (happiness - 50), 0.5, 1.5);
}

/** 第 yi 年的健康更新（就地改 state.indices.health），回傳變化量。rng = health 串流。 */
export function updateHealth(state, rng, age, yi) {
  const before = state.indices.health;
  let mult = happinessDecayFactor(state.indices.happiness);
  if (state.care) mult *= V.health.careDecayMult[state.care] ?? 1;
  mult *= Math.max(0, 1 + timedSum(state, 'healthDecayMult', yi));
  const span = V.health.noiseMax - V.health.noiseMin + 1;
  const noise = V.health.noiseMin + randomInt(rng, span);
  const perYear = timedSum(state, 'healthPerYear', yi);
  state.indices.health = clampIndex(before - naturalDecay(age) * mult + noise + perYear);
  return state.indices.health - before;
}

/** 幸福拉回的目標：50 + 10 × log2(花費比)，夾在 40–60。 */
export function happinessTarget(state) {
  const T = V.happiness.spendTarget;
  const r = Math.max(1e-6, lifestyleRatio(state));
  return clamp(T.base + T.perDoubling * Math.log2(r), T.min, T.max);
}

/** 第 yi 年的幸福更新：往花費決定的目標拉回 15%，加限時效果。 */
export function updateHappiness(state, yi) {
  const before = state.indices.happiness;
  const next = before + (happinessTarget(state) - before) * V.happiness.regress + timedSum(state, 'happinessPerYear', yi);
  state.indices.happiness = clampIndex(next);
  return state.indices.happiness - before;
}
