import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { cholesky, fitLogReturns, studentTSequences } from '../../src/domain/parametric.js';
import { overseasIncomeByYear } from '../../src/domain/overseasIncome.js';
import { simulatePath } from '../../src/domain/simulate.js';
import { INITIAL_INPUTS, planFromInputs, buildSequences, runSimulation, marketYearsFor } from '../../src/application/index.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const KEYS = ['usStock', 'twStock', 'usBond', 'cash'];

describe('Cholesky', () => {
  it('L Lᵀ gives back the matrix', () => {
    const A = [[4, 2, 0.4], [2, 5, 1], [0.4, 1, 3]];
    const L = cholesky(A);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += L[i][k] * L[j][k];
      expect(s).toBeCloseTo(A[i][j], 12);
    }
  });
});

describe('multivariate Student-t paths', () => {
  const market = marketYearsFor(tw, INITIAL_INPUTS);
  const seqs = studentTSequences(market, 50, { n: 400, seed: 7, df: 5, keys: KEYS });
  const sample = seqs.flatMap((s) => s.years);
  const fitted = fitLogReturns(market, KEYS);
  const simulated = fitLogReturns(sample, KEYS);

  it('is reproducible with the same seed', () => {
    const again = studentTSequences(market, 50, { n: 400, seed: 7, df: 5, keys: KEYS });
    expect(again[3].years[10].usStock).toBe(seqs[3].years[10].usStock);
  });
  it('keeps the historical mean log real returns, volatilities and correlations (approximately)', () => {
    for (let i = 0; i < KEYS.length; i++) {
      expect(simulated.mu[i]).toBeCloseTo(fitted.mu[i], 2);
      expect(Math.sqrt(simulated.cov[i][i])).toBeCloseTo(Math.sqrt(fitted.cov[i][i]), 1);
    }
    const corr = (f, i, j) => f.cov[i][j] / Math.sqrt(f.cov[i][i] * f.cov[j][j]);
    expect(Math.abs(corr(simulated, 0, 1) - corr(fitted, 0, 1))).toBeLessThan(0.05);
  });
  it('has fatter tails than history: some years worse than any in the sample', () => {
    const worstHist = Math.min(...market.map((m) => m.twStock));
    expect(sample.some((m) => m.twStock < worstHist)).toBe(true);
  });
  it('runs the whole site with source = student, for plans longer than the data', () => {
    const inp = { ...INITIAL_INPUTS, source: 'student', currentAge: 25, planEndAge: 100, mcPaths: 300 };
    const r = runSimulation(tw, inp);
    expect(r.plan.years).toBe(75);
    expect(r.successRate).toBeGreaterThan(0);
    expect(r.successRate).toBeLessThanOrEqual(1);
  });
});

describe('overseas income (最低稅負制 warning)', () => {
  const Y = { usStock: 'usDivYield' };
  const flatYear = (r) => ({ usStock: r, cash: 0, inflation: 0, usDivYield: 0.02, fxChange: 0 });
  it('a hold-only year has only the dividend; selling realizes the gain at average cost', () => {
    const plan = { weights: { usStock: 1 }, fee: 0 };
    // invested 100, grows 50% to 150; then 60 is withdrawn, 90 stays invested
    const seq = { years: [flatYear(0.5), flatYear(0)] };
    const path = { real: Float64Array.from([100, 150, 90]), ruinAge: null };
    const inc = overseasIncomeByYear(plan, seq, path, Y);
    expect(inc[0]).toBeCloseTo(100 * 0.02, 10);
    // basis 100 + 0.7 × 2 = 101.4 on a holding of 150; selling 60 realizes 60 × (1 − 101.4/150)
    expect(inc[1]).toBeCloseTo(60 * (1 - 101.4 / 150) + 90 * 0.02, 10);
  });
  it('the Taiwan persona gets a share of paths for the warning', () => {
    const inp = { ...INITIAL_INPUTS, mcPaths: 300 };
    const r = runSimulation(tw, inp);
    expect(r.overseas.reportShare).toBeGreaterThanOrEqual(0);
    expect(r.overseas.reportShare).toBeLessThanOrEqual(1);
    expect(r.overseas.deductionShare).toBeLessThanOrEqual(r.overseas.reportShare);
    // a plan without US assets has nothing to report
    expect(runSimulation(tw, { ...inp, usStockPct: 0, usBondPct: 0, twStockPct: 80, cashPct: 20 }).overseas).toBeNull();
  });
  it('uses the path the simulation produced', () => {
    const inp = { ...INITIAL_INPUTS, mcPaths: 50 };
    const plan = planFromInputs(inp);
    const seqs = buildSequences(tw, inp);
    const p = simulatePath(plan, seqs[0]);
    const inc = overseasIncomeByYear(plan, seqs[0], p, { usStock: 'usDivYield', usBond: 'usBondYield' });
    expect(inc.every((v) => v >= 0)).toBe(true); // losses never push a year below its dividends
  });
});
