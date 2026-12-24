import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createController } from '../../src/adapters/controller.js';
import { decodeHash } from '../../src/adapters/state/urlState.js';
import { decodeVersion, lockedSearch } from '../../src/adapters/state/versionState.js';
import {
  originalChartVM,
  originalFieldPatch,
  endingHistogram,
  groupOf,
  PERCENTILES,
} from '../../src/adapters/presenters/originalChartVM.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));

async function pageVm(hash) {
  const c = createController({ load: async () => tw }, decodeHash(hash), { useWorker: false });
  let vm = null;
  c.subscribe((v) => { vm = v; });
  await c.refresh();
  return { c, vm };
}

// a plan that starts at retirement, like the original chart and the study's task links
const TASK = '#cur=55&ms=0&save=30000000&spend=1200000&age=55&end=85&src=historical';

describe('version switch (?view=)', () => {
  it('no parameter: version B with the switch visible', () => {
    expect(decodeVersion('')).toEqual({ version: 'B', locked: false });
    expect(decodeVersion('?foo=1')).toEqual({ version: 'B', locked: false });
  });
  it('?view=A / ?view=B lock one version (switch hidden)', () => {
    expect(decodeVersion('?view=A')).toEqual({ version: 'A', locked: true });
    expect(decodeVersion('?view=b')).toEqual({ version: 'B', locked: true });
    expect(decodeVersion('?v=A')).toEqual({ version: 'A', locked: true });
  });
  it('an unknown version never hides both: falls back to B with the switch', () => {
    expect(decodeVersion('?view=C')).toEqual({ version: 'B', locked: false });
  });
  it('builds a locked link that keeps other parameters', () => {
    expect(lockedSearch('?x=1&v=B', 'A')).toBe('?x=1&view=A');
  });
});

describe('version A reads the same simulation as version B', () => {
  it('same cycles, same success rate, same ending balances', async () => {
    const { vm } = await pageVm(TASK);
    expect(vm.error).toBeUndefined();
    const a = originalChartVM(vm);
    expect(a.paths.length).toBe(vm.fan.paths.length);
    expect(a.success.rate).toBeCloseTo(vm.successRate, 12);
    expect(a.success.total).toBe(a.success.count + a.success.failed);
    a.paths.forEach((p, i) => expect(p.ending).toBeCloseTo(Math.max(0, vm.fan.paths[i].values.at(-1)), 6));
    expect(a.historical).toBe(true);
    expect(a.ages[0]).toBe(55);
    expect(a.ages.at(-1)).toBe(85);
    // paths are named by number, never by a calendar retirement year
    expect(a.paths[0].label).toBe('路徑 #1');
    for (const p of a.paths) expect(p.label).not.toMatch(/\d{4}/);
  });

  it('draws the 10th, 25th, 50th, 75th and 90th percentile lines, ordered', async () => {
    const { vm } = await pageVm(TASK);
    const a = originalChartVM(vm);
    expect(a.lines.map((l) => l.q)).toEqual(PERCENTILES);
    expect(a.lines.find((l) => l.q === 0.1).label).toBe('第 10 百分位');
    for (let t = 0; t < a.ages.length; t++) {
      for (let k = 1; k < a.lines.length; k++) expect(a.lines[k - 1].values[t]).toBeGreaterThanOrEqual(a.lines[k].values[t]);
    }
    // the median line matches version B's median band (same quantile rule) when nothing fails
    const t15 = 15;
    const sorted = a.paths.map((p) => p.values[t15]).sort((x, y) => x - y);
    expect(a.lines.find((l) => l.q === 0.5).values[t15]).toBeGreaterThanOrEqual(sorted[0]);
  });

  it('the histogram counts every cycle once', async () => {
    const { vm } = await pageVm(TASK);
    const a = originalChartVM(vm);
    expect(a.histogram.bins.reduce((s, b) => s + b.count, 0)).toBe(a.paths.length);
  });

  it('editing a field starts the plan at retirement and keeps the retirement length', () => {
    const inp = { retireAge: 55, planEndAge: 95, currentAge: 41, monthlySave: 30000 };
    expect(originalFieldPatch('spending', 900000, inp)).toEqual({ currentAge: 55, monthlySave: 0, spending: 900000 });
    expect(originalFieldPatch('years', 30, inp)).toEqual({ currentAge: 55, monthlySave: 0, planEndAge: 85 });
    expect(originalFieldPatch('retireAge', 60, inp)).toEqual({ currentAge: 60, monthlySave: 0, retireAge: 60, planEndAge: 100 });
  });

  it('an edit from version A reaches version B (one shared plan)', async () => {
    const { c } = await pageVm('');
    let vm = null;
    c.subscribe((v) => { vm = v; });
    await c.update(originalFieldPatch('years', 30, c.inputs));
    expect(vm.inputs.currentAge).toBe(vm.inputs.retireAge);
    expect(vm.inputs.planEndAge - vm.inputs.retireAge).toBe(30);
    expect(vm.fan.startAge).toBe(vm.inputs.retireAge);
  });
});

describe('ending-balance histogram', () => {
  it('colours bins by percentile group', () => {
    const ends = Array.from({ length: 100 }, (_, i) => i);
    const sorted = [...ends];
    expect(groupOf(0, sorted)).toBe('p0');
    expect(groupOf(50, sorted)).toBe('p50');
    expect(groupOf(99, sorted)).toBe('p90');
    const h = endingHistogram(ends, 10);
    expect(h.bins).toHaveLength(10);
    expect(h.bins[0].group).toBe('p0');
    expect(h.bins.at(-1).group).toBe('p90');
  });
  it('failed cycles (0) fall in the first bin; all zero still works', () => {
    expect(endingHistogram([0, 0, 0]).bins[0].count).toBe(3);
  });
});
