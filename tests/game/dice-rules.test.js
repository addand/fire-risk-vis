import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30 的四條規則：路線 A 鎖定（requires、灰色保留、吐槽、每張卡至少一個出口）、
// 家庭變體優先序、不用沒定義的數值、好壞兩條路結算年限一樣。這裡用 schema 和實際的錢包檢查把它們釘住。
const ctx = await getCtx();
const E = ctx.engine;
const raw = ctx.raw;
const clone = (x) => JSON.parse(JSON.stringify(x));
const validate = (events) => E.validateLibrary({ ...raw, events });
const firstDice = (events) => {
  for (const e of events.events) for (const o of e.options) if (o.dice) return { e, o };
  throw new Error('no dice');
};

describe('schema：擲骰兩條路的規則', () => {
  it('現在的事件庫完全通過', () => {
    const r = validate(raw.events);
    expect(r.errors).toEqual([]);
  });

  it('少了壞結果、或還在用舊的 stake／success／fail，會被擋下來', () => {
    const ev = clone(raw.events);
    const { o } = firstDice(ev);
    delete o.dice.bad;
    o.dice.stake = '舊寫法';
    const msg = validate(ev).errors.join('\n');
    expect(msg).toMatch(/both a good and a bad outcome/);
    expect(msg).toMatch(/dice\.stake is not used any more/);
  });

  it('好結果不能扣分，壞結果不能加分', () => {
    const ev = clone(raw.events);
    const { o } = firstDice(ev);
    o.dice.good.effects = [{ type: 'instant', target: 'happiness', amount: -1 }];
    o.dice.bad.effects = [{ type: 'instant', target: 'health', amount: 2 }];
    const msg = validate(ev).errors.join('\n');
    expect(msg).toMatch(/good outcome must not lower anything/);
    expect(msg).toMatch(/bad outcome must not raise/);
  });

  it('好結果延後的扣錢也算扣分', () => {
    const ev = clone(raw.events);
    const { o } = firstDice(ev);
    o.dice.good.effects = [{ type: 'delayed', years: 2, effects: [{ type: 'instant', target: 'assets', amount: -5 }] }];
    expect(validate(ev).errors.join('\n')).toMatch(/good outcome must not lower anything/);
  });

  it('擲骰不能動 NPC 好感度這種沒定義的數值', () => {
    const ev = clone(raw.events);
    const { o } = firstDice(ev);
    o.dice.bad.effects = [{ type: 'npc', npc: 'ahming', affinity: -1 }];
    expect(validate(ev).errors.join('\n')).toMatch(/must not change NPC affinity/);
  });

  it('通用文字提到另一半或孩子，卡片又沒保證他們在，就要寫進家庭變體', () => {
    const ev = clone(raw.events);
    const card = ev.events.find((e) => e.id === 'appliances_break');
    const o = card.options.find((x) => x.id === 'repair');
    o.dice.bad.text = '熱水器壞了，你跟另一半吵了一架。';
    o.dice.good.textByFamily = { solo: '孩子幫你修好了。' };
    const msg = validate(ev).errors.join('\n');
    expect(msg).toMatch(/mentions a partner but the card does not require one/);
    expect(msg).toMatch(/textByFamily\.solo: mentions kids/);
  });

  it('好壞兩條路拿回錢的年數要一樣，提前清算要明寫', () => {
    const ev = clone(raw.events);
    const card = ev.events.find((e) => e.id === 'kid_startup');
    const o = card.options.find((x) => x.id === 'lend');
    expect(o.dice.bad.settlesEarly).toBe(true);
    delete o.dice.bad.settlesEarly;
    expect(validate(ev).errors.join('\n')).toMatch(/settle in different years/);
  });

  it('事件庫裡的投資、借錢：兩邊年數一樣，不一樣的只有明寫提前清算的孩子創業', () => {
    const years = (effs) => (effs || []).find((x) => x.type === 'delayed' && x.effects.some((y) => y.target === 'assets'))?.years ?? null;
    const early = [];
    for (const e of raw.events.events) for (const o of e.options) {
      if (!o.dice) continue;
      const a = years(o.dice.good.effects);
      const b = years(o.dice.bad.effects);
      if (a === null || b === null || a === b) continue;
      early.push(`${e.id}.${o.id}`);
    }
    expect(early.sort()).toEqual(['kid_startup.half', 'kid_startup.lend']);
  });

  it('requires 只接受 assets／kids／partner', () => {
    const ev = clone(raw.events);
    const { o } = firstDice(ev);
    o.requires = { luck: true, assets: -1 };
    const msg = validate(ev).errors.join('\n');
    expect(msg).toMatch(/unknown requires "luck"/);
    expect(msg).toMatch(/requires\.assets must be a number/);
  });
});

