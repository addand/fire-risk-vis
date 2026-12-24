import { describe, it, expect } from 'vitest';
import { chartTitles } from '../../src/adapters/presenters/chartTitles.js';

const m = (v) => `${Math.round(v / 1e4)}萬`;
function vm(overrides = {}) {
  return {
    compact: m,
    inputs: { spending: 1_200_000 },
    fan: { checkAge: 95, endAge: 95, bands: [{ age: 95, p5: 0, p50: 5_000_000 }] },
    tail: { failedCount: 2, endAge: 95, tail: [{ ruinAge: 80 }, { ruinAge: 74 }, { ruinAge: null }] },
    failure: { checkAge: 95, points: [{ age: 95, share: 0.06 }], longevity: { outliveShare: 0.03 } },
    curve: { target: 0.95, maxSpending: 1_000_000 },
    scenarios: { rows: [{ id: 'normal', label: '一般', successRate: 0.94 }, { id: 'c', label: '1990 重演', successRate: 0.61 }] },
    sequenceRisk: { points: [
      { earlyReturn: -0.02, ruined: true }, { earlyReturn: 0.01, ruined: false },
      { earlyReturn: 0.05, ruined: false }, { earlyReturn: 0.1, ruined: false },
    ] },
    cashflow: {
      first: { age: 55 },
      peak: { age: 85, spending: 1_200_000, costs: 0, uplift: 540_000, care: 264_000, income: 288_000, withdrawal: 1_716_000 },
    },
    ...overrides,
  };
}

describe('conclusion titles', () => {
  const t = chartTitles(vm());
  it('keeps the chart name as a small label', () => {
    expect(t.v3.eyebrow).toBe('累積耗盡比例');
  });
  it('states each chart\'s answer for the current settings', () => {
    expect(t.v1.title).toBe('95 歲時，一半的情況資產還有 500萬 以上；最差 5% 的情況已經用完');
    expect(t.v2.title).toBe('最壞的情況，74 歲就用完錢');
    expect(t.v3.title).toBe('95 歲前錢用完的機率約 6%；把壽命算進來，錢比人先走約 3%');
    expect(t.v4.title).toBe('想有 95% 的把握，每年最多花約 100萬，比目前少 20萬');
    expect(t.v5.title).toBe('最傷的是「1990 重演」：若遇到，成功率從 94% 降到 61%');
    expect(t.v6.title).toBe('退休頭 10 年報酬最差的四分之一，100% 用完錢；最好的四分之一沒有一條用完');
    expect(t.v7.title).toBe('85 歲以後最吃緊：每年要從資產提領約 172萬，年金只付得了 14%');
  });
  it('handles plans with no failures and no pension', () => {
    const t2 = chartTitles(vm({
      tail: { failedCount: 0, endAge: 95, tail: [] },
      cashflow: { first: { age: 40 }, peak: { age: 40, spending: 40_000, costs: 0, uplift: 0, care: 0, income: 0, withdrawal: 40_000 } },
    }));
    expect(t2.v2.title).toBe('就算是最壞的情況，錢也撐到 95 歲');
    expect(t2.v7.title).toBe('每年要從資產提領約 4萬，沒有年金收入可以分擔');
  });
});
