import { describe, it, expect } from 'vitest';
import { survival, lifeExpectancy, ageWhenSurvivalBelow, TW_LIFE_TABLE_114 } from '../../src/domain/lifeTable.js';

describe('114 年生命表', () => {
  it('matches the table exactly at its ages', () => {
    const { ages, female } = TW_LIFE_TABLE_114;
    ages.forEach((a, i) => expect(survival('female', 60, a)).toBeCloseTo(female[i] / female[0], 6));
  });
  it('reproduces the official life expectancy at 65', () => {
    expect(lifeExpectancy('male', 65)).toBeCloseTo(18.77, 1);
    expect(lifeExpectancy('female', 65)).toBeCloseTo(22.9, 1);
  });
  it('declines with age and reaches 5% in the late 90s', () => {
    expect(survival('male', 55, 70)).toBeGreaterThan(survival('male', 55, 80));
    const a = ageWhenSurvivalBelow('female', 55);
    expect(a).toBeGreaterThan(92);
    expect(a).toBeLessThan(106);
  });
});
