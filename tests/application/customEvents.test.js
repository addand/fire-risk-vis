import { RETIRE_TODAY_TW } from '../fixtures.js';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { INITIAL_INPUTS, DEFAULT_INPUTS, planFromInputs, cleanEvents } from '../../src/application/inputs.js';
import { runSimulation } from '../../src/application/runSimulation.js';
import { cashflowTable } from '../../src/application/cashflowTable.js';
import { simulatePath, successRateOf, FLEX_LAST_YEARS } from '../../src/domain/simulate.js';
import { withdrawalAt } from '../../src/domain/cashflows.js';
import { encodeHash, decodeHash } from '../../src/adapters/state/urlState.js';
import { cashflowVM } from '../../src/adapters/presenters/chartViewModels.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const flat = (n, r = 0) => ({ startYear: null, years: Array.from({ length: n }, () => ({ stock: r, bond: r, cash: r, inflation: 0 })) });

describe('custom events (自訂收入與支出)', () => {
  it('cleans the list: unknown types dropped, end before start ignored, names trimmed', () => {
    const out = cleanEvents([
      { type: 'nope', age: 60, amount: 1 },
      { type: 'expense', name: '  學費  ', age: 60, endAge: 58, amount: -5 },
      { type: 'outflow', name: 'a|b~c', age: 70.4, endAge: 80, amount: 100, fixed: true },
    ]);
    expect(out).toEqual([
      { type: 'expense', name: '學費', age: 60, endAge: null, amount: 0, fixed: false },
      { type: 'outflow', name: 'abc', age: 70, endAge: null, amount: 100, fixed: false },
    ]);
  });

  it('turns events into incomes, costs and one-off amounts (end age included)', () => {
    const plan = planFromInputs({
      ...DEFAULT_INPUTS,
      events: [
        { type: 'income', name: '房租', age: 45, endAge: 49, amount: 1000, fixed: true },
        { type: 'expense', name: '學費', age: 41, endAge: 42, amount: 500 },
        { type: 'inflow', name: '賣房', age: 60, amount: 300_000 },
        { type: 'outflow', name: '換車', age: 50, amount: 40_000 },
        { type: 'income', name: '零元', age: 50, amount: 0 },
      ],
    });
    expect(plan.incomes).toEqual([{ id: 'ev0', label: '房租', startAge: 45, endAge: 50, annual: 12_000, realDecline: 0.02 }]);
    expect(plan.shocks).toEqual([{ id: 'ev1', label: '學費', startAge: 41, years: 2, annual: 6_000 }]);
    expect(plan.lumps).toEqual([
      { id: 'ev2', label: '賣房', age: 60, amount: 300_000 },
      { id: 'ev3', label: '換車', age: 50, amount: -40_000 },
    ]);
    expect(withdrawalAt(plan, 40)).toBe(40_000);
    expect(withdrawalAt(plan, 42)).toBe(46_000);
    expect(withdrawalAt(plan, 43)).toBe(40_000);
    expect(withdrawalAt(plan, 45)).toBe(28_000);
  });

  it('a one-off expense larger than the balance ends the path that year; an inflow adds to it', () => {
    const base = { savings: 100, spending: 10, retireAge: 60, years: 10, weights: { stock: 0, bond: 0, cash: 1 } };
    expect(simulatePath({ ...base, lumps: [{ age: 63, amount: -80 }] }, flat(10)).ruinAge).toBe(63);
    expect(successRateOf({ ...base, lumps: [{ age: 63, amount: -80 }] }, [flat(10)])).toBe(0);
    const p = simulatePath({ ...base, years: 12, lumps: [{ age: 65, amount: 50 }] }, flat(12));
    expect(p.ruinAge).toBe(null);
    expect(p.real[12]).toBe(30);
  });

  it('round-trips through the link, Chinese names included', () => {
    const events = [
      { type: 'income', name: '房租收入', age: 55, endAge: null, amount: 20000, fixed: false },
      { type: 'outflow', name: '換車', age: 65, endAge: null, amount: 1000000, fixed: false },
      { type: 'expense', name: '學費', age: 55, endAge: 60, amount: 15000, fixed: false },
    ];
    const hash = encodeHash({ ...INITIAL_INPUTS, events }, INITIAL_INPUTS);
    expect(decodeHash(hash).events).toEqual(events);
    expect(encodeHash(INITIAL_INPUTS, INITIAL_INPUTS)).toBe('');
  });

  it('V7 table keeps premiums and own expenses apart and names own incomes', () => {
    const inp = {
      ...INITIAL_INPUTS,
      events: [
        { type: 'expense', name: '學費', age: 55, endAge: 56, amount: 10_000 },
        { type: 'income', name: '房租', age: 60, amount: 20_000 },
        { type: 'outflow', name: '換車', age: 65, amount: 1_000_000 },
      ],
    };
    const t = cashflowTable(inp);
    const base = cashflowTable(INITIAL_INPUTS);
    const r55 = t.rows.find((r) => r.age === 55);
    expect(r55.extra).toBe(120_000);
    expect(r55.costs).toBe(base.rows[0].costs);
    expect(t.rows.find((r) => r.age === 57).extra).toBe(0);
    expect(t.rows.find((r) => r.age === 60).bySource.ev1).toBe(240_000);
    expect(t.rows.find((r) => r.age === 65).lumps).toEqual([{ id: 'ev2', label: '換車', amount: -1_000_000 }]);
    const vm = cashflowVM(t, { money: String, compact: String });
    expect(vm.sources.find((s) => s.id === 'ev1').label).toBe('房租');
  });

  it('events change the answer in the expected direction', () => {
    const inp = INITIAL_INPUTS;
    const base = runSimulation(tw, inp).successRate;
    const worse = runSimulation(tw, { ...inp, events: [{ type: 'outflow', name: '換車', age: 60, amount: 3_000_000 }] }).successRate;
    const better = runSimulation(tw, { ...inp, events: [{ type: 'income', name: '房租', age: 55, amount: 30_000 }] }).successRate;
    expect(worse).toBeLessThan(base);
    expect(better).toBeGreaterThan(base);
  });
});

