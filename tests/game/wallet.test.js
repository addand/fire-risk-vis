import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：總資產 0 萬還能「請一位看護，每年 36 萬」。付不起的選項不能憑空付錢：
// 只能是跟家人借（一次花的錢）或安全網（錢用完時的長照 2.0、家人照顧），每年都要付的費用要看每年金額 × 年數。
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
  it('能選的選項：要嘛付得起（一次的 + 每年的 × 年數），要嘛是借錢，要嘛是全部都付不起時留下的那一個', () => {
    let checked = 0;
    for (const { before } of runs) {
      const p = before.pending;
      const room = p.wallet.room;
      for (const o of p.options) {
        if (o.disabled) continue;
        const need = o.need ?? o.cost;
        const tag = `${p.eventId}/${o.id} seed ${before.seed} age ${p.age}: need ${need} room ${room}`;
        if (need > room + 0.1) expect(o.borrow || o.fallback, tag).toBe(true);
        // 每年都要付的不能用借的（除非全部都付不起）
        if (o.perYear > 0 && need > room + 0.1) expect(o.fallback, tag).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('選了一次花錢但付不起的選項：一定記成跟家人借的錢，資產不會變成負的', () => {
    let borrowed = 0;
    for (const { before, after, opt } of runs) {
      expect(after.assets, `${before.pending.eventId}`).toBeGreaterThanOrEqual(0);
      if (opt.borrow && opt.cost > before.pending.wallet.room + 0.1) {
        expect((after.familyDebt || 0) + (after.pocketShort || 0), `${before.pending.eventId}/${opt.id}`).toBeGreaterThan((before.familyDebt || 0) + (before.pocketShort || 0));
        borrowed++;
      }
    }
    expect(borrowed).toBeGreaterThan(0);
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
      if (ltc.need <= p.wallet.room + 0.1) expect(!ltc.disabled).toBe(true);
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
        if (care && (care.mode === 'aide' || care.mode === 'facility')) expect(o.disabled || o.fallback, `${p.eventId}/${o.id} seed ${before.seed}`).toBe(true);
      }
    }
  });
});
