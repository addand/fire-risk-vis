import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { prepareMarket, realReturn } from '../../game/src/engine/index.js';

const raw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));
const geo = (rs) => Math.exp(rs.reduce((a, r) => a + Math.log(1 + r), 0) / rs.length) - 1;
const realOf = (years, key) => geo(years.map((y) => (1 + y[key]) / (1 + y.inflation) - 1));

describe('遊戲的報酬假設和原網站台灣版預設一致', () => {
  it('預設用前瞻報酬：各資產長期實質平均等於前瞻值', () => {
    const m = prepareMarket(raw);
    expect(realOf(m, 'twStock')).toBeCloseTo(0.05, 6);
    expect(realOf(m, 'usStock')).toBeCloseTo(0.038, 6);
    expect(realOf(m, 'usBond')).toBeCloseTo(0.021, 6);
    expect(realOf(m, 'cash')).toBeCloseTo(0, 6);
  });
  it('平衡組合（股 60／債 40）扣費用後長期實質報酬約 4–5.5%，不是原始歷史的 9% 以上', () => {
    const fwd = geo(prepareMarket(raw).map((y) => realReturn(y, 0.6, 0.4, 0)));
    const hist = geo(prepareMarket(raw, { returnMode: 'historical' }).map((y) => realReturn(y, 0.6, 0.4, 0)));
    expect(fwd).toBeGreaterThan(0.04);
    expect(fwd).toBeLessThan(0.055);
    expect(hist).toBeGreaterThan(0.085);
  });
  it('前瞻報酬保留歷史漲跌形狀：跌的年份還是跌', () => {
    const fwd = prepareMarket(raw);
    const hist = prepareMarket(raw, { returnMode: 'historical' });
    const worst = hist.reduce((a, y, i) => (y.twStock < hist[a].twStock ? i : a), 0);
    expect(fwd[worst].twStock).toBeLessThan(-0.3);
  });
});
