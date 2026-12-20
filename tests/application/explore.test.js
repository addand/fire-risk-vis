import { RETIRE_TODAY_TW } from '../fixtures.js';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  INITIAL_INPUTS,
  whatIfs,
  whatIfPatches,
  feasibilityGrid,
  sensitivity,
  sequenceExperiment,
  sequenceExperiments,
  shiftStockReturns,
  atRetireAge,
  buildSequences,
  planFromInputs,
} from '../../src/application/index.js';
import { niceStep } from '../../src/application/explore.js';
import { realReturn } from '../../src/domain/returnAssumptions.js';
import { successRateOf } from '../../src/domain/simulate.js';
import { presentPins, feasibilityVM } from '../../src/adapters/presenters/explorePresenter.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const inp = { ...RETIRE_TODAY_TW, mcPaths: 300 };

describe('return-order experiment (review P1)', () => {
  const e = sequenceExperiment(tw, inp);
  it('uses the same returns in every order: without withdrawals all orders end at the same balance', () => {
    const ends = e.orders.map((o) => o.noWithdrawals.end);
    for (const v of ends) expect(v).toBeCloseTo(ends[0], 2);
  });
  it('with withdrawals the order changes the ending, and the worst year first is worse than last', () => {
    const by = Object.fromEntries(e.orders.map((o) => [o.id, o.withWithdrawals.end]));
    expect(by.worstFirst).toBeLessThan(by.worstLast);
  });
  it('defaults to the historical window with the weakest first decade', () => {
    const others = e.startYears.map((y) => sequenceExperiment(tw, inp, { startYear: y }).orders[0].early);
    expect(e.orders[0].early).toBeCloseTo(Math.min(...others), 10);
  });
  it('returns null when the plan is longer than the data', () => {
    expect(sequenceExperiment(tw, { ...inp, retireAge: 30, planEndAge: 100 })).toBeNull();
  });
  it('presets (4%/6%/8%) hit their target CAGR and steady matches reordered orders without withdrawals', () => {
    const ex = sequenceExperiments(tw, inp);
    expect(ex.defaultPreset).toBe('neutral');
    for (const p of ex.presets) {
      const run = ex.byPreset.get(p.id);
      expect(run.annualized).toBeCloseTo(p.rate, 6);
      const ends = run.orders.map((o) => o.noWithdrawals.end);
      for (const v of ends) expect(v).toBeCloseTo(ends[0], 1);
    }
  });
});

describe('what-if variants', () => {
  it('spending 10,000 a month less never lowers the success rate', () => {
    const rows = whatIfs(tw, inp);
    const base = successRateOf(planFromInputs(inp), buildSequences(tw, inp));
    const less = rows.find((r) => r.id === 'spendLess');
    expect(less.patch.spending).toBe(inp.spending - 120_000);
    expect(less.successRate).toBeGreaterThanOrEqual(base);
    expect(rows.find((r) => r.id === 'income').patch).toEqual({ pensionMonthly: 30_000, pensionClaimAge: inp.retireAge });
  });
  it('retiring later: a plan that starts at retirement moves today along, savings unchanged', () => {
    expect(whatIfPatches(inp)[0].patch).toEqual({ retireAge: inp.retireAge + 5, currentAge: inp.currentAge + 5 });
    expect(atRetireAge(inp, inp.retireAge - 2)).toMatchObject({ retireAge: 53, currentAge: 53, savings: inp.savings });
  });
  it('retiring later with saving years keeps today and saves until the new age', () => {
    const saver = { ...INITIAL_INPUTS, mcPaths: 300 };
    const later = whatIfPatches(saver).find((r) => r.id === 'later');
    expect(later.patch).toEqual({ retireAge: saver.retireAge + 5, currentAge: saver.currentAge });
    expect(atRetireAge(saver, saver.currentAge - 3).retireAge).toBe(saver.currentAge);
    expect(whatIfPatches(saver).find((r) => r.id === 'saveMore').patch).toEqual({ monthlySave: saver.monthlySave + 10_000 });
  });
});

describe('feasibility grid', () => {
  const g = feasibilityGrid(tw, inp);
  it('covers ±5 years and round monthly amounts around the current plan', () => {
    expect(g.ages).toEqual([50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
    expect(g.spendings.map((s) => s / 12)).toEqual([75_000, 80_000, 85_000, 90_000, 95_000, 100_000, 105_000, 110_000, 115_000, 120_000, 125_000]);
    expect(g.cells).toHaveLength(121);
  });
  it('widens the spending range to include the amount that meets the goal', () => {
    const w = feasibilityGrid(tw, inp, { include: [41_100 * 12] });
    const m = w.spendings.map((s) => s / 12);
    expect(m[0]).toBeLessThanOrEqual(41_100 * 0.75);
    expect(m.at(-1)).toBeGreaterThanOrEqual(100_000);
  });
  it('success falls as spending rises at a fixed age', () => {
    const row = g.cells.filter((c) => c.retireAge === 55).map((c) => c.successRate);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeLessThanOrEqual(row[i - 1]);
  });
  it('states the savings assumption', () => {
    expect(feasibilityVM(g, { target: 0.95, money: String }).assumption).toMatch(/沒有存錢期/);
  });
  it('picks round steps', () => {
    expect(niceStep(10_000)).toBe(10_000);
    expect(niceStep(8_600)).toBe(10_000);
    expect(niceStep(333)).toBe(250);
  });
});

describe('sensitivity', () => {
  const s = sensitivity(tw, inp);
  it('ranks factors by how much they move the success rate', () => {
    for (let i = 1; i < s.factors.length; i++) expect(s.factors[i].span).toBeLessThanOrEqual(s.factors[i - 1].span);
  });
  it('higher stock returns and lower spending help', () => {
    const f = Object.fromEntries(s.factors.map((x) => [x.id, x]));
    expect(f.stock.high.rate).toBeGreaterThan(f.stock.low.rate);
    expect(f.spending.high.rate).toBeGreaterThan(f.spending.low.rate);
    expect(f.spending.controllable).toBe(true);
    expect(f.stock.controllable).toBe(false);
  });
  it('shifts every stock asset real return by exactly the given amount, and nothing else', () => {
    const shifted = shiftStockReturns(tw.years, 0.02, ['usStock', 'twStock']);
    shifted.forEach((m, i) => {
      expect(realReturn(m, 'usStock') - realReturn(tw.years[i], 'usStock')).toBeCloseTo(0.02, 12);
      expect(realReturn(m, 'twStock') - realReturn(tw.years[i], 'twStock')).toBeCloseTo(0.02, 12);
      expect(m.usBond).toBe(tw.years[i].usBond);
    });
  });
});

describe('pinned plans', () => {
  it('marks the best success rate only when one plan has it', () => {
    const a = { retireAge: 55, planEndAge: 95, savings: 1, spending: 12, returnMode: 'historical', successRate: 0.9, maxSpending: 12, medianRuinAge: 80 };
    const tie = presentPins([a], { ...a }, String);
    expect(tie.rows.find((r) => r.label === '成功率').cells.join()).not.toMatch(/最高/);
    const diff = presentPins([a], { ...a, successRate: 0.95 }, String);
    expect(diff.headers).toEqual(['方案 A', '目前']);
    expect(diff.rows.find((r) => r.label === '成功率').cells[1]).toMatch(/最高/);
  });
});
