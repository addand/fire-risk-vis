import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  INITIAL_INPUTS,
  planFromInputs,
  buildSequences,
  runSimulation,
  findRequiredSaving,
  compareAllocations,
  allocationCandidates,
  TEMPLATES,
  savingMilestones,
  milestoneAges,
  savingLevers,
  sanitizeInputs,
  taiwanBenefits,
} from '../../src/application/index.js';
import { simulatePath, simulateAll, successRateOf } from '../../src/domain/simulate.js';
import { createController } from '../../src/adapters/controller.js';
import { decodeHash, encodeHash } from '../../src/adapters/state/urlState.js';
import { savingsPlanVM, incomeShareNote } from '../../src/adapters/presenters/savingsPresenter.js';
import { createRng as rng } from '../../src/domain/rng.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const inp = { ...INITIAL_INPUTS, mcPaths: 300 };

/** Market years with a fixed real return for every asset and no inflation. */
const flat = (n, r = 0) => ({ startYear: null, years: Array.from({ length: n }, (_, i) => ({ year: i, stock: r, bond: r, cash: r, inflation: 0 })) });

describe('saving years in one path', () => {
  it('adds the yearly saving at the start of each year before retirement, then withdraws', () => {
    const plan = { savings: 100, spending: 30, retireAge: 45, startAge: 40, contribution: 10, years: 11, weights: { stock: 1, bond: 0, cash: 0 } };
    const p = simulatePath(plan, flat(11));
    expect(Array.from(p.real.slice(0, 6))).toEqual([100, 110, 120, 130, 140, 150]);
    expect(p.real[6]).toBe(120);
    expect(p.ruinAge).toBe(50); // 150 − 30 × 5 = 0 at the start of age 50, then 30 is needed
  });
  it('compounds the savings with the returns', () => {
    const plan = { savings: 100, spending: 0, retireAge: 42, startAge: 40, contribution: 100, years: 3, weights: { stock: 1, bond: 0, cash: 0 } };
    const p = simulatePath(plan, flat(3, 0.1));
    expect(p.real[2]).toBeCloseTo(((100 + 100) * 1.1 + 100) * 1.1, 9);
  });
  it('reaching retirement with the same balance gives the same retirement, guardrail included', () => {
    const flex = { trigger: 0.2, cut: 0.1 };
    const seq = flat(25, 0);
    const later = { savings: 1000, spending: 60, retireAge: 50, years: 20, weights: { stock: 1, bond: 0, cash: 0 }, flex };
    const saver = { ...later, savings: 500, startAge: 45, contribution: 100, years: 25 };
    const a = simulatePath(later, seq);
    const b = simulatePath(saver, seq);
    expect(Array.from(b.real.slice(5))).toEqual(Array.from(a.real));
    expect(b.ruinAge).toBe(a.ruinAge);
    expect(b.cutYears).toBe(a.cutYears);
  });
  it('the first-decade return (V6) is measured from retirement', () => {
    const years = Array.from({ length: 20 }, (_, i) => ({ year: i, stock: i < 5 ? -0.5 : 0.05, bond: 0, cash: 0, inflation: 0 }));
    const plan = { savings: 100, spending: 0, retireAge: 45, startAge: 40, contribution: 0, years: 20, weights: { stock: 1, bond: 0, cash: 0 } };
    expect(simulatePath(plan, { startYear: null, years }).earlyReturn).toBeCloseTo(0.05, 9);
  });
});