describe('V7 flexible-spending layer', () => {
  it('counts, at each age, the share of paths on reduced spending', () => {
    const inp = { ...RETIRE_TODAY_TW, flexEnabled: true };
    const r = runSimulation(tw, inp);
    const F = r.flex;
    expect(F.byAge).toHaveLength(r.plan.years);
    const totalCutYears = r.paths.reduce((s, p) => s + p.cutYears, 0);
    const fromShares = F.byAge.reduce((s, d) => s + d.share, 0) * r.paths.length;
    expect(fromShares).toBeCloseTo(totalCutYears, 6);
    expect(F.byAge.slice(-FLEX_LAST_YEARS).every((d) => d.share === 0)).toBe(true);
    expect(F.cutAmount).toBe(inp.spending * inp.flexCutPct / 100);
    expect(F.lastCutAge).toBe(inp.planEndAge - FLEX_LAST_YEARS - 1);
  });

  it('V7 rows carry the withdrawal of a reduced year, except in the last 15 years', () => {
    const inp = { ...RETIRE_TODAY_TW, flexEnabled: true };
    const rows = cashflowTable(inp).rows;
    const first = rows[0];
    expect(first.cutWithdrawal).toBeCloseTo(first.withdrawal - inp.spending * 0.1, 6);
    expect(rows.slice(-FLEX_LAST_YEARS).every((r) => r.cutWithdrawal === null)).toBe(true);
    expect(cashflowTable(INITIAL_INPUTS).rows[0].cutWithdrawal).toBe(null);
  });
});

describe('one-off expense that empties the portfolio', () => {
  it('ends the path without touching the flexible-spending rule (off or on)', () => {
    const base = { savings: 100, spending: 0, retireAge: 60, years: 30, weights: { stock: 0, bond: 0, cash: 1 }, lumps: [{ age: 70, amount: -150 }] };
    for (const flex of [null, { trigger: 0.2, cut: 0.1 }]) {
      const plan = { ...base, spending: 5, flex };
      expect(simulatePath(plan, flat(30)).ruinAge).toBe(70);
      expect(successRateOf(plan, [flat(30)])).toBe(0);
    }
  });
});
