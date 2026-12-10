import { describe, it, expect } from 'vitest';
import {
  quantile,
  successRate,
  failureCurve,
  ruinAgeDots,
  medianRuinAge,
  balanceBands,
  wilsonInterval,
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
    expect(f.find((d) => d.age === 62).share).toBe(0);
    expect(f.find((d) => d.age === 63).share).toBe(0.25);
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
