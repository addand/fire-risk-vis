import { describe, it, expect } from 'vitest';
import { getCtx, flatMarket } from './_ctx.js';

const ctx = await getCtx();
const base = { retireAge: 60, assets: 2000, annualSpend: 40, partner: true, kids: false, insurancePremium: 0, portfolio: 'balanced', currentYear: 2026 };
const play = (inputs, market) => ctx.engine.runToEnd(ctx.engine.createGame({ inputs, seed: 11, library: ctx.library, market }), 'neutral');

describe('房貸、保費是固定名目金額；房租跟著通膨', () => {
  const infl = flatMarket(80, { inflation: 0.02 });
  it('房貸照月繳付到剩下的年數，換成今天的錢每年縮水，繳完那年寫進紀錄', () => {
    const s = play({ ...base, home: 'own', mortgageMonthly: 20000, mortgageYears: 5 }, infl);
    const loanPaid = (i) => s.history[i].spending - s.history[i + 1].spending;
    // 繳完之後的那年，支出少了大約一年房貸（24 萬 × 4 年通膨折算）
    const drop = s.history[4].spending - s.history[5].spending;
    expect(drop).toBeGreaterThan(24 / 1.02 ** 5 - 1);
    expect(drop).toBeLessThan(24 / 1.02 ** 3 + 1);
    expect(loanPaid(0)).toBeGreaterThan(0); // 房貸每年縮水，所以支出逐年小幅下降
    const done = s.log.filter((l) => l.marker === 'loanDone');
    expect(done).toHaveLength(1);
    expect(done[0].age).toBe(64);
  });
  it('保費每年依通膨縮水，沒繳就沒有 7 折', () => {
    const s = play({ ...base, home: 'family', insurancePremium: 6 }, infl);
    expect(s.inputs.insurance).toBe(true);
    const noIns = play({ ...base, home: 'family', insurancePremium: 0 }, infl);
    expect(noIns.inputs.insurance).toBe(false);
    const extra0 = s.history[0].spending - noIns.history[0].spending;
    const extra9 = s.history[9].spending - noIns.history[9].spending;
    expect(extra9).toBeLessThan(extra0);
  });
  it('房租用你填的金額，跟著通膨（今天的錢不變）；和家人同住不用付房租', () => {
    const rent = play({ ...base, home: 'rent', rentMonthly: 20000 }, infl);
    const fam = play({ ...base, home: 'family' }, infl);
    expect(rent.history[0].spending - fam.history[0].spending).toBeCloseTo(24, 6);
    expect(rent.history[8].spending - fam.history[8].spending).toBeCloseTo(24, 0);
  });
});
