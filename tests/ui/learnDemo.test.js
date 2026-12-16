import { describe, it, expect } from 'vitest';
import { iconLayout } from '../../src/ui/learnDemo.js';

const ruined = (cells) => cells.filter((c) => c.ruined).map((c) => c.slot);

describe('iconLayout (learn page icon array)', () => {
  it('marks exactly `fail` of n icons as ruined', () => {
    for (const layout of ['sorted', 'scattered']) {
      expect(ruined(iconLayout(100, 5, layout))).toHaveLength(5);
      expect(ruined(iconLayout(100, 0, layout))).toHaveLength(0);
    }
  });

  it('sorted layout puts ruined icons last', () => {
    expect(ruined(iconLayout(100, 3, 'sorted'))).toEqual([97, 98, 99]);
  });

  it('scattered layout only adds icons as fail grows (stable under the slider)', () => {
    const a = new Set(ruined(iconLayout(100, 5, 'scattered', 7)));
    const b = ruined(iconLayout(100, 6, 'scattered', 7));
    expect(b.filter((s) => !a.has(s))).toHaveLength(1);
    expect([...a].every((s) => b.includes(s))).toBe(true);
  });
});
