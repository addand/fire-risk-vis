import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  FORWARD_SOURCES,
  FORWARD_PRESETS,
  matchingPreset,
  realFromNominal,
  sourcePatch,
  sourceLines,
  US_BREAKEVEN_INFLATION,
} from '../../src/application/forwardAssumptions.js';
import { INITIAL_INPUTS } from '../../src/application/inputs.js';
import { compareForwardSources } from '../../src/application/savingsPlan.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));

describe('forward-looking returns come from published forecasts', () => {
  it('turns nominal USD forecasts into real returns with the breakeven inflation rate', () => {
    expect(US_BREAKEVEN_INFLATION.value).toBe(2.14);
    expect(realFromNominal(7.5)).toBe(5.2); // J.P. Morgan 2027 US large cap
    expect(realFromNominal(4.5)).toBe(2.3); // Vanguard 2026 US equities, midpoint of 4–5%
    expect(sourcePatch(FORWARD_SOURCES[0])).toEqual({ fwdCashPct: 0, fwdUsStockPct: 5.2, fwdStockPct: 5, fwdBondPct: 2.4 });
  });
  it('Taiwan stocks use the long-run equity consensus (5% real) under every preset', () => {
    for (const p of FORWARD_PRESETS) expect(p.patch.fwdStockPct).toBe(5);
  });
  it('defaults to the average of the two institutions, and recognises each preset', () => {
    expect(matchingPreset(INITIAL_INPUTS).id).toBe('avg');
    for (const p of FORWARD_PRESETS) expect(matchingPreset({ ...INITIAL_INPUTS, ...p.patch }).id).toBe(p.id);
    expect(matchingPreset({ ...INITIAL_INPUTS, fwdUsStockPct: 9 })).toBeNull();
  });
  it('says where every number comes from', () => {
    const lines = sourceLines();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('7.5% → 實質 5.2%');
    expect(lines.join()).not.toContain('代替');
    expect(lines[2]).toContain('Dimson');
    for (const s of FORWARD_SOURCES) expect(s.url).toMatch(/^https:\/\//);
  });
  it('the optimistic source needs less saving than the conservative one', () => {
    const rows = compareForwardSources(tw, { ...INITIAL_INPUTS, mcPaths: 300 }, INITIAL_INPUTS.target);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.jpm.successRate).toBeGreaterThan(by.vanguard.successRate);
    expect(by.jpm.required.monthly).toBeLessThan(by.vanguard.required.monthly);
  });
});
