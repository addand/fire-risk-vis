import { describe, it, expect } from 'vitest';
import {
  quantile,
  successRate,
  failureCurve,
  ruinAgeDots,
  medianRuinAge,
  balanceBands,
  wilsonInterval,
  tailPaths,
  failureList,
} from '../../src/domain/statistics.js';

const path = (ruinAge, vals = [1, 1]) => ({ ruinAge, real: Float64Array.from(vals), nominal: Float64Array.from(vals) });

describe('statistics', () => {
  it('interpolates quantiles', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });
  it('computes success rate and failure CDF', () => {
    const paths = [path(null), path(null), path(62), path(65)];
    expect(successRate(paths)).toBe(0.5);
    const f = failureCurve(paths, 60, 6);
    // ruined at or before the age: the path ruined at 62 counts from 62
    expect(f.find((d) => d.age === 61).share).toBe(0);
    expect(f.find((d) => d.age === 62).share).toBe(0.25);
    expect(f.find((d) => d.age === 65).share).toBe(0.5);
    expect(f.at(-1).share).toBe(0.5);
  });
  it('builds a quantile dot plot with survivors last', () => {
    const paths = [path(70), ...Array.from({ length: 9 }, () => path(null))];
    const dots = ruinAgeDots(paths, 10);
    expect(dots[0].ruinAge).toBe(70);
    expect(dots.slice(1).every((d) => d.ruinAge === null)).toBe(true);
  });
  it('medianRuinAge ignores survivors', () => {
    expect(medianRuinAge([path(null), path(60), path(70), path(80)])).toBe(70);
    expect(medianRuinAge([path(null)])).toBeNull();
  });
  it('balance bands per age', () => {
    const bands = balanceBands([path(null, [0, 10]), path(null, [0, 20]), path(null, [0, 30])], 50);
    expect(bands[1]).toMatchObject({ age: 51, p50: 20 });
  });
  it('wilson interval contains p', () => {
    const [lo, hi] = wilsonInterval(950, 1000);
    expect(lo).toBeLessThan(0.95);
    expect(hi).toBeGreaterThan(0.95);
  });
});

describe('tailPaths', () => {
  // terminal = last value; minBalance = smallest value
  const mk = (ruinAge, vals, startYear = null) => ({ ruinAge, startYear, real: Float64Array.from(vals), nominal: Float64Array.from(vals) });

  it('includes every ruined path, ruined first by age then minBalance', () => {
    const paths = [
      mk(null, [10, 50]), mk(70, [10, 0]), mk(null, [10, 1]), mk(65, [10, 0]),
      ...Array.from({ length: 20 }, (_, i) => mk(null, [10, 100 + i])),
    ];
    const t = tailPaths(paths, { q: 0.1, max: 5 });
    expect(t.slice(0, 2).map((r) => r.ruinAge)).toEqual([65, 70]);
    expect(t.filter((r) => r.ruinAge !== null)).toHaveLength(2);
    // survivors below P10, lowest terminal first
    expect(t[2]).toMatchObject({ ruinAge: null, terminal: 1 });
  });

  it('breaks ruin-age ties by minBalance', () => {
    const t = tailPaths([mk(60, [5, 3, 0]), mk(60, [5, -1, 0])]);
    expect(t.map((r) => r.minBalance)).toEqual([-1, 0]);
  });

  it('does not truncate ruined paths beyond max', () => {
    const paths = Array.from({ length: 20 }, (_, i) => mk(60 + i, [1, 0]));
    const t = tailPaths(paths, { max: 5 });
    expect(t).toHaveLength(20);
    expect(t.every((r) => r.ruinAge !== null)).toBe(true);
  });

  it('with no failures returns only paths below the P10 terminal', () => {
    const paths = Array.from({ length: 100 }, (_, i) => mk(null, [1, i]));
    const t = tailPaths(paths, { q: 0.1, max: 15 });
    const cutoff = 9.9; // quantile of 0..99 at 0.1
    expect(t.length).toBeGreaterThan(0);
    expect(t.every((r) => r.terminal < cutoff)).toBe(true);
    expect(t.map((r) => r.terminal)).toEqual([...t.map((r) => r.terminal)].sort((a, b) => a - b));
  });
});

describe('failureList', () => {
  it('lists every ruined path sorted by age, then index', () => {
    const paths = [path(70), path(null), path(64), path(70), path(66)];
    const f = failureList(paths);
    expect(f).toHaveLength(4);
    expect(f.map((r) => [r.pathIndex, r.ruinAge])).toEqual([[2, 64], [4, 66], [0, 70], [3, 70]]);
  });
});
