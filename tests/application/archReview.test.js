import { RETIRE_TODAY_TW } from '../fixtures.js';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { INITIAL_INPUTS, DEFAULT_INPUTS, US_OVERRIDES, planFromInputs } from '../../src/application/inputs.js';
import { sanitizeInputs } from '../../src/application/validateInputs.js';
import { buildSequences } from '../../src/application/buildSequences.js';
import { whatIfPatches, sensitivity, feasibilityGrid } from '../../src/application/explore.js';
import { simulateAll, successRateOf } from '../../src/domain/simulate.js';
import { createController } from '../../src/adapters/controller.js';
import { createFetchMarketDataRepository } from '../../src/adapters/data/fetchMarketDataRepository.js';
import { decodeHash } from '../../src/adapters/state/urlState.js';
import { presentPins } from '../../src/adapters/presenters/explorePresenter.js';
import { currencyFormatter } from '../../src/adapters/presenters/format.js';
import { escapeHtml } from '../../src/ui/tooltip.js';

const read = (id) => JSON.parse(readFileSync(new URL(`../../public/data/${id === 'tw' ? 'tw_investor_annual.json' : 'us_shiller_annual.json'}`, import.meta.url)));
const tw = read('tw');
const us = read('us');
const repo = (wait = {}) => ({ load: async (id) => { if (wait[id]) await wait[id]; return id === 'tw' ? tw : us; } });
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/** Small seeded generator, so a failing case can be replayed. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('input ranges (central check)', () => {
  it('clamps a hand-edited link to values the model can handle', () => {
    const raw = { ...INITIAL_INPUTS, ...decodeHash('#save=-5&end=1000000&tax=100&disp=bad&age=55.6&stock=0&bond=0&cash=0&check=300') };
    const out = sanitizeInputs(raw, INITIAL_INPUTS);
    expect(out.savings).toBe(0);
    expect(out.planEndAge).toBe(115);
    expect(out.taxPct).toBe(40);
    expect(out.display).toBe(INITIAL_INPUTS.display);
    expect(out.retireAge).toBe(56);
    expect([out.stockPct, out.bondPct, out.cashPct]).toEqual([INITIAL_INPUTS.stockPct, INITIAL_INPUTS.bondPct, INITIAL_INPUTS.cashPct]);
    expect(out.checkAge).toBe(115);
  });
  it('keeps the plan at least one year long and falls back on values that are not numbers', () => {
    const out = sanitizeInputs({ ...INITIAL_INPUTS, retireAge: 70, planEndAge: 60, spending: 'abc', feePct: NaN }, INITIAL_INPUTS);
    expect(out.planEndAge).toBe(71);
    expect(out.spending).toBe(INITIAL_INPUTS.spending);
    expect(out.feePct).toBe(INITIAL_INPUTS.feePct);
  });
  it('keeps the events editor inside the age range', () => {
    const out = sanitizeInputs({ ...INITIAL_INPUTS, events: [{ type: 'expense', name: 'x', age: 5, endAge: 999, amount: 1e20 }] }, INITIAL_INPUTS);
    expect(out.events[0]).toMatchObject({ age: 20, endAge: 115, amount: 1e10 });
  });
  it('leaves the site defaults unchanged', () => {
    expect(sanitizeInputs(INITIAL_INPUTS, INITIAL_INPUTS)).toEqual({ ...INITIAL_INPUTS, events: [] });
    expect(sanitizeInputs(DEFAULT_INPUTS, DEFAULT_INPUTS)).toEqual({ ...DEFAULT_INPUTS, events: [] });
  });
});

describe('controller', () => {
  it('never publishes one dataset with the other dataset\'s inputs while data loads', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const c = createController(repo({ tw: gate }), {});
    const seen = [];
    c.subscribe((vm) => seen.push(vm.error ? 'error' : `${vm.dataset.id}/${vm.inputs.datasetId}`));
    const first = c.refresh();
    await tick(10);
    const second = c.update({ datasetId: 'us' });
    release();
    await first;
    await second;
    expect(seen).toEqual(['us/us']);
  }, 30_000); // two full simulations run inline (no Worker in Node)
  it('an old #data=us link opens the Taiwan site (the US data is no longer offered)', () => {
    const c = createController(repo(), decodeHash('#data=us'));
    expect(c.inputs.datasetId).toBe('tw');
    expect(c.inputs.savings).toBe(INITIAL_INPUTS.savings);
  });
  it('switching to the US data through the controller still restores the US defaults', () => {
    const c = createController(repo(), {});
    c.update({ datasetId: 'us' });
    const plan = planFromInputs(c.inputs);
    expect(c.inputs.savings).toBe(US_OVERRIDES.savings);
    expect(c.inputs.currentAge).toBe(US_OVERRIDES.currentAge);
    expect(plan.incomes.map((i) => i.id)).toEqual([]);
    expect(plan.shocks.map((s) => s.id)).toEqual([]);
    expect(Object.keys(plan.weights)).toEqual(['stock', 'bond', 'cash']);
  });
  it('clamps values typed into the panel', async () => {
    const c = createController(repo(), {});
    c.update({ taxPct: 100, planEndAge: 1_000_000 });
    expect(c.inputs.taxPct).toBe(40);
    expect(c.inputs.planEndAge).toBe(115);
  });
  it('still fills V8–V10 when one of their settings runs past the historical data', async () => {
    const c = createController(repo(), { source: 'historical', currentAge: 46, retireAge: 50, planEndAge: 95 });
    let ex = null;
    c.subscribeExplore((vm) => { ex = vm.explore; });
    await c.refresh();
    for (let i = 0; i < 100 && !ex; i++) await tick(20);
    expect(ex).not.toBeNull();
    expect(ex.feasibility).not.toBeNull();
    expect(ex.tornado).not.toBeNull();
    expect(ex.whatIfs).not.toBeNull();
  }, 20000);
});

describe('analyses near the edge of the historical data', () => {
  const inp = { ...RETIRE_TODAY_TW, source: 'historical', currentAge: 50, retireAge: 50, planEndAge: 95 };
  it('the sensitivity ranking leaves out the setting that cannot be simulated', () => {
    const s = sensitivity(tw, inp);
    expect(s.factors.find((f) => f.id === 'planEnd')).toBeUndefined();
    expect(s.factors.length).toBeGreaterThan(3);
  });
  it('the feasibility map keeps only the retirement ages the data covers', () => {
    // 51 years of data: retiring at 41–43 would need 52–54 years to age 95
    const g = feasibilityGrid(tw, { ...inp, currentAge: 46, retireAge: 46 });
    expect(Math.min(...g.ages)).toBe(44);
    expect(g.cells.every((c) => g.ages.includes(c.retireAge))).toBe(true);
  });
});

describe('data loading', () => {
  it('tries again after a failed load', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      return { ok: true, json: async () => ({ id: 'tw' }) };
    };
    const r = createFetchMarketDataRepository('/', fetchImpl);
    await expect(r.load('tw')).rejects.toThrow('offline');
    await expect(r.load('tw')).resolves.toEqual({ id: 'tw' });
    await r.load('tw');
    expect(calls).toBe(2);
  });
});

describe('currency', () => {
  it('the one-click variants use round amounts in the dataset\'s own currency', () => {
    const u = whatIfPatches({ ...DEFAULT_INPUTS });
    expect(u.find((r) => r.id === 'spendLess')).toMatchObject({ label: '每月少花 $300', patch: { spending: DEFAULT_INPUTS.spending - 3_600 } });
    expect(u.find((r) => r.id === 'income').patch.pensionMonthly).toBe(1_000);
    expect(whatIfPatches(INITIAL_INPUTS).find((r) => r.id === 'spendLess').label).toBe('每月少花 1 萬');
  });
  it('a pinned plan keeps its own currency after switching datasets', () => {
    const pin = { retireAge: 55, planEndAge: 95, savings: 30_000_000, spending: 1_200_000, returnMode: 'historical', successRate: 0.9, maxSpending: 1_200_000, medianRuinAge: null, money: currencyFormatter('TWD') };
    const cur = { ...pin, savings: 1_000_000, spending: 40_000, maxSpending: 40_000, money: currencyFormatter('USD') };
    const t = presentPins([pin], cur, currencyFormatter('USD'));
    const savings = t.rows.find((r) => r.label === '目前年齡／資產').cells;
    expect(savings[0]).toContain(currencyFormatter('TWD')(30_000_000));
    expect(savings[1]).toContain(currencyFormatter('USD')(1_000_000));
  });
});

describe('text from a link is escaped before it goes into tooltip HTML', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml('<img src=x onerror=1>&"\'')).toBe('&lt;img src=x onerror=1&gt;&amp;&quot;&#39;');
  });
});

describe('fast success rate matches the full simulation (random plans)', () => {
  const r = rng(20261217);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const between = (lo, hi) => lo + r() * (hi - lo);
  const randomEvent = (retireAge, end) => {
    const type = pick(['income', 'expense', 'inflow', 'outflow']);
    const age = Math.round(between(retireAge, end));
    return { type, name: type, age, endAge: r() < 0.5 ? null : Math.round(between(age, end)), amount: Math.round(between(0, type === 'inflow' || type === 'outflow' ? 8_000_000 : 60_000)), fixed: r() < 0.5 };
  };
  for (let k = 0; k < 40; k++) {
    const retireAge = Math.round(between(40, 70));
    const planEndAge = Math.round(between(retireAge + 10, Math.min(105, retireAge + 45)));
    const base = k % 2 ? INITIAL_INPUTS : { ...DEFAULT_INPUTS, datasetId: 'tw', savings: 30_000_000, spending: 1_200_000 };
    const inputs = sanitizeInputs({
      ...base,
      source: 'mc',
      mcPaths: 200,
      seed: 1000 + k,
      retireAge,
      planEndAge,
      savings: Math.round(between(5e6, 6e7)),
      spending: Math.round(between(4e5, 3e6)),
      stockPct: Math.round(between(0, 100)),
      bondPct: Math.round(between(0, 100)),
      cashPct: Math.round(between(0, 30)),
      taxPct: Math.round(between(0, 30)),
      feePct: between(0, 1.5),
      returnMode: pick(['historical', 'forward']),
      pensionMonthly: r() < 0.3 ? Math.round(between(0, 50_000)) : 0,
      pensionClaimAge: Math.round(between(retireAge, 80)),
      upliftEnabled: r() < 0.5,
      upliftGrowthPct: between(0, 3),
      flexEnabled: r() < 0.5,
      flexRatePct: Math.round(between(0, 60)),
      flexCutPct: Math.round(between(1, 40)),
      lpMode: pick(['monthly', 'lump']),
      events: Array.from({ length: Math.floor(between(0, 5)) }, () => randomEvent(retireAge, planEndAge)),
    }, base);
    it(`plan ${k + 1}`, () => {
      const plan = planFromInputs(inputs);
      const seqs = buildSequences(tw, inputs);
      const full = simulateAll(plan, seqs).filter((p) => p.ruinAge === null).length / seqs.length;
      expect(successRateOf(plan, seqs)).toBe(full);
    });
  }
});
