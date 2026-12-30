/**
 * 亂數串流。每條串流由 (seed, name, k) 雜湊成一個 32 位元整數，再交給 mulberry32。
 * 六條：market、life、health、npc、event、dice（另有 meta 給代號與路徑編號、inputs 給 randomInputs）。
 */
import { createRng, randomInt } from '../../../src/domain/rng.js';

/** 32 位元雜湊（FNV-1a 後再 murmur3 fmix），輸入任意多個整數或字串。 */
export function hash32(...parts) {
  let h = 0x811c9dc5;
  const s = parts.map((p) => String(p)).join('\u241f');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** @returns {() => number} [0,1) */
export function streamFor(seed, name, k = 0) {
  return createRng(hash32(seed, name, k));
}

export { createRng, randomInt };

/** 依權重抽一個索引；權重全為 0 時回傳 -1。 */
export function weightedIndex(rng, weights) {
  let total = 0;
  for (const w of weights) total += w > 0 ? w : 0;
  const r = rng() * total;
  if (!(total > 0)) return -1;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    acc += w;
    if (r < acc) return i;
  }
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
  return -1;
}

/** Fisher–Yates，回傳新陣列。 */
export function shuffled(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
