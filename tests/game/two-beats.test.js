import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';
import { settleInfo, settleMs, marketLabel } from '../../game/src/ui/app/settle.js';
import { laterText } from '../../game/src/ui/components/decision.js';

// Alex 2026-12-30：一年分成「事件拍 → 結算拍 → 下一年」。事件拍顯示年初的數字，結算拍從年初滾到年底。
const ctx = await getCtx();
const E = ctx.engine;
const games = [];
for (const bot of ['random', 'frugal', 'enjoy']) {
  for (let seed = 1; seed <= 200; seed++) {
    games.push(E.runToEnd(E.createGame({ inputs: E.randomInputs(seed, 2026), seed, library: ctx.library, market: ctx.market }), bot));
  }
}

describe('每一年的年初數字', () => {
  it('今年年初 = 去年年底（資產和三個指標），第一年年初 = 一開始的資產', () => {
    for (const s of games) {
      const H = s.history;
      expect(H[0].start.assets, `seed ${s.seed}`).toBeCloseTo(s.inputs.assets, 6);
      for (let i = 1; i < H.length; i++) {
        const tag = `seed ${s.seed} age ${H[i].age}`;
        expect(H[i].start.assets, tag).toBeCloseTo(H[i - 1].assets, 6);
        for (const k of ['wealth', 'health', 'happiness']) expect(H[i].start[k], `${tag} ${k}`).toBeCloseTo(H[i - 1][k], 6);
      }
    }
  });
});

describe('結算條', () => {
  it('生活與事件 + 市場 = 年底 − 年初；市場就是引擎當年的市場損益；股市漲跌幅是當年的股票報酬', () => {
    let crash = 0;
    for (const s of games) {
      const decided = new Set(s.decisions.map((d) => d.yearIndex));
      for (const h of s.history) {
        const info = settleInfo(h, { decision: decided.has(h.yearIndex) });
        const tag = `seed ${s.seed} age ${h.age}`;
        expect(info.life + info.market, tag).toBeCloseTo(h.assets - h.start.assets, 6);
        expect(info.market, tag).toBe(h.marketGain);
        expect(info.stockText, tag).toContain(`${Math.abs(Math.round(h.stockReturn * 100))}%`);
        expect(info.lifeName).toBe(decided.has(h.yearIndex) ? '事件與生活' : '生活');
        // 紅漲綠跌的方向跟股市一致，箭頭跟著走
        if (Math.round(h.stockReturn * 100) < 0) expect(info.arrow, tag).toBe('↘');
        if (Math.round(h.stockReturn * 100) > 0) expect(info.arrow, tag).toBe('↗');
        if (h.stockReturn <= -0.2 && h.marketGain < 0) {
          expect(info.label).toBe('⛈ 股災來襲');
          crash++;
        }
        // 大跌大漲停久一點，倍速照比例縮短
        expect(settleMs(info, 1)).toBe(info.dramatic ? 2000 : 1000);
        expect(settleMs(info, 4)).toBe(info.dramatic ? 500 : 250);
      }
    }
    expect(crash).toBeGreaterThan(50);
    expect(marketLabel(0.25)).toBe('☀ 股市大漲');
  });
});

describe('確定效果裡之後才動的部分寫成金額', () => {
  it('開銷砍一成、連 3 年：寫出每年少花多少萬', () => {
    const card = ctx.raw.events.events.find((e) => e.id === 'market_crash');
    const cut = card.options.find((o) => o.id === 'cut');
    const later = E.laterEffects(cut.effects, { annualSpend: 48 });
    expect(later).toEqual([{ kind: 'spend', perYear: -4.8, years: 3 }]);
    expect(laterText(later[0])).toBe('每年少花 4.8 萬，連 3 年');
    expect(laterText({ kind: 'spend', perYear: 16.8, years: 1 })).toBe('今年多花 16.8 萬');
    expect(laterText({ kind: 'income', perYear: 6, years: null })).toBe('之後每年多收 6 萬');
  });
  it('每個選項的確定效果：要嘛有膠囊、要嘛有之後的說明、要嘛是真的什麼都不動', () => {
    for (const s of games.slice(0, 200)) {
      for (const e of s.log.filter((x) => x.kind === 'decision')) {
        expect(Array.isArray(e.sureLater), e.eventId).toBe(true);
        for (const x of e.sureLater) expect(typeof laterText(x)).toBe('string');
      }
    }
  });
});
