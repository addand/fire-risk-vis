import { describe, it, expect } from 'vitest';
import { realReturn, heatmapRows, foldBands } from '../../src/ui/learnCharts.js';

describe('learnCharts data helpers', () => {
  it('realReturn removes inflation', () => {
    expect(realReturn(0.1, 0.1)).toBeCloseTo(0, 12);
    expect(realReturn(0.05, 0.02)).toBeCloseTo(1.05 / 1.02 - 1, 12);
  });

  it('heatmapRows gives three real-return rows and an inflation row per year', () => {
    const years = [
      { year: 2000, stock: -0.4, bond: 0.05, cash: 0.04, inflation: 0.02 },
      { year: 2001, stock: 0.2, bond: 0.03, cash: 0.02, inflation: 0.0 },
    ];
    const rows = heatmapRows(years);
    expect(rows.map((r) => r.id)).toEqual(['stock', 'bond', 'cash', 'inflation']);
    expect(rows[0].cells[0].value).toBeCloseTo(0.6 / 1.02 - 1, 12);
    expect(rows[3].cells.map((c) => c.value)).toEqual([0.02, 0.0]);
  });

  it('foldBands keeps a range and sums the rest into one bar', () => {
    const bands = ['55–59歲', '60–64歲', '65–69歲', '70–74歲', '75–79歲', '80–84歲'];
    const shares = [0.2, 0.5, 0.2, 0.05, 0.03, 0.02];
    const out = foldBands(bands, shares, '55–59歲', '70–74歲');
    expect(out.map((d) => d.band)).toEqual(['55–59歲', '60–64歲', '65–69歲', '70–74歲', '75歲以上']);
    expect(out[4].share).toBeCloseTo(0.05, 12);
  });
});
