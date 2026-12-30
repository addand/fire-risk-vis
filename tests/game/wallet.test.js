import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：總資產 0 萬還能「請一位看護，每年 36 萬」。付不起的選項不能憑空付錢：
// 路線 A（Alex 2026-12-30）：付不起就鎖住，灰色留在畫面上附一句吐槽；每張卡都留一個 1 萬以內的出口；借錢只走求生模式。
const ctx = await getCtx();
const E = ctx.engine;
const lib = ctx.library;
const poor = { assets: 120, annualSpend: 60 };

function* decisions(bot, seeds, inputsFor) {
  for (let seed = 1; seed <= seeds; seed++) {
    const g = E.createGame({ inputs: inputsFor(seed), seed, library: lib, market: ctx.market });
    let s = g.getState();
    for (let k = 0; k < 400 && s.phase !== 'over'; k++) {
      if (s.phase !== 'decision') {
        s = g.nextYear();
        continue;
      }
      const before = s;
      const id = E.BOTS[bot](s, s.pending);
      s = g.choose(id);
      yield { seed, before, after: s, opt: before.pending.options.find((o) => o.id === id) };
    }
  }
}

const runs = [];
for (const bot of ['random', 'frugal', 'enjoy', 'neutral']) {
  for (const inputsFor of [(seed) => E.randomInputs(seed, 2026), () => ({ ...DEFAULT_INPUTS, ...poor })]) {
    for (const d of decisions(bot, 120, inputsFor)) runs.push({ bot, ...d });
  }
}

describe('付得起檢查：每個事件、每個選項都一樣', () => {
  it('路線 A：能選的選項要嘛付得起，要嘛花費在 1 萬以內；付不起的灰掉、帶一句吐槽，不會自動改成跟孩子借', () => {
    let checked = 0;
    let locked = 0;
    for (const { before } of runs) {
      const p = before.pending;
      const room = p.wallet.room;
      for (const o of p.options) {
        const need = o.need ?? o.cost;
        const tag = `${p.eventId}/${o.id} seed ${before.seed} age ${p.age}: need ${need} room ${room}`;
        expect(o.borrow, tag).toBeUndefined();
        expect(o.label, tag).not.toMatch(/錢不夠，跟.+借/);
        // 事件庫保證每張卡都有出口，所以從來不需要「全部都付不起時留一個」
        expect(o.fallback, tag).toBeUndefined();
        if (o.disabled) {
          if (!o.locked) {
            expect(o.lockText, tag).toMatch(/\S/);
            locked++;
          }
          continue;
        }
        if (need > room + 0.1) expect(need, tag).toBeLessThanOrEqual(E.V.broke.freeExit + 1e-9);
        checked++;
      }
      expect(p.options.some((o) => !o.disabled), `${p.eventId} seed ${before.seed} 至少一個能選`).toBe(true);
    }
    expect(checked).toBeGreaterThan(5000);
    expect(locked).toBeGreaterThan(0);
  });

  it('存款不夠付 1 萬以內的花費：記進明年的缺口，不會變成跟家人借的錢，資產不會變成負的', () => {
    let short = 0;
    for (const { before, after, opt } of runs) {
      expect(after.assets, `${before.pending.eventId}`).toBeGreaterThanOrEqual(0);
      if (before.pending.eventId === 'lifeline') continue;
      if (opt.cost > before.assets + 0.05) {
        expect(after.pocketShort || 0, `${before.pending.eventId}/${opt.id}`).toBeGreaterThan(before.pocketShort || 0);
        short++;
      }
      expect(after.familyDebt || 0, `${before.pending.eventId}/${opt.id}`).toBeLessThanOrEqual((before.familyDebt || 0) + 1e-9);
    }
    expect(short).toBeGreaterThan(0);
  });

  it('錢用完以後要照顧：出的是長照 2.0 那張卡，看護付不起就停用，長照和家人照應一定能選', () => {
    let broke = 0;
    for (const { before } of runs) {
      const p = before.pending;
      const card = lib.byId[p.eventId];
      if (!card.tags.includes('care') || card.trigger !== 'mandatory') continue;
      if (before.moneyOutAge === null) {
        expect(p.eventId, `seed ${before.seed}`).not.toBe('care_needed_broke');
        continue;
      }
      broke++;
      expect(p.eventId).toBe('care_needed_broke');
      const ltc = p.options.find((o) => o.id === 'ltc');
      const fam = p.options.find((o) => o.id === 'family');
      const aide = p.options.find((o) => o.id === 'aide');
      expect(!fam.disabled).toBe(true);
      // need、room 都四捨五入到 0.1 萬，差不到 0.1 時看不出誰大
      if (ltc.need < p.wallet.room - 0.1) expect(!ltc.disabled, `seed ${before.seed}`).toBe(true);
      if (aide.need > p.wallet.room + 0.1) {
        expect(aide.disabled, `seed ${before.seed} room ${p.wallet.room}`).toBe(true);
        expect(aide.perYear).toBeGreaterThan(20);
      }
    }
    expect(broke).toBeGreaterThan(5);
  });

  it('存款 0 萬時，看護和安養中心不會是能選的（Alex 回報的那一局）', () => {
    for (const { before } of runs) {
      const p = before.pending;
      if (before.assets > 0.5) continue;
      for (const o of p.options) {
        const care = (lib.byId[p.eventId].options.find((x) => x.id === o.id).effects || []).find((e) => e.type === 'care');
        if (care && (care.mode === 'aide' || care.mode === 'facility')) expect(o.disabled, `${p.eventId}/${o.id} seed ${before.seed}`).toBe(true);
      }
    }
  });
});