describe('fast success rate matches the full simulation with saving years (random plans)', () => {
  const r = rng(20261220);
  const between = (lo, hi) => lo + r() * (hi - lo);
  for (let k = 0; k < 20; k++) {
    const currentAge = Math.round(between(25, 55));
    const retireAge = Math.round(between(currentAge, 65));
    const inputs = sanitizeInputs({
      ...INITIAL_INPUTS,
      mcPaths: 150,
      seed: 500 + k,
      currentAge,
      retireAge,
      planEndAge: Math.round(between(retireAge + 15, 100)),
      savings: Math.round(between(0, 2e7)),
      monthlySave: Math.round(between(0, 150_000)),
      flexEnabled: r() < 0.5,
      returnMode: r() < 0.5 ? 'historical' : 'forward',
      events: r() < 0.5 ? [{ type: 'outflow', name: '買房', age: currentAge + 2, amount: Math.round(between(0, 8e6)) }, { type: 'expense', name: '學費', age: currentAge, endAge: currentAge + 6, amount: 20_000 }] : [],
    }, INITIAL_INPUTS);
    it(`plan ${k + 1}`, () => {
      const plan = planFromInputs(inputs);
      const seqs = buildSequences(tw, inputs);
      const full = simulateAll(plan, seqs).filter((p) => p.ruinAge === null).length / seqs.length;
      expect(successRateOf(plan, seqs)).toBe(full);
    });
  }
});

describe('how much to save each month', () => {
  const seqs = buildSequences(tw, inp);
  const req = findRequiredSaving(tw, inp, inp.target, { sequences: seqs });
  const rate = (m) => successRateOf(planFromInputs({ ...inp, monthlySave: m }), seqs);
  it('is the smallest round amount that meets the target', () => {
    expect(req.reachable).toBe(true);
    expect(req.monthly % 100).toBe(0);
    expect(rate(req.monthly)).toBeGreaterThanOrEqual(inp.target);
    expect(rate(req.monthly - 100)).toBeLessThan(inp.target);
  });
  it('is 0 when the current assets are already enough', () => {
    expect(findRequiredSaving(tw, { ...inp, savings: 2e8 }, inp.target).monthly).toBe(0);
  });
  it('is null without saving years', () => {
    expect(findRequiredSaving(tw, { ...inp, currentAge: inp.retireAge }, inp.target)).toBeNull();
  });
  it('retiring later or spending less needs less saving', () => {
    const levers = savingLevers(tw, inp, inp.target, { sequences: seqs, base: req });
    expect(levers.find((l) => l.id === 'later').monthly).toBeLessThan(req.monthly);
    expect(levers.find((l) => l.id === 'spendLess').monthly).toBeLessThan(req.monthly);
  });
  it('uses the dataset currency step in US mode', () => {
    expect(findRequiredSaving(tw, { ...inp, datasetId: 'us' }, inp.target, { sequences: seqs }).monthly % 10).toBe(0);
  });
});

describe('asset mix that needs the least saving (templates)', () => {
  it('lists the templates; a template equal to the current mix is marked, not repeated', () => {
    const same = allocationCandidates(inp);
    expect(same.map((m) => m.id)).toEqual(TEMPLATES.map((t) => t.id));
    expect(same.filter((m) => m.current).map((m) => m.id)).toEqual(['global']);
    const own = allocationCandidates({ ...inp, usStockPct: 50, twStockPct: 50, usBondPct: 0, cashPct: 0 });
    expect(own.map((m) => m.id)).toEqual(['current', ...TEMPLATES.map((t) => t.id)]);
    expect(own[0].mixText).toBe('美股 50／台股 50');
    expect(own[0].stockShare).toBe(100);
  });
  it('best is the cheapest mix, and each item matches its own search', () => {
    const a = compareAllocations(tw, inp, inp.target);
    expect(a.items.every((p) => !p.reachable || p.monthly >= a.best.monthly)).toBe(true);
    expect(a.current.id).toBe('global');
    const t = a.items.find((x) => x.id === 'us6040');
    expect(t.monthly).toBe(findRequiredSaving(tw, { ...inp, ...TEMPLATES.find((x) => x.id === 'us6040').mix }, inp.target).monthly);
  });
});

