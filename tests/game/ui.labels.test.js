// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { diceBlock } from '../../game/src/ui/components/dice.js';
import { walletShortText } from '../../game/src/ui/components/decision.js';

describe('擲骰條和錢包標籤', () => {
  it('門檻靠近兩端時不另外標數字，範圍文字不會疊成「1–2020」', () => {
    const at = (p) => diceBlock({ p, success: true, roll: 7, lucky: true, deltas: {}, money: 0 }, { animate: false });
    for (const p of [0.05, 0.2, 0.25, 0.75, 0.9]) expect(at(p).querySelector('[data-testid="scale-mid"]'), `p ${p}`).toBeNull();
    expect(at(0.5).querySelector('[data-testid="scale-mid"]').textContent).toBe('50');
    expect(at(0.2).querySelector('.scale-a').textContent).toBe('好運 1–20');
  });
  it('每年都要付的費用寫每年多少', () => {
    expect(walletShortText({ cost: 0, perYear: 36 })).toBe('錢不夠（每年要 36 萬）');
    expect(walletShortText({ cost: 12 })).toBe('錢不夠（要 12 萬）');
  });
});
