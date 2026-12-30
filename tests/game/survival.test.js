import { describe, it, expect } from 'vitest';
import { getCtx, playGame, flatMarket, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：錢不夠時不要直接結束，進入求生模式；救命索有次數，用完又欠太多才「靠別人過完下半生」。
const ctx = await getCtx();
const E = ctx.engine;
const S = E.V.survival;
const lib = ctx.library;
const card = lib.byId.lifeline;
const flat = flatMarket(80, { stock: 0.02, bond: 0.01, cash: 0, inflation: 0 });

/** 一個錢會用完的人：存款少、開銷大。 */
const broke = (extra = {}) => ({ ...DEFAULT_INPUTS, assets: 120, annualSpend: 60, ...extra });

/** 照 bot 跑，回傳最後狀態和每次救命索的 pending。 */
function play(inputs, seed, bot = 'random', market = ctx.market) {
  const g = E.createGame({ inputs, seed, library: lib, market });
  const pendings = [];
  let s = g.getState();
  for (let k = 0; k < 800 && s.phase !== 'over'; k++) {
    if (s.phase === 'decision') {
      if (s.pending.eventId === 'lifeline') pendings.push({ pending: structuredClone(s.pending), state: s });
      s = g.choose(E.BOTS[bot](s, s.pending));
    } else s = g.nextYear();
  }
  return { s, pendings };
}

describe('求生模式：救命索', () => {
  it('錢用完、收入付不起開銷那年一定跳出救命索；四條路各有前提', () => {
    let fired = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { pendings } = play(broke({ partner: false, kids: false, home: 'rent' }), seed);
      for (const { pending } of pendings) {
        fired++;
        expect(pending.options.map((o) => o.path)).toEqual(['work', 'family', 'aid', 'home']);
        const by = Object.fromEntries(pending.options.map((o) => [o.path, o]));
        // 沒有兒女：不能跟孩子借；租房：不能以房養老
        expect(by.family.locked).toBe('沒有兒女可以開口');
        expect(by.home.locked).toBe('房子不是你的，不能以房養老');
        expect(by.family.disabled && by.home.disabled).toBe(true);
        if (pending.age < S.aidMinAge) expect(by.aid.locked).toMatch(/65 歲/);
        expect(pending.options.some((o) => !o.disabled)).toBe(true);
      }
    }
    expect(fired).toBeGreaterThan(20);
  });

  it('打工越做越難：收入每次少 30%、沒受傷的機率少 15 個百分點，做滿 3 次就鎖', () => {
    const state = { survival: { work: 0, family: 0, aid: 0, home: 0 }, indices: { health: 80 }, family: { kids: true, partner: false }, inputs: { home: 'own' }, flags: {}, age: 70, yearGap: 5, yearBorrowed: 5 };
    const work = (u) => E.materialize(card, { ...state, survival: { ...state.survival, work: u } }).options.find((o) => o.path === 'work');
    const income = (o) => o.effects.find((e) => e.target === 'extraIncome').amount;
    expect(income(work(0))).toBeCloseTo(S.workIncome, 5);
    expect(income(work(1))).toBeCloseTo(S.workIncome * 0.7, 1);
    expect(work(1).dice.p).toBeCloseTo(work(0).dice.p - 0.15, 5);
    expect(work(0).lockReason).toBeNull();
    expect(work(3).lockReason).toBe('已經沒有地方願意請你了');
    expect(E.pathLock({ ...state, indices: { health: 49 } }, 'work')).toMatch(/健康要 50/);
    // 跟孩子借：借兩次就沒了；關係好借到的機率高
    const fam = (u, bond = 0) => E.materialize(card, { ...state, kidsBond: bond, survival: { ...state.survival, family: u } }).options.find((o) => o.path === 'family');
    expect(fam(1).dice.p).toBeLessThan(fam(0).dice.p);
    expect(fam(0, 2).dice.p).toBeGreaterThan(fam(0, -2).dice.p);
    expect(fam(2).lockReason).toMatch(/借過兩次/);
    // 借到的錢至少 10 萬，大約一年的缺口
    expect(fam(0).dice.success.effects.find((e) => e.type === 'loan').amount).toBe(S.minLoan);
    expect(E.materialize(card, { ...state, yearGap: 20, yearBorrowed: 6 }).options.find((o) => o.path === 'family').dice.success.effects[0].amount).toBe(26);
    // 補助過了就鎖；以房養老只能一次
    expect(E.pathLock({ ...state, flags: { aid_granted: true } }, 'aid')).toBe('補助已經在領了');
    expect(E.pathLock({ ...state, survival: { ...state.survival, home: 1 } }, 'home')).toMatch(/辦過/);
  });

  it('救命索次數不超過上限；選了就記一次；借來的錢記成欠款，會計守恆', () => {
    let loans = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const inputs = broke({ partner: seed % 2 === 0, kids: seed % 3 !== 0, home: seed % 4 === 0 ? 'rent' : 'own' });
      const res = playGame({ ...ctx, seed, inputs, bot: ['random', 'enjoy', 'neutral'][seed % 3] });
      expect(res.errors, `seed ${seed}`).toEqual([]);
      const u = res.state.survival || {};
      expect(u.work || 0).toBeLessThanOrEqual(S.workMaxUses);
      expect(u.family || 0).toBeLessThanOrEqual(S.familyMaxUses);
      expect(u.aid || 0).toBeLessThanOrEqual(S.aidMaxUses);
      expect(u.home || 0).toBeLessThanOrEqual(S.homeMaxUses);
      if ((u.family || 0) > 0) loans++;
    }
    expect(loans).toBeGreaterThan(5);
  });
});