describe('milestones (safety line)', () => {
  it('runs every 5 years from today and ends at retirement', () => {
    expect(milestoneAges(inp)).toEqual([41, 46, 51, 55]);
    expect(milestoneAges({ ...inp, currentAge: 55 })).toEqual([55]);
  });
  it('today\'s line is the least balance that meets the target with the planned saving', () => {
    const [today] = savingMilestones(tw, inp, inp.target);
    const seqs = buildSequences(tw, inp);
    const rate = (b) => successRateOf(planFromInputs({ ...inp, savings: b }), seqs);
    expect(rate(today.required)).toBeGreaterThanOrEqual(inp.target);
    expect(rate(today.required - 10_000)).toBeLessThan(inp.target);
  });
  it('saving more lowers every line', () => {
    const a = savingMilestones(tw, inp, inp.target);
    const b = savingMilestones(tw, { ...inp, monthlySave: inp.monthlySave + 20_000 }, inp.target);
    a.forEach((m, i) => {
      if (m.age < inp.retireAge) expect(b[i].required).toBeLessThan(m.required);
      else expect(b[i].required).toBe(m.required); // at retirement no saving is left
    });
  });
});

describe('report and presenter', () => {
  it('reports the retirement-day balance and measures rates against its median', () => {
    const r = runSimulation(tw, inp);
    expect(r.accumulating).toBe(true);
    expect(r.basis).toBe(r.retireBalance.p50);
    expect(r.retireBalance.p10).toBeLessThan(r.retireBalance.p50);
    expect(r.firstWithdrawalRate).toBeCloseTo(r.firstWithdrawal / r.basis, 12);
    expect(r.bands[0].age).toBe(inp.currentAge);
  });
  it('turns the answer into per-day, per-year and share-of-income numbers', () => {
    const r = runSimulation(tw, inp);
    const vm = savingsPlanVM({ report: r, required: { monthly: 60_000, reachable: true }, inputs: inp, money: (v) => `NT$${Math.round(v)}` });
    expect(vm.tiles.map((t) => t.value)).toEqual(['NT$60000', '約 NT$2000', 'NT$720000', '75%']);
    expect(vm.status.text).toContain('每月還差 NT$30000');
    expect(incomeShareNote(0.15)).toContain('以內');
    expect(incomeShareNote(0.6)).toContain('超過收入的一半');
  });
  it('a plan without saving years says so', () => {
    const r = runSimulation(tw, { ...inp, currentAge: inp.retireAge });
    expect(savingsPlanVM({ report: r, required: null, inputs: inp, money: String }).active).toBe(false);
  });
});

describe('inputs and links', () => {
  it('today never comes after retirement, and the birth year follows the age', () => {
    const out = sanitizeInputs({ ...INITIAL_INPUTS, currentAge: 70, retireAge: 60 }, INITIAL_INPUTS);
    expect(out.currentAge).toBe(60);
    expect(taiwanBenefits({ ...INITIAL_INPUTS, currentAge: 66, retireAge: 66, planEndAge: 95 }).statutoryAge).toBe(63); // born 1960
  });
  it('an old link (savings without today\'s age) starts at retirement with no saving', () => {
    const c = createController({ load: async () => tw }, decodeHash('#save=30000000&age=55'));
    expect(c.inputs.currentAge).toBe(55);
    expect(c.inputs.monthlySave).toBe(0);
    expect(c.inputs.startAtRetirement).toBeUndefined();
  });
  it('a new link keeps today\'s age next to the savings', () => {
    const hash = encodeHash({ ...INITIAL_INPUTS, savings: 6_000_000 }, INITIAL_INPUTS);
    expect(hash).toContain('cur=41');
    const c = createController({ load: async () => tw }, decodeHash(hash));
    expect(c.inputs.currentAge).toBe(41);
    expect(c.inputs.savings).toBe(6_000_000);
    expect(c.inputs.monthlySave).toBe(INITIAL_INPUTS.monthlySave);
  });
  it('an old `born` parameter becomes today\'s age', () => {
    expect(decodeHash('#born=1990').currentAge).toBe(36);
  });
});
