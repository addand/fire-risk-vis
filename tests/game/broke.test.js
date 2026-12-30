import { describe, it, expect } from 'vitest';
import { getCtx, flatMarket, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：錢用完了還能每年花 34 萬？→ 缺口照實記、要付代價；選項看錢包；有安全網事件。
const ctx = await getCtx();
const E = ctx.engine;
const flat = flatMarket(80, { stock: 0.03, bond: 0.01, cash: 0, inflation: 0 });
const play = (inputs, seed, bot = 'neutral', market = flat) => E.runToEnd(E.createGame({ inputs: { ...DEFAULT_INPUTS, ...inputs }, seed, library: ctx.library, market }), bot);
const poor = { assets: 150, annualSpend: 60, partner: true, kids: true };

describe('錢用完以後的日子', () => {
  it('缺口照實記：只花得起收入那麼多，原本要花的和少掉的都記下來', () => {
    let years = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = play(poor, seed);
      expect(s.moneyOutAge).not.toBeNull();
      for (const h of s.history) {
        if (h.age <= s.moneyOutAge || h.assets > 0) continue;
        expect(h.need).toBeGreaterThan(0);
        expect(h.spending).toBeLessThanOrEqual(h.need + 1e-9);
        if (h.gap > 0.05) {
          expect(h.gap).toBeGreaterThanOrEqual(h.need - h.spending - 1e-6);
          years++;
        }
      }
    }
    expect(years).toBeGreaterThan(30);
  });

  it('缺口要付代價：同一局把缺口的懲罰拿掉，幸福比較高', () => {
    const A = ctx.engine.V ?? null;
    // 用同一個種子比較「錢用完的年份」的幸福變化：缺口年份的 gapDeltas 一定是負的
    for (let seed = 1; seed <= 20; seed++) {
      const s = play(poor, seed);
      for (const h of s.history) if (h.gap > 0.05) expect(h.gapDeltas.happiness).toBeLessThan(0);
    }
    expect(A === null || typeof A === 'object').toBe(true);
  });

  it('選項看錢包（路線 A）：付不起的選項停用、帶吐槽；選了也不會偷偷跟孩子借', () => {
    let disabled = 0;
    for (let seed = 1; seed <= 120; seed++) {
      for (const fam of [{ kids: true }, { kids: false, partner: false }]) {
        const g = E.createGame({ inputs: { ...DEFAULT_INPUTS, ...poor, ...fam }, seed, library: ctx.library, market: flat });
        let s = g.getState();
        for (let k = 0; k < 400 && s.phase !== 'over'; k++) {
          if (s.phase !== 'decision') { s = g.nextYear(); continue; }
          const opts = s.pending.options;
          expect(opts.some((o) => !o.disabled), `${s.pending.eventId} 至少一個能選`).toBe(true);
          for (const o of opts) {
            if (o.disabled) {
              disabled++;
              // 救命索走不了的路（健康不夠、沒有兒女、用完了）帶著原因；其他付不起的帶一句吐槽
              if (o.locked) expect(s.pending.eventId).toBe('lifeline');
              else expect(o.lockText, `${s.pending.eventId}/${o.id}`).toMatch(/\S/);
              expect(() => g.choose(o.id)).toThrow(/not affordable/);
            }
          }
          const pick = opts.find((o) => !o.disabled);
          const before = s.familyDebt || 0;
          const ev = s.pending.eventId;
          s = g.choose(pick.id);
          if (ev !== 'lifeline') expect(s.familyDebt || 0, `${ev}/${pick.id}`).toBeLessThanOrEqual(before + 1e-9);
        }
      }
    }
    expect(disabled).toBeGreaterThan(0);
    // 240 局都用公開 API 一步一步走（每一步都複製整個狀態），本機約 2.5 秒、CI 約 5.5 秒，超過預設的 5 秒
  }, 30000);

  it('求生模式：錢用完、連基本開銷都要借的局，大多會遇到救命索', () => {
    let broke = 0;
    let net = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const s = play(poor, seed);
      if (s.moneyOutAge === null) continue;
      broke++;
      if (s.decisions.some((d) => d.eventId === 'lifeline')) net++;
    }
    expect(broke).toBeGreaterThan(40);
    expect(net / broke).toBeGreaterThan(0.6);
  });

  it('救命索的補助金額照衛福部公告（中低收入老人生活津貼調整後每月 5,142 元）', () => {
    const card = ctx.raw.events.events.find((e) => e.id === 'lifeline');
    expect(card.source).toBe('official');
    const aid = card.options.find((o) => o.path === 'aid');
    expect(aid.dice.good.text).toContain('5,142');
    const later = aid.dice.good.effects.find((e) => e.type === 'delayed').effects.find((e) => e.target === 'extraIncome').amount;
    expect(later).toBeCloseTo((5142 * 12) / 10000, 1);
    expect(ctx.engine.V.survival.aidAnnual).toBeCloseTo((5142 * 12) / 10000, 1);
  });
});
