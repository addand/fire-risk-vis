// @vitest-environment happy-dom
/**
 * 結局頁的過世原因（Alex 2026-12-30：黑色幽默，例如「可惜 71 歲開車經過藍色的海，與人擦撞落海」）。
 * 每個結局剛好一句、條件有照、同一個種子結果一樣、能從這一生的經歷挑的就挑。
 */
import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';
import { createApp } from '../../game/src/ui/app/app.js';

const ctx = await getCtx();
const E = ctx.engine;
const LIB = ctx.library;
const POOL = ctx.raw.story.deathLines;
const byId = Object.fromEntries(POOL.map((l) => [l.id, l]));
const play = (seed, bot) => E.runToEnd(E.createGame({ inputs: E.randomInputs(seed, 2026), seed, library: LIB, market: ctx.market }), bot);

const games = [];
for (let seed = 1; seed <= 600; seed++) games.push(play(seed, ['random', 'enjoy', 'frugal'][seed % 3]));

describe('過世原因：句子庫', () => {
  it('大約 30 句以上，每句都有 {age}，健康歸零的六種死因各有一句，破產結局有孩子在和不在兩種', () => {
    expect(POOL.length).toBeGreaterThanOrEqual(30);
    for (const l of POOL) expect(l.text).toContain('{age}');
    for (const d of E.DISEASES) expect(POOL.some((l) => l.when.cause === 'health' && l.when.disease === d.id), d.id).toBe(true);
    for (const kids of [true, false]) expect(POOL.some((l) => l.when.cause === 'bankrupt' && l.when.kids === kids)).toBe(true);
  });

  it('沒有自殺、自傷、傷害別人，也不拿病痛開玩笑', () => {
    for (const l of POOL) expect(l.text, l.id).not.toMatch(/自殺|輕生|跳樓|割腕|上吊|殺人|謀殺|撞死人|打死|痛苦|哀嚎|插管|折磨/);
  });
});

describe('過世原因：每一局', () => {
  it('每個結局剛好一句，寫在結局頁上，年紀和結局卡一樣', () => {
    for (const s of games) {
      const line = s.ending.deathLine;
      expect(line, `seed ${s.seed}`).toBeTruthy();
      const age = s.ending.deathCause === 'bankrupt' ? s.ending.tableDeathAge : s.ending.deathAge;
      expect(line.text, `seed ${s.seed}`).toContain(`${age} 歲`);
      expect(line.text).not.toMatch(/\{\w+\}/);
    }
    // 畫面：自動玩到結局，結局卡上剛好一句，和引擎一樣
    document.body.innerHTML = '<main id="app"></main>';
    const app = createApp({ root: document.getElementById('app'), engine: E, library: LIB, market: ctx.market, raw: ctx.raw, params: { seed: 42, seedGiven: true, entry: 'random', entryExplicit: false, speed: 'max', autoplay: 'neutral', test: true }, currentYear: 2026, assumptions: E.ASSUMPTIONS, baseUrl: '/' });
    app.boot();
    expect(document.body.dataset.phase).toBe('ending');
    const s = app.api.getState();
    const els = document.querySelectorAll('[data-testid="ending-death"]');
    expect(els.length).toBe(1);
    expect(els[0].textContent).toBe(s.ending.deathLine.text);
  });

  it('條件有照：死因、旗標、選過的選項、家人、年紀、錢', () => {
    for (const s of games) {
      const l = byId[s.ending.deathLine.id];
      const w = l.when;
      const tag = `seed ${s.seed} ${l.id}`;
      expect(w.cause || 'table', tag).toBe(s.ending.deathCause);
      expect(E.deathLineMatches(l, s), tag).toBe(true);
      if (w.disease) expect(s.fate.diseaseId, tag).toBe(w.disease);
      for (const f of w.flags || []) expect(s.flags[f], tag).toBeTruthy();
      if (w.chose) expect(s.decisions.some((d) => w.chose.includes(`${d.eventId}.${d.optionId}`)), tag).toBe(true);
      if (w.kids !== undefined) expect(!!s.family.kids, tag).toBe(w.kids);
      if (w.partner !== undefined) expect(!!(s.family.partner && s.family.partnerAlive !== false), tag).toBe(w.partner);
      const age = s.ending.deathCause === 'bankrupt' ? s.ending.tableDeathAge : s.ending.deathAge;
      if (w.minAge !== undefined) expect(age, tag).toBeGreaterThanOrEqual(w.minAge);
      if (w.maxAge !== undefined) expect(age, tag).toBeLessThanOrEqual(w.maxAge);
      if (w.moneyOut !== undefined) expect(s.moneyOutAge !== null, tag).toBe(w.moneyOut);
      if (w.minAssets !== undefined) expect(s.assets, tag).toBeGreaterThanOrEqual(w.minAssets);
      // 沒有另一半、沒有兒女的人，句子裡不會出現他們
      if (!(s.family.partner && s.family.partnerAlive !== false)) expect(s.ending.deathLine.text, tag).not.toMatch(/另一半|伴侶|老伴/);
      if (!s.family.kids) expect(s.ending.deathLine.text, tag).not.toMatch(/孩子|兒女|孫/);
    }
  });

  it('同一個種子、同樣的選擇，結果一樣；重播也一樣', () => {
    for (const s of games.slice(0, 60)) {
      const again = play(s.seed, ['random', 'enjoy', 'frugal'][s.seed % 3]);
      expect(again.ending.deathLine).toEqual(s.ending.deathLine);
    }
  });

  it('能從這一生挑的就挑：大多數的局用的是跟經歷、家人、年紀或錢有關的句子', () => {
    const personal = games.filter((s) => {
      const w = byId[s.ending.deathLine.id].when;
      return Object.keys(w).some((k) => k !== 'cause');
    }).length;
    expect(personal / games.length).toBeGreaterThan(0.6);
    // 用到的句子夠多樣
    expect(new Set(games.map((s) => s.ending.deathLine.id)).size).toBeGreaterThan(20);
  });

  it('學了烏克麗麗、選了自費水晶體的人，有機會抽到跟它有關的那一句', () => {
    const uk = byId.ukulele;
    const s = games.find((g) => g.flags.learned_ukulele && (g.fate.cause || 'table') === 'table');
    expect(s).toBeTruthy();
    expect(E.deathLineMatches(uk, s)).toBe(true);
    const noUk = games.find((g) => !g.flags.learned_ukulele && (g.fate.cause || 'table') === 'table');
    expect(E.deathLineMatches(uk, noUk)).toBe(false);
  });
});
