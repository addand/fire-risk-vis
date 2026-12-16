import { describe, it, expect } from 'vitest';
import { compactMoneyForStep } from '../../src/adapters/presenters/format.js';

describe('compactMoneyForStep', () => {
  it('keeps half-萬 ticks distinct when the step is 5,000', () => {
    const f = compactMoneyForStep('TWD', 5000);
    const labels = [70000, 75000, 80000, 85000, 90000].map(f);
    expect(labels).toEqual(['7.0萬', '7.5萬', '8.0萬', '8.5萬', '9.0萬']);
    expect(new Set(labels).size).toBe(labels.length);
  });
  it('drops decimals when the step is a whole 萬', () => {
    expect(compactMoneyForStep('TWD', 10000)(80000)).toBe('8萬');
  });
  it('formats USD in k', () => {
    expect(compactMoneyForStep('USD', 500)(2500)).toBe('$2.5k');
  });
});
