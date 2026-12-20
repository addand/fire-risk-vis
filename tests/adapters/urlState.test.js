import { describe, it, expect } from 'vitest';
import { decodeHash, encodeHash } from '../../src/adapters/state/urlState.js';
import { DEFAULT_INPUTS } from '../../src/application/inputs.js';

describe('URL hash state', () => {
  it('round-trips the changed fields only', () => {
    const inputs = { ...DEFAULT_INPUTS, spending: 45000, target: 0.99, upliftEnabled: true, returnMode: 'forward' };
    const hash = encodeHash(inputs, DEFAULT_INPUTS);
    expect(hash).toBe('#spend=45000&goal=99&ret=forward&up=1');
    expect(decodeHash(hash)).toEqual({ spending: 45000, target: 0.99, upliftEnabled: true, returnMode: 'forward' });
  });
  it('turns an old retirement-length link into a plan-end age', () => {
    expect(decodeHash('#age=45&yrs=40')).toEqual({ retireAge: 45, planEndAge: 85 });
  });
  it('ignores malformed numbers', () => {
    // an old stock share goes 3:1 to US and Taiwan stocks; old links left bond/cash out when 0
    expect(decodeHash('#spend=abc&stock=60')).toEqual({ usStockPct: 45, twStockPct: 15, usBondPct: 0, cashPct: 0 });
  });
});
