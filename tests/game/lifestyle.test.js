import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS, seedFor } from './_ctx.js';

const ctx = await getCtx();
const E = ctx.engine;
const start = (inputs, seed = 1) => E.createGame({ inputs: { ...DEFAULT_INPUTS, ...inputs }, seed, library: ctx.library, market: ctx.market });

describe('生活等級：依年花費（不含房租房貸保險）和人數，只影響文字', () => {
  it('分界：每人 32.4 萬，低於 0.8 倍精打細算、高於 1.25 倍寬裕', () => {
    expect(start({ annualSpend: 48, partner: true }).getState().lifestyle).toBe('frugal'); // 48 / 64.8 = 0.74
    expect(start({ annualSpend: 65, partner: true }).getState().lifestyle).toBe('normal');
    expect(start({ annualSpend: 48, partner: false, kids: false }).getState().lifestyle).toBe('comfortable'); // 48 / 32.4 = 1.48
    expect(start({ annualSpend: 30, partner: false, kids: false }).getState().lifestyle).toBe('normal');
    // 房租不算進生活花費
    expect(start({ annualSpend: 48, partner: true, home: 'rent', rentMonthly: 30000 }).getState().lifestyle).toBe('frugal');
  });

  it('同樣的錢、同樣的種子：生活等級不改任何數字', () => {
    const a = E.runToEnd(start({ annualSpend: 48 }, 7), 'neutral');
    const lib2 = E.loadLibrary(JSON.parse(JSON.stringify({ ...ctx.raw, events: { ...ctx.raw.events, events: ctx.raw.events.events.map(({ textByLifestyle, ...e }) => ({ ...e, options: e.options.map(({ labelByLifestyle, resultTextByLifestyle, ...o }) => o) })) } })));
    const b = E.runToEnd(E.createGame({ inputs: { ...DEFAULT_INPUTS, annualSpend: 48 }, seed: 7, library: lib2, market: ctx.market }), 'neutral');
    expect(a.history.map((h) => h.assets)).toEqual(b.history.map((h) => h.assets));
    expect(a.ending.averages).toEqual(b.ending.averages);
  });

  it('有生活等級條件的灰字只出現在對的等級；每年紀錄都帶等級和花費', () => {
    const grayTier = new Map(ctx.raw.gray.lines.filter((l) => l.conditions?.lifestyle).map((l) => [l.text, l.conditions.lifestyle]));
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      for (const spend of [30, 60, 110]) {
        const s = E.runToEnd(start({ annualSpend: spend }, seedFor(31, i)), 'random');
        for (const h of s.history) {
          expect(['frugal', 'normal', 'comfortable']).toContain(h.lifestyle);
          expect(Number.isFinite(h.spending)).toBe(true);
        }
        const tierAt = new Map(s.history.map((h) => [h.yearIndex, h.lifestyle]));
        for (const l of s.log) {
          if (l.kind !== 'gray' || !grayTier.has(l.text)) continue;
          expect(grayTier.get(l.text)).toContain(tierAt.get(l.yearIndex));
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('事件文字依等級換版本', () => {
    const card = ctx.raw.events.events.find((e) => e.id === 'japan_trip');
    expect(card.textByLifestyle.frugal).toBeTruthy();
    let found = { frugal: 0, comfortable: 0 };
    for (let i = 0; i < 400 && !(found.frugal && found.comfortable); i++) {
      for (const [spend, tier] of [[30, 'frugal'], [130, 'comfortable']]) {
        const g = start({ annualSpend: spend, partner: true }, seedFor(77, i));
        for (let y = 0; y < 50 && !g.isOver(); y++) {
          const s = g.getState();
          if (s.phase === 'decision') {
            if (s.pending.eventId === 'japan_trip' && s.pending.lifestyle === tier) {
              expect(s.pending.text).toBe(card.textByLifestyle[tier]);
              found[tier]++;
            }
            g.choose(s.pending.options.find((o) => !o.disabled).id);
          } else g.nextYear();
        }
      }
    }
    expect(found.frugal + found.comfortable).toBeGreaterThan(0);
  });

  it('事件庫驗證：生活等級欄位寫錯會被抓到', () => {
    const bad = JSON.parse(JSON.stringify(ctx.raw));
    bad.events.events[0].textByLifestyle = { rich: '…' };
    bad.gray.lines[0].conditions = { lifestyle: ['luxury'] };
    const res = E.validateLibrary(bad);
    expect(res.ok).toBe(false);
    expect(res.errors.join('\n')).toMatch(/unknown lifestyle "rich"/);
    expect(res.errors.join('\n')).toMatch(/lifestyle must be an array/);
  });
});
