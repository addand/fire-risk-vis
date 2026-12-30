// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { diceBlock } from '../../game/src/ui/components/dice.js';
import { walletShortText } from '../../game/src/ui/components/decision.js';

describe('擲骰條和錢包標籤', () => {
  it('門檻靠近兩端時不另外標數字，範圍文字不會疊成「1–2020」', () => {
    const at = (p) => diceBlock({ p, good: true, title: '神清氣爽', roll: 7, deltas: {}, money: 0 }, { animate: false });
    for (const p of [0.05, 0.2, 0.25, 0.75, 0.9]) expect(at(p).querySelector('[data-testid="scale-mid"]'), `p ${p}`).toBeNull();
    expect(at(0.5).querySelector('[data-testid="scale-mid"]').textContent).toBe('50');
    expect(at(0.2).querySelector('.scale-a').textContent).toBe('好結果 1–20');
    expect(at(0.2).querySelector('.scale-b').textContent).toBe('壞結果 21–100');
    expect(at(0.2).querySelector('[data-testid="dice-headline"]').textContent).toBe('神清氣爽');
  });
  it('每年都要付的費用寫每年多少', () => {
    expect(walletShortText({ cost: 0, perYear: 36 })).toBe('錢不夠（每年要 36 萬）');
    expect(walletShortText({ cost: 12 })).toBe('錢不夠（要 12 萬）');
    expect(walletShortText({ cost: 0 })).toBe('存款見底');
  });
});

describe('求生模式和結局的文字', async () => {
  const { optionButtonForTest } = await import('../../game/src/ui/components/decision.js').then((m) => ({ optionButtonForTest: m.optionButton }));
  const { agesText, afterMoneyView } = await import('../../game/src/ui/pages/ending.js');
  it('救命索走不了的路寫原因，不寫錢不夠', () => {
    if (!optionButtonForTest) return;
    const b = optionButtonForTest({ id: 'family', label: '開口跟孩子借錢', disabled: true, locked: '沒有兒女可以開口', cost: 0, hints: [] }, () => {});
    expect(b.querySelector('[data-testid="option-locked"]').textContent).toBe('沒有兒女可以開口');
    expect(b.querySelector('[data-testid="wallet-short"]')).toBeNull();
    expect(b.dataset.wallet).toBe('locked');
  });
  it('結局卡：過世寫死因、破產寫靠別人過日子', () => {
    const st = { inputs: { retireAge: 60 } };
    expect(agesText(st, { deathAge: 82, deathCause: 'health', disease: '肺炎' })).toBe('60 歲退休・82 歲因為肺炎過世');
    expect(agesText(st, { deathAge: 88, deathCause: 'table' })).toBe('60 歲退休・88 歲過世');
    expect(agesText(st, { deathAge: 79, deathCause: 'bankrupt' })).toBe('60 歲退休・79 歲起靠別人過日子');
  });
  it('錢用完之後的日子：每月能花多少，和少花一點、晚兩年退休的對照', () => {
    const st = { ending: { afterMoneyOut: { age: 72, years: 9, monthly: 1.5, neededMonthly: 3, borrowed: 20, debt: 12 } } };
    const node = afterMoneyView(st, { mine: { moneyOutAge: 72 }, spendLess: { moneyOutAge: 76, cut: 0.1 }, retireLater: { moneyOutAge: null, endAge: 90, cause: 'table', years: 2 } });
    expect(node.querySelector('[data-testid="after-money-headline"]').textContent).toBe('你 72 歲錢用完，之後 9 年平均每月只有 1.5 萬可以花（原本要 3 萬）。');
    const items = [...node.querySelectorAll('[data-testid="after-money-compare"] li')].map((li) => li.textContent);
    expect(items).toEqual(['照你這樣過：72 歲錢用完', '每年少花 10%：76 歲錢用完', '晚 2 年退休：錢夠用到 90 歲過世']);
    expect(afterMoneyView({ ending: { afterMoneyOut: null } }, null)).toBeNull();
  });
});
