import { createRng } from '../domain/rng.js';

/**
 * Icon-array layout for the learn page demo.
 * Returns n cells; `fail` of them are ruined. "sorted" puts ruined icons last
 * (easy to count); "scattered" spreads them over fixed random slots (conveys
 * that you cannot know which future you get). The scatter order depends only
 * on `seed`, so moving the slider adds or removes one icon at a time.
 */
export function iconLayout(n, fail, layout, seed = 1) {
  const f = Math.max(0, Math.min(n, Math.round(fail)));
  if (layout === 'scattered') {
    const rand = createRng(seed);
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const ruinedSlots = new Set(order.slice(0, f));
    return Array.from({ length: n }, (_, slot) => ({ id: slot, slot, ruined: ruinedSlots.has(slot) }));
  }
  return Array.from({ length: n }, (_, slot) => ({ id: slot, slot, ruined: slot >= n - f }));
}
