import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS } from '../../src/application/inputs.js';
import { runSimulation } from '../../src/application/runSimulation.js';
import { findMaxWithdrawal } from '../../src/application/findMaxWithdrawal.js';
import { withdrawalCurve } from '../../src/application/withdrawalCurve.js';
import { compareScenarios, scenariosFor } from '../../src/application/compareScenarios.js';
import { buildSequences } from '../../src/application/buildSequences.js';

// Real Shiller data, produced by scripts/preprocess_shiller.py
const dataset = JSON.parse(readFileSync(new URL('../../public/data/us_shiller_annual.json', import.meta.url)));

describe('runSimulation on Shiller data', () => {
  it('uses every overlapping 30-year cycle', () => {
    const r = runSimulation(dataset, DEFAULT_INPUTS);
    expect(r.pathCount).toBe(dataset.years.length - 30 + 1);
    expect(r.bands).toHaveLength(31);
  });

  it('4% rule, 30 years, 75/25 is in the familiar 90–100% range', () => {
    const r = runSimulation(dataset, { ...DEFAULT_INPUTS, stockPct: 75, bondPct: 25, feePct: 0 });
    expect(r.successRate).toBeGreaterThan(0.9);
    expect(r.successRate).toBeLessThanOrEqual(1);
  });

  it('Monte Carlo is reproducible for a seed', () => {
    const inp = { ...DEFAULT_INPUTS, source: 'mc', mcPaths: 300 };
    expect(runSimulation(dataset, inp).successRate).toBe(runSimulation(dataset, inp).successRate);
  });
});

describe('findMaxWithdrawal', () => {
  it('returns the largest spending that still meets the target', () => {
    const seqs = buildSequences(dataset, DEFAULT_INPUTS);
    const best = findMaxWithdrawal(dataset, DEFAULT_INPUTS, 0.95, { sequences: seqs });
    expect(best.successRate).toBeGreaterThanOrEqual(0.95);
    const above = runSimulation(dataset, { ...DEFAULT_INPUTS, spending: best.spending + 200 }, seqs);
    expect(above.successRate).toBeLessThan(0.95);
  });
});

describe('withdrawalCurve', () => {
  it('has 51 points and is non-increasing', () => {
    const pts = withdrawalCurve(dataset, DEFAULT_INPUTS);
    expect(pts).toHaveLength(51);
    for (let i = 1; i < pts.length; i++) expect(pts[i].successRate).toBeLessThanOrEqual(pts[i - 1].successRate);
  });
});

describe('compareScenarios', () => {
  it('a 1929–31 replay is worse than normal', () => {
    const rows = compareScenarios(dataset, DEFAULT_INPUTS);
    const normal = rows.find((r) => r.id === 'normal');
    const crash = rows.find((r) => r.id === 'crash1929');
    expect(crash.successRate).toBeLessThan(normal.successRate);
  });
});

describe('Taiwan dataset', () => {
  const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_annual.json', import.meta.url)));
  const twInputs = { ...DEFAULT_INPUTS, datasetId: 'tw', savings: 30_000_000, spending: 1_200_000, source: 'historical' };

  it('covers 1975 onward with about 22 thirty-year cycles', () => {
    expect(tw.firstYear).toBe(1975);
    const r = runSimulation(tw, twInputs);
    expect(r.pathCount).toBe(tw.years.length - 30 + 1);
    expect(r.ruinDots).toHaveLength(r.pathCount); // one dot per cycle
  });

  it('1990 bubble replay is worse than normal', () => {
    const rows = compareScenarios(tw, twInputs, scenariosFor('tw'));
    expect(rows.find((r) => r.id === 'crash1990').successRate).toBeLessThanOrEqual(rows.find((r) => r.id === 'normal').successRate);
  });
});
