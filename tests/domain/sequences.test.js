import { describe, it, expect } from 'vitest';
import { historicalSequences, blockBootstrapSequences } from '../../src/domain/sequences.js';
import { applyScenario, extremeWindow } from '../../src/domain/scenarios.js';
import { createRng } from '../../src/domain/rng.js';

const data = Array.from({ length: 10 }, (_, i) => ({
  year: 1900 + i,
  stock: (i - 5) / 10,
  bond: 0,
  cash: 0,
  inflation: 0,
}));

describe('historicalSequences', () => {
  it('creates one overlapping cycle per start year', () => {
    const s = historicalSequences(data, 4);
    expect(s).toHaveLength(7);
    expect(s[0].startYear).toBe(1900);
    expect(s[6].years.map((y) => y.year)).toEqual([1906, 1907, 1908, 1909]);
  });
});

describe('blockBootstrapSequences', () => {
  it('is deterministic for a seed', () => {
    const a = blockBootstrapSequences(data, 12, { n: 5, blockLength: 3, seed: 42 });
    const b = blockBootstrapSequences(data, 12, { n: 5, blockLength: 3, seed: 42 });
    expect(a).toEqual(b);
  });
  it('draws contiguous (circular) blocks', () => {
    const [s] = blockBootstrapSequences(data, 6, { n: 1, blockLength: 3, seed: 7 });
    const ys = s.years.map((y) => y.year);
    for (const start of [0, 3]) {
      expect((ys[start + 1] - 1900) % 10).toBe((ys[start] - 1900 + 1) % 10);
      expect((ys[start + 2] - 1900) % 10).toBe((ys[start] - 1900 + 2) % 10);
    }
  });
  it('rng is uniform-ish', () => {
    const r = createRng(1);
    let s = 0;
    for (let i = 0; i < 10000; i++) s += r();
    expect(s / 10000).toBeGreaterThan(0.48);
    expect(s / 10000).toBeLessThan(0.52);
  });
});

describe('scenarios', () => {
  const seqs = historicalSequences(data, 5);
  it('replays a historical stretch at the start of every path', () => {
    const out = applyScenario(seqs, { kind: 'replay', fromYear: 1900, length: 2 }, data);
    for (const s of out) expect(s.years.slice(0, 2).map((y) => y.year)).toEqual([1900, 1901]);
    expect(out[3].years[2].year).toBe(1905);
  });
  it('finds the worst and best windows', () => {
    expect(extremeWindow(data, 2, -1).map((y) => y.year)).toEqual([1900, 1901]);
    expect(extremeWindow(data, 2, +1).map((y) => y.year)).toEqual([1908, 1909]);
  });
  it('scales stock volatility around the mean', () => {
    const out = applyScenario(seqs, { kind: 'volatility', factor: 2 }, data);
    const mean = data.reduce((s, d) => s + d.stock, 0) / data.length;
    expect(out[0].years[0].stock).toBeCloseTo(mean + 2 * (data[0].stock - mean));
  });
});
