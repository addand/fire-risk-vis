import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { planFromInputs, taiwanBenefits } from '../../src/application/inputs.js';
import { RETIRE_TODAY_TW as INITIAL_INPUTS } from '../fixtures.js';
import { runSimulation } from '../../src/application/runSimulation.js';
import { findMaxWithdrawal } from '../../src/application/findMaxWithdrawal.js';
import { withdrawalCurve, curveRange } from '../../src/application/withdrawalCurve.js';
import { buildSequences } from '../../src/application/buildSequences.js';
import { cashflowTable } from '../../src/application/cashflowTable.js';
import { successRateOf, simulatePath } from '../../src/domain/simulate.js';
import { sequenceStats } from '../../src/adapters/presenters/chartViewModels.js';
import { sequenceHint } from '../../src/adapters/presenters/chartTitles.js';
import { presentComparison } from '../../src/adapters/presenters/summaryPresenter.js';
import { incomeAmountAt } from '../../src/domain/cashflows.js';
import { applyScenario } from '../../src/domain/scenarios.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const money = (v) => `NT$${Math.round(v).toLocaleString('en-US')}`;

describe('V4 range follows the answer (review P0)', () => {
  it('the forward-looking answer (about 2.2%) is on the axis', () => {
    const inp = { ...INITIAL_INPUTS, returnMode: 'forward' };
    const sequences = buildSequences(tw, inp);
    const maxW = findMaxWithdrawal(tw, inp, inp.target, { sequences });
    expect(maxW.rate).toBeLessThan(0.025); // close to the low end of the old fixed 2%–7% axis
    const range = curveRange([inp.spending / inp.savings, maxW.rate]);
    const pts = withdrawalCurve(tw, inp, { sequences, ...range });
    expect(pts[0].rate).toBeLessThan(maxW.rate);
    expect(pts.at(-1).rate).toBeGreaterThan(inp.spending / inp.savings);
    expect(pts).toHaveLength(51);
  });
  it('keeps a minimum span and never goes below 0', () => {
    const r = curveRange([0.001, 0.002]);
    expect(r.from).toBeGreaterThanOrEqual(0);
    expect(r.to - r.from).toBeCloseTo(0.03, 9);
  });
});

describe('V6 caption comes from the data (review P0)', () => {
  it('historical TW default: worst quarter about 13% ruined, not "almost all"', () => {
    const r = runSimulation(tw, INITIAL_INPUTS);
    const pts = r.paths.map((p, i) => ({ id: i, earlyReturn: p.earlyReturn, ruined: p.ruinAge !== null }));
    const st = sequenceStats(pts);
    expect(st.worstQuarterRuined).toBeCloseTo(0.134, 3);
    expect(st.ruined).toBe(69);
    const hint = sequenceHint(st);
    expect(hint).not.toContain('幾乎');
    expect(hint).toContain(`耗盡的 69 條中，有 ${st.ruinedWithNegativeStart} 條`);
  });
});

describe('base-spending rate vs first-year withdrawal (review P0)', () => {
  it('TW default: 1,200,000 base spending but 1,225,872 leaves the portfolio in year 1', () => {
    const r = runSimulation(tw, INITIAL_INPUTS);
    expect(r.firstWithdrawal).toBeCloseTo(1_225_872, 0);
    expect(r.firstWithdrawalRate).toBeCloseTo(0.0408624, 6);
    const m = findMaxWithdrawal(tw, INITIAL_INPUTS, 0.95);
    expect(m.firstWithdrawal).toBeGreaterThan(m.spending);
  });
});

describe('historical and forward side by side (review P0)', () => {
  const both = () => {
    const h = INITIAL_INPUTS;
    const f = { ...INITIAL_INPUTS, returnMode: 'forward' };
    const hs = buildSequences(tw, h);
    const fs = buildSequences(tw, f);
    return {
      current: { mode: 'historical', maxW: findMaxWithdrawal(tw, h, 0.95, { sequences: hs }), report: runSimulation(tw, h, hs) },
      other: { mode: 'forward', maxW: findMaxWithdrawal(tw, f, 0.95, { sequences: fs }), report: runSimulation(tw, f, fs) },
    };
  };
  it('shows monthly answers for both and says only history meets the goal at 100,000/month', () => {
    const { current, other } = both();
    const c = presentComparison({ current, other, inputs: INITIAL_INPUTS, money, goalLabel: '穩健' });
    expect(c.headers.map((h) => h.label)).toEqual(['照過去 50 年（偏樂觀）', '機構保守預估（偏保守）']);
    expect(c.rows[0].cells[0].text).toBe(money(1_275_300 / 12));
    expect(c.rows[0].cells[1].text).toBe(money(623_200 / 12));
    expect(c.conclusion).toContain('照過去 50 年歷史經驗有達到 95% 目標');
  });
});

