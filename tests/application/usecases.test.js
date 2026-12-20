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

describe('acceptance baseline: DEFAULT_INPUTS on Shiller data', () => {
  const r = runSimulation(dataset, DEFAULT_INPUTS);
  it('126 cycles starting 1871–1996, success 96.8%', () => {
    expect(r.pathCount).toBe(126);
    expect(r.paths[0].startYear).toBe(1871);
    expect(r.paths.at(-1).startYear).toBe(1996);
    expect(r.successRate).toBeCloseTo(122 / 126, 10);
  });
  it('lists the four failures in age order', () => {
    expect(r.failures.map((f) => [f.startYear, f.ruinAge])).toEqual([[1966, 64], [1965, 66], [1969, 66], [1968, 67]]);
    expect(r.earliestRuinAge).toBe(64);
    expect(r.medianRuinAge).toBe(66);
  });
  it('failure curve steps at the ruin ages, aligned with the rug', () => {
    const at = (age) => r.failureCurve.find((d) => d.age === age).share;
    expect(at(63)).toBe(0);
    expect(at(64)).toBeCloseTo(1 / 126, 12);
    expect(at(66)).toBeCloseTo(3 / 126, 12);
    expect(at(67)).toBeCloseTo(4 / 126, 12);
  });
  it('tail starts with 1966 and contains every failure', () => {
    expect(r.tail[0].startYear).toBe(1966);
    expect(r.worstPathIndex).toBe(r.tail[0].pathIndex);
    const tailIdx = new Set(r.tail.map((t) => t.pathIndex));
    for (const f of r.failures) expect(tailIdx.has(f.pathIndex)).toBe(true);
    expect(r.worstFirstDecadeReturn).toBe(r.paths[r.worstPathIndex].earlyReturn);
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
  const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
  const twInputs = { ...DEFAULT_INPUTS, datasetId: 'tw', usStockPct: 60, twStockPct: 20, usBondPct: 15, cashPct: 5, savings: 30_000_000, spending: 1_200_000, source: 'historical' };

  it('covers 1975 onward with about 22 thirty-year cycles', () => {
    expect(tw.firstYear).toBe(1975);
    const r = runSimulation(tw, twInputs);
    expect(r.pathCount).toBe(tw.years.length - 30 + 1);
    expect(r.failures.length).toBeLessThan(r.pathCount);
  });

  it('1990 bubble replay is worse than normal', () => {
    const rows = compareScenarios(tw, twInputs, scenariosFor('tw'));
    expect(rows.find((r) => r.id === 'crash1990').successRate).toBeLessThanOrEqual(rows.find((r) => r.id === 'normal').successRate);
  });
});

describe('Taiwan persona (the site landing state)', async () => {
  const { INITIAL_INPUTS, taiwanBenefits } = await import('../../src/application/inputs.js');
  const { cashflowTable } = await import('../../src/application/cashflowTable.js');
  const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
  const inp = { ...INITIAL_INPUTS, mcPaths: 400 };

  it('derives 勞保、國保、勞退 from years and salary', () => {
    const b = taiwanBenefits(inp);
    expect(b.statutoryAge).toBe(65);
    expect(b.liMonthly).toBeCloseTo(45_800 * 30 * 0.0155);
    expect(b.npYears).toBe(10); // 55–64 in 國保
    expect(b.lpMonthly).toBeGreaterThan(0);
  });

  it('simulates from today to the plan-end age, saving until retirement', () => {
    const r = runSimulation(tw, inp);
    expect(r.plan.years).toBe(INITIAL_INPUTS.planEndAge - INITIAL_INPUTS.currentAge);
    expect(r.retireIndex).toBe(INITIAL_INPUTS.retireAge - INITIAL_INPUTS.currentAge);
    expect(r.failureCurve[0].age).toBe(INITIAL_INPUTS.retireAge);
    expect(r.longevity.outliveShare).toBeLessThanOrEqual(1 - r.successRate + 1e-12);
  });

  it('forward-looking returns lower the spending that meets the goal', () => {
    const hist = findMaxWithdrawal(tw, inp, inp.target);
    const fwd = findMaxWithdrawal(tw, { ...inp, returnMode: 'forward' }, inp.target);
    expect(fwd.spending).toBeLessThan(hist.spending);
  });

  it('cash-flow table withdrawal = needs − income', () => {
    const { rows } = cashflowTable(inp);
    const r = rows.find((x) => x.age === 80);
    expect(r.withdrawal).toBeCloseTo(Math.max(0, r.spending + r.uplift + r.care + r.costs - r.income));
    expect(r.uplift).toBeCloseTo(inp.spending * 0.45);
    expect(r.care).toBeCloseTo(22_000 * 12);
  });

  it('adds the old-age spending scenarios to the stress test', () => {
    const rows = compareScenarios(tw, inp, scenariosFor('tw', inp));
    const normal = rows.find((x) => x.id === 'normal');
    expect(rows.find((x) => x.id === 'upliftEarly').successRate).toBeLessThanOrEqual(normal.successRate);
    expect(rows.find((x) => x.id === 'medInflation').successRate).toBeLessThanOrEqual(normal.successRate);
  });
});

describe('flexible spending and the late-crash scenarios', async () => {
  const { flexComparison } = await import('../../src/application/runSimulation.js');
  it('flex never lowers the success rate and reports how often it bites', () => {
    const on = { ...DEFAULT_INPUTS, flexEnabled: true };
    const r = runSimulation(dataset, on);
    expect(r.flex.cutShare).toBeGreaterThan(0);
    expect(r.flex.cutShare).toBeLessThanOrEqual(1);
    expect(r.successRate).toBeGreaterThanOrEqual(runSimulation(dataset, DEFAULT_INPUTS).successRate);
    expect(runSimulation(dataset, DEFAULT_INPUTS).flex).toBeNull();
  });
  it('flexComparison matches running with flex on', () => {
    const seqs = buildSequences(dataset, DEFAULT_INPUTS);
    const r = runSimulation(dataset, { ...DEFAULT_INPUTS, flexEnabled: true });
    expect(flexComparison(DEFAULT_INPUTS, seqs).successRate).toBeCloseTo(r.successRate, 12);
  });
  it('adds the 2022 and age-75 rows, and drops age 75 when it is past the horizon', () => {
    const ids = compareScenarios(dataset, DEFAULT_INPUTS).map((r) => r.id);
    expect(ids).toContain('both2022');
    const short = compareScenarios(dataset, { ...DEFAULT_INPUTS, retireAge: 60, years: 10 }).map((r) => r.id);
    expect(short).not.toContain('late2008');
  });
});
