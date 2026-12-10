import { describe, it, expect } from 'vitest';
import { decodeHash, encodeHash } from '../../src/adapters/state/urlState.js';
import { DEFAULT_INPUTS } from '../../src/application/inputs.js';

describe('URL hash state', () => {
  it('round-trips the changed fields only', () => {
    const inputs = { ...DEFAULT_INPUTS, spending: 45000, target: 0.99, ltcEnabled: true };
    const hash = encodeHash(inputs, DEFAULT_INPUTS);
    expect(hash).toBe('#spend=45000&goal=99&ltc=1');
    expect(decodeHash(hash)).toEqual({ spending: 45000, target: 0.99, ltcEnabled: true });
  });
  it('ignores malformed numbers', () => {
    expect(decodeHash('#spend=abc&stock=60')).toEqual({ stockPct: 60 });
  });
});