describe('勞退一次金 enters at its claim age, not on the retirement day (review P0)', () => {
  const inp = { ...INITIAL_INPUTS, lpMode: 'lump' };
  it('adds the lump at 60 for a 55-year-old retiree and pays no monthly 勞退', () => {
    const b = taiwanBenefits(inp);
    expect(b.lpLump).toBe(3_000_000);
    expect(b.lpMonthly).toBe(0);
    const plan = planFromInputs(inp);
    expect(plan.savings).toBe(INITIAL_INPUTS.savings);
    expect(plan.lumps).toContainEqual({ id: 'lp', age: 60, amount: 3_000_000 });
    expect(plan.incomes.find((i) => i.id === 'lp')).toBeUndefined();
    const row = cashflowTable(inp).rows.find((r) => r.age === 60);
    expect(row.lumpIds).toEqual(['lp']);
  });
  it('two lumps in the same year are both counted by the fast success rate', () => {
    const plan = { savings: 100, spending: 30, retireAge: 60, years: 4, weights: { stock: 0, bond: 0, cash: 1 }, lumps: [{ age: 62, amount: 10 }, { age: 62, amount: 10 }] };
    const seq = { startYear: null, years: Array.from({ length: 4 }, () => ({ stock: 0, bond: 0, cash: 0, inflation: 0 })) };
    // 100 → 70 → 40 → (40+20)=60 → 30 → 0: survives only if both lumps count
    expect(successRateOf(plan, [seq])).toBe(1);
    expect(simulatePath(plan, seq).ruinAge).toBe(null);
  });
});

describe('V1 quantile click picks a real path (review P1)', async () => {
  const { pathNearQuantile } = await import('../../src/ui/views/common.js');
  it('returns the path whose value at that age is closest to the quantile', () => {
    const fan = {
      startAge: 60,
      bands: [{ age: 60, p5: 1, p25: 2, p50: 3, p75: 4, p95: 5 }, { age: 61, p5: 0, p25: 1, p50: 2.1, p75: 3, p95: 9 }],
      paths: [{ id: 0, values: [3, 0] }, { id: 1, values: [3, 2] }, { id: 2, values: [3, 8] }],
    };
    expect(pathNearQuantile(fan, 61, 'p50')).toBe(1);
    expect(pathNearQuantile(fan, 61, 'p95')).toBe(2);
    expect(pathNearQuantile(fan, 70, 'p50')).toBe(null);
  });
});

describe('V5 groups and ranks stress tests (review P1)', async () => {
  const { scenarioGroups } = await import('../../src/adapters/presenters/chartViewModels.js');
  it('keeps the baseline first, groups by kind and sorts by impact', () => {
    const t = { p5: 0, p25: 0, p50: 0, p75: 0, p95: 0 };
    const rows = [
      { id: 'normal', successRate: 0.49, terminal: t },
      { id: 'crash2000', successRate: 0.23, terminal: t },
      { id: 'crash1990', successRate: 0.17, terminal: t },
      { id: 'boom', successRate: 1, terminal: t },
      { id: 'highvol', successRate: 0.21, terminal: t },
      { id: 'medInflation', successRate: 0.41, terminal: t },
    ];
    const g = scenarioGroups(rows);
    expect(g.map((x) => x.id)).toEqual(['base', 'history', 'param', 'spending']);
    expect(g[1].rows.map((r) => r.id)).toEqual(['crash1990', 'crash2000']);
    expect(g[1].rows[0].deltaPp).toBe(-32);
    expect(g[2].rows.map((r) => r.id)).toEqual(['highvol', 'boom']);
  });
});

describe('second review: Taiwan rule fixes', () => {
  it('勞保 can start at most 5 years before the statutory age', () => {
    const b = taiwanBenefits({ ...INITIAL_INPUTS, birthYear: 1985, retireAge: 50, liClaimAge: 55 });
    expect(b.statutoryAge).toBe(65);
    expect(b.liClaimAge).toBe(60);
    expect(b.liMonthly).toBeCloseTo(b.liAtStatutory * 0.8, 6);
  });

  it('勞退月領 is a fixed nominal amount: its real value falls 2% a year', () => {
    const plan = planFromInputs(INITIAL_INPUTS);
    const lp = plan.incomes.find((i) => i.id === 'lp');
    expect(lp.realDecline).toBe(0.02);
    expect(incomeAmountAt(lp, lp.startAge)).toBeCloseTo(lp.annual, 6);
    expect(incomeAmountAt(lp, lp.startAge + 10)).toBeCloseTo(lp.annual / 1.02 ** 10, 6);
    expect(incomeAmountAt(lp, lp.endAge)).toBe(0);
    // 勞保 follows prices
    expect(plan.incomes.find((i) => i.id === 'li').realDecline).toBeUndefined();
  });
});

describe('second review: engine guards', () => {
  it('findMaxWithdrawal stops when every spending passes (target 0, nothing to lose)', () => {
    const r = findMaxWithdrawal(tw, { ...INITIAL_INPUTS, savings: 0, spending: 0, nhiMonthly: 0, upliftEnabled: false, npEnabled: false }, 0);
    expect(Number.isFinite(r.spending)).toBe(true);
  });

  it('volatility ×1.5 never makes a stock lose more than everything', () => {
    const market = [{ year: 1, stock: -0.9, bond: 0, cash: 0, inflation: 0 }, { year: 2, stock: 0.5, bond: 0, cash: 0, inflation: 0 }];
    const out = applyScenario([{ startYear: 1, years: market }], { kind: 'volatility', factor: 3 }, market);
    expect(Math.min(...out[0].years.map((y) => y.stock))).toBeGreaterThanOrEqual(-0.99);
  });
});
