import { describe, it, expect } from 'vitest';
import { recenterReturns, geometricRealMean, realReturn } from '../../src/domain/returnAssumptions.js';

const years = [
  { year: 1, stock: 0.3, bond: 0.05, cash: 0.02, inflation: 0.02 },
  { year: 2, stock: -0.2, bond: 0.08, cash: 0.03, inflation: 0.03 },
  { year: 3, stock: 0.15, bond: 0.01, cash: 0.01, inflation: 0.01 },
];

describe('forward-looking re-centring', () => {
  it('moves each geometric real mean to its target', () => {
    const out = recenterReturns(years, { stock: 0.05, bond: 0, cash: 0 });
    expect(geometricRealMean(out, 'stock')).toBeCloseTo(0.05, 10);
    expect(geometricRealMean(out, 'bond')).toBeCloseTo(0, 10);
  });
  it('keeps the shape of history: same ordering of years, same inflation', () => {
    const out = recenterReturns(years, { stock: 0.05 });
    const order = (ys) => ys.map((y, i) => [realReturn(y, 'stock'), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    expect(order(out)).toEqual(order(years));
    expect(out.map((y) => y.inflation)).toEqual(years.map((y) => y.inflation));
    expect(geometricRealMean(out, 'bond')).toBeCloseTo(geometricRealMean(years, 'bond'), 12);
  });
});
