import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MARKETS,
  marketFor,
  applyPatch,
  inputsFromLink,
  INITIAL_INPUTS,
  US_OVERRIDES,
  RISK_PROFILES,
  whatIfs,
  explorePlan,
  analysePlan,
} from '../../src/application/index.js';
import { createInlineRunner } from '../../src/adapters/simulationRunner.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

function filesUnder(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? filesUnder(p) : p.endsWith('.js') ? [p] : [];
  });
}
const source = (p) => readFileSync(p, 'utf8');
const rel = (p) => relative(SRC, p).replaceAll('\\', '/');

describe('markets: one place says what each market has', () => {
  it('every market lists its assets, withheld yields and foreign assets consistently', () => {
    for (const m of Object.values(MARKETS)) {
      const keys = m.assets.map((a) => a.key);
      for (const k of Object.keys(m.withheldYields)) expect(keys).toContain(k);
      for (const k of m.foreignKeys) expect(keys).toContain(k);
      expect(m.scenarios[0].id).toBe('normal');
    }
  });
  it('marketFor accepts an id, a dataset or inputs', () => {
    expect(marketFor('tw')).toBe(MARKETS.tw);
    expect(marketFor(tw)).toBe(MARKETS.tw);
    expect(marketFor(INITIAL_INPUTS)).toBe(MARKETS.tw);
    expect(marketFor('nope')).toBe(MARKETS.us);
  });
  it('no module outside the market and persona definitions tests a dataset id', () => {
    const allowed = new Set(['application/markets.js', 'application/inputs.js']);
    const offenders = filesUnder(SRC)
      .filter((p) => !allowed.has(rel(p)))
      .filter((p) => /(datasetId|dataset\.id|\.id)\s*[!=]==\s*'(tw|us)'/.test(source(p)))
      .map(rel);
    expect(offenders).toEqual([]);
  });
});

describe('layers: ui → adapters → application → domain', () => {
  const importsOf = (p) => [...source(p).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  it('ui never imports application or domain', () => {
    const bad = filesUnder(join(SRC, 'ui')).flatMap((p) => importsOf(p).filter((i) => /\/(application|domain)\//.test(i)).map((i) => `${rel(p)} → ${i}`));
    expect(bad).toEqual([]);
  });
  it('presenters never import domain (they go through application)', () => {
    const bad = filesUnder(join(SRC, 'adapters')).flatMap((p) => importsOf(p).filter((i) => i.includes('/domain/')).map((i) => `${rel(p)} → ${i}`));
    expect(bad).toEqual([]);
  });
  it('application and domain never import adapters or ui', () => {
    const dirs = ['application', 'domain'].map((d) => join(SRC, d));
    const bad = dirs.flatMap(filesUnder).flatMap((p) => importsOf(p).filter((i) => /\/(adapters|ui)\//.test(i)).map((i) => `${rel(p)} → ${i}`));
    expect(bad).toEqual([]);
  });
});

describe('applyPatch / inputsFromLink: the input rules in one place', () => {
  it('a risk profile sets its target', () => {
    expect(applyPatch(INITIAL_INPUTS, { riskProfile: 'conservative' }).target).toBe(RISK_PROFILES.conservative.target);
  });
  it('switching the dataset starts from that dataset\'s persona', () => {
    const next = applyPatch(INITIAL_INPUTS, { datasetId: 'us' });
    expect(next.savings).toBe(US_OVERRIDES.savings);
    expect(next.liYears).toBe(US_OVERRIDES.liYears);
  });
  it('an old link (save without cur) starts on the retirement day', () => {
    const inp = inputsFromLink({ retireAge: 60, startAtRetirement: true });
    expect(inp.currentAge).toBe(60);
    expect(inp.monthlySave).toBe(0);
    expect(inp.startAtRetirement).toBeUndefined();
  });
  it('out-of-range values fall back or are clamped', () => {
    expect(applyPatch(INITIAL_INPUTS, { savings: 'abc' }).savings).toBe(INITIAL_INPUTS.savings);
  });
});

describe('analysePlan / explorePlan', () => {
  const inp = { ...INITIAL_INPUTS, mcPaths: 200 };
  it('the inline runner gives the same plain data as calling the use case', async () => {
    const viaRunner = await createInlineRunner().run('main', tw, inp);
    expect(viaRunner.report.successRate).toBe(analysePlan(tw, inp).report.successRate);
    expect(() => structuredClone(viaRunner)).not.toThrow(); // it can cross a Worker boundary
  });
  it('reusing step 1\'s sequences does not change the one-click variants', () => {
    const main = analysePlan(tw, inp);
    const meta = { basis: main.basis, maxSpending: main.maxW.spending, required: main.required?.monthly ?? null, accumBands: [] };
    const fast = explorePlan(tw, inp, meta).whatIfs;
    expect(fast).toEqual(whatIfs(tw, inp));
  });
});
