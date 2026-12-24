import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createController } from '../../src/adapters/controller.js';
import { decodeHash } from '../../src/adapters/state/urlState.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));

async function pageVm(hash) {
  const c = createController({ load: async () => tw }, decodeHash(hash), { useWorker: false });
  let vm = null;
  c.subscribe((v) => { vm = v; });
  await c.refresh();
  return vm;
}

// study task set 1 (historical cycles, benefits off)
const TASK = '#cur=55&age=55&ms=0&save=30000000&spend=2200000&end=85&us=60&tw=20&ub=20&cash=0&liY=0&np=0&lp=0&lpS=0&lpSelf=0&nhi=0&up=0&care=0&src=historical&tax=0&fee=0.3&inc=0';

describe('path labels never name a calendar retirement year', () => {
  it('tail lens names paths by rank, worst first', async () => {
    const vm = await pageVm(TASK);
    expect(vm.tail.worst.label).toBe('最差情況');
    expect(vm.tail.tail[1].label).toBe('第 2 差的情況');
    for (const p of vm.tail.tail) expect(p.label).not.toMatch(/\d{4}/);
  });
  it('the worst path runs out earliest, matching the chart title', async () => {
    const vm = await pageVm(TASK);
    const ruins = vm.tail.tail.map((p) => p.ruinAge).filter((a) => a !== null);
    expect(vm.tail.worst.ruinAge).toBe(Math.min(...ruins));
  });
  it('failure rug labels are neutral path numbers', async () => {
    const vm = await pageVm(TASK);
    for (const f of vm.failure.failures) expect(f.label).toMatch(/^路徑 #\d+$/);
  });
});