describe('靠別人過完下半生（破產結局）', () => {
  it('只有欠款超過上限、救命索都用完才會發生；提早結算，不是死亡', () => {
    let n = 0;
    for (let seed = 1; seed <= 400 && n < 15; seed++) {
      const { s } = play(broke({ assets: 60, annualSpend: 70, home: seed % 2 ? 'rent' : 'own', kids: seed % 3 === 0, partner: false }), seed, 'enjoy');
      if (s.fate.cause !== 'bankrupt') continue;
      n++;
      expect(s.ending.type).toBe('dependent');
      expect(s.ending.name).toBe('靠別人過完下半生');
      expect(s.familyDebt).toBeGreaterThan(E.debtCap(s));
      expect(E.anyLifelineOpen(s, lib)).toBe(false);
      expect(s.fate.deathAge).toBeLessThan(s.fate.tableDeathAge);
      expect(s.ending.tableDeathAge).toBe(s.fate.tableDeathAge);
      expect(s.log.some((e) => e.marker === 'bankrupt')).toBe(true);
      // 提早結算不是死亡：結局文字不說過世
      expect(s.ending.story.join('')).not.toMatch(/過世/);
      expect(s.ending.reflection).toMatch(/靠別人照顧|用完了/);
      expect(s.history.at(-1).age).toBe(s.fate.deathAge);
    }
    expect(n).toBeGreaterThan(3);
  });
});

describe('錢用完之後的日子（結局頁）', () => {
  it('錢用完的局寫出幾歲用完、之後幾年、每月能花多少；三種重跑都決定性', () => {
    let seen = 0;
    let lastLonger = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = E.createGame({ inputs: broke({ partner: true, kids: true }), seed, library: lib, market: flat });
      const s = E.runToEnd(g, 'neutral');
      const a = s.ending.afterMoneyOut;
      if (s.moneyOutAge === null) {
        expect(a).toBeNull();
        continue;
      }
      seen++;
      expect(a.age).toBe(s.moneyOutAge);
      expect(a.years).toBe(s.history.filter((h) => h.age >= s.moneyOutAge).length);
      expect(a.monthly).toBeGreaterThan(0);
      expect(a.monthly).toBeLessThanOrEqual(a.neededMonthly + 1e-9);
      const lasts = E.moneyLasts(g.getRecord(), { library: lib, market: flat });
      expect(lasts.mine.moneyOutAge).toBe(s.moneyOutAge);
      expect(E.moneyLasts(g.getRecord(), { library: lib, market: flat })).toEqual(lasts);
      expect(lasts.retireLater.years).toBe(2);
      const later = (r) => (r.moneyOutAge === null ? Infinity : r.moneyOutAge);
      if (later(lasts.spendLess) >= later(lasts.mine)) lastLonger++;
    }
    expect(seen).toBeGreaterThan(20);
    // 少花 10%：錢撐得一樣久或更久（事件會跟著變，所以看大多數）
    expect(lastLonger / seen).toBeGreaterThan(0.8);
  });
});

describe('健康歸零：直白寫過世，配一個常見死因', () => {
  it('死因只看種子；文字寫過世、不隱晦', () => {
    const ids = new Set(E.DISEASES.map((d) => d.name));
    let n = 0;
    for (let seed = 1; seed <= 300 && n < 20; seed++) {
      const s = E.runToEnd(E.createGame({ inputs: { ...DEFAULT_INPUTS, retireAge: 65 }, seed, library: lib, market: ctx.market }), 'frugal');
      if (s.fate.cause !== 'health') continue;
      n++;
      expect(ids.has(s.fate.disease)).toBe(true);
      const again = E.runToEnd(E.createGame({ inputs: { ...DEFAULT_INPUTS, retireAge: 65 }, seed, library: lib, market: ctx.market }), 'frugal');
      expect(again.fate.disease).toBe(s.fate.disease);
      const line = s.log.find((e) => e.marker === 'healthOut');
      expect(line.text).toMatch(/過世/);
      expect(line.text).not.toMatch(/撐不住|終點/);
    }
    expect(n).toBeGreaterThan(5);
    for (const d of E.DISEASES) expect(d.text(80)).toMatch(/80 歲.*過世/);
  });
});