/** 一個錢用完的人站在這張卡前面：存款是卡片條件要求的最少金額（沒要求就是 0），家庭照條件。 */
function brokeStateFor(card) {
  const c = card.conditions || {};
  const inputs = { ...DEFAULT_INPUTS, assets: 0, annualSpend: 48, partner: c.partner ?? true, kids: c.kids ?? true };
  if (c.partnerAlive === false) inputs.partner = false;
  const s = E.createGame({ inputs, seed: 7, library: ctx.library, market: ctx.market }).getState();
  s.assets = (c.min && c.min.assets) || 0;
  return s;
}

describe('路線 A：付不起就鎖住，每張卡都留一個出口', () => {
  it('每張卡（救命索以外）對錢用完的人都至少有一個能選的選項，而且不用靠「全部付不起時留一個」', () => {
    const stuck = [];
    for (const card of ctx.library.events) {
      if (card.tags.includes('lifeline')) continue;
      const s = brokeStateFor(card);
      const rows = E.walletCheck(s, card.options, card);
      if (rows.some((r) => r.fallback) || rows.every((r) => r.disabled)) stuck.push(card.id);
    }
    expect(stuck).toEqual([]);
  });

  it('鎖住的選項都有一句吐槽：自己寫的優先，沒有就用投資、借出、花錢三種模板', () => {
    expect(E.LOCK_TEXT).toEqual({ invest: '餘額不足，連韭菜都沒資格當。', lend: '戶頭比你的體脂肪還低，愛莫能助。', spend: '錢包已投降，請右轉免費／健保選項。' });
    let locked = 0;
    for (const card of ctx.library.events) {
      if (card.tags.includes('lifeline')) continue;
      const rows = E.walletCheck(brokeStateFor(card), card.options, card);
      for (const r of rows) {
        if (!r.disabled) continue;
        locked++;
        expect(r.lockText, `${card.id}.${r.o.id}`).toBe(r.o.lockText || E.LOCK_TEXT[E.lockKind(r.o, card)]);
      }
    }
    expect(locked).toBeGreaterThan(20);
    const kids = ctx.library.byId.kids_loan;
    expect(E.lockKind(kids.options.find((o) => o.id === 'lend'), kids)).toBe('lend');
    const ahming = ctx.library.byId.ahming_pitch_capable;
    expect(E.lockKind(ahming.options.find((o) => o.id === 'invest'), ahming)).toBe('invest');
  });

  it('花費在 1 萬以內的選項永遠能選，存款不夠的部分記進明年的缺口', () => {
    const card = ctx.library.byId.appliances_break;
    const s = brokeStateFor(card);
    const repair = E.walletCheck(s, card.options, card).find((r) => r.o.id === 'repair');
    expect(repair.need).toBeLessThanOrEqual(E.V.broke.freeExit);
    expect(repair.disabled).toBe(false);
  });

  it('requires：沒有存款時 LINE 投資群組的「先投一點」鎖住，有存款才能選', () => {
    const card = ctx.library.byId.scam_line;
    const s = brokeStateFor(card);
    const at = (assets) => E.walletCheck({ ...s, assets }, card.options, card).find((r) => r.o.id === 'invest');
    expect(at(0).disabled).toBe(true);
    expect(at(0).lockText).toBe('帳戶已見底，這回連詐騙集團都嫌你難賺。');
    expect(at(50).disabled).toBe(false);
  });

  it('付不起的選項畫面上灰著、留在原位，不會被拿掉或改成跟孩子借', () => {
    let seen = 0;
    for (let seed = 1; seed <= 80 && seen < 5; seed++) {
      const g = E.createGame({ inputs: { ...DEFAULT_INPUTS, assets: 30, annualSpend: 60 }, seed, library: ctx.library, market: ctx.market });
      let s = g.getState();
      for (let k = 0; k < 400 && s.phase !== 'over'; k++) {
        if (s.phase !== 'decision') { s = g.nextYear(); continue; }
        const card = ctx.library.byId[s.pending.eventId];
        expect(s.pending.options.map((o) => o.id)).toEqual(card.options.map((o) => o.id));
        for (const o of s.pending.options) if (o.disabled && !o.locked) { seen++; expect(o.lockText).toMatch(/\S/); expect(o.label).not.toMatch(/錢不夠，跟.+借/); }
        s = g.choose(s.pending.options.find((o) => !o.disabled).id);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
