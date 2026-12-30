/**
 * 不變量檢查（設計文件第 13 節第 2 層、事件庫分頁「必過檢查」）。
 * 逐步的檢查（指標範圍、資產會計、兒女／金婚／配角／傳說）寫在 game/tools/simulation.js 的 playGame，
 * CLI 和這裡共用；這個檔再加上決定論、重播、快轉、世界不變等跨局檢查。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCtx, playGame, stepwise, repro, DEFAULT_INPUTS, seedFor, ALL_FAMILIES } from './_ctx.js';

let ctx;
beforeAll(async () => { ctx = await getCtx(); });

const newGame = (seed, inputs = DEFAULT_INPUTS) =>
  ctx.engine.createGame({ inputs: structuredClone(inputs), seed, library: ctx.library, market: ctx.market });

describe('逐步不變量（playGame：指標 0–100、資產會計、條件、配角、傳說）', () => {
  it('120 局 × 4 種家庭 × 3 個 bot 全部沒有違規', () => {
    const failures = [];
    let i = 0;
    for (const family of ALL_FAMILIES) {
      for (const bot of ['random', 'frugal', 'enjoy']) {
        for (let k = 0; k < 10; k++) {
          const seed = seedFor(1000 + i++, k);
          const inputs = { ...ctx.engine.randomInputs(seed, 2026), family };
          const res = playGame({ ...ctx, seed, inputs, bot });
          if (res.errors.length) failures.push({ seed, bot, inputs, errors: res.errors.slice(0, 3), record: res.record });
        }
      }
    }
    expect(failures.length, JSON.stringify(failures.slice(0, 3), null, 1)).toBe(0);
  });

  it('getState() 回傳深拷貝且可 JSON 序列化', () => {
    const g = newGame(42);
    const s = g.getState();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    s.indices.wealth = -999;
    s.history.push({ fake: true });
    expect(g.getState().indices.wealth).not.toBe(-999);
    expect(g.getState().history.some((h) => h.fake)).toBe(false);
  });

  it('pending 時 nextYear 丟 Error；over 時 nextYear 不動', () => {
    const g = newGame(42);
    let s = g.getState();
    let guard = 0;
    while (s.phase !== 'decision' && !g.isOver() && guard++ < 200) s = g.nextYear();
    expect(s.phase).toBe('decision');
    expect(() => g.nextYear()).toThrow(/pending decision/);
    ctx.engine.runToEnd(g, ctx.engine.BOTS.neutral);
    const end = g.getState();
    expect(g.isOver()).toBe(true);
    expect(g.nextYear()).toEqual(end);
  });
});

describe('決定論', () => {
  it('同種子 + 同選擇 ⇒ 狀態深相等', () => {
    for (let k = 0; k < 10; k++) {
      const seed = seedFor(2000, k);
      const inputs = ctx.engine.randomInputs(seed, 2026);
      const a = ctx.engine.runToEnd(newGame(seed, inputs), ctx.engine.BOTS.random);
      const b = ctx.engine.runToEnd(newGame(seed, inputs), ctx.engine.BOTS.random);
      expect(b).toEqual(a);
    }
  });

  it('replay(getRecord()) 重現同一個狀態', () => {
    for (let k = 0; k < 10; k++) {
      const seed = seedFor(2100, k);
      const g = newGame(seed, ctx.engine.randomInputs(seed, 2026));
      const end = ctx.engine.runToEnd(g, ctx.engine.BOTS.random);
      const record = g.getRecord();
      expect(record.seed).toBe(seed);
      expect(record.choices.length).toBe(end.decisions.length);
      const r = ctx.engine.replay(JSON.parse(JSON.stringify(record)), { library: ctx.library, market: ctx.market });
      expect(r.getState(), repro(g)).toEqual(end);
    }
  });

  it('replay 遇到不合的紀錄丟 Error', () => {
    const seed = 2201;
    const g = newGame(seed);
    ctx.engine.runToEnd(g, ctx.engine.BOTS.random);
    const record = g.getRecord();
    if (!record.choices.length) return;
    const bad = structuredClone(record);
    bad.choices[0].eventId = '__no_such_event__';
    expect(() => ctx.engine.replay(bad, { library: ctx.library, market: ctx.market })).toThrow();
  });

  it('快轉不改結果：逐年 nextYear/choose 和 runToEnd 一樣', () => {
    for (let k = 0; k < 10; k++) {
      const seed = seedFor(2300, k);
      const inputs = ctx.engine.randomInputs(seed, 2026);
      const bot = ctx.engine.BOTS.frugal;
      const fast = ctx.engine.runToEnd(newGame(seed, inputs), bot);
      const slowGame = newGame(seed, inputs);
      const { state: slow } = stepwise(slowGame, bot);
      // 中途多讀幾次 getState 也不能改變結果
      expect(slow).toEqual(fast);
    }
  });

  it('getState() 不消耗亂數（讀狀態不影響之後的結果）', () => {
    const seed = 2401;
    const a = newGame(seed), b = newGame(seed);
    const bot = ctx.engine.BOTS.random;
    let guard = 0;
    while (!b.isOver() && guard++ < 600) {
      for (let i = 0; i < 3; i++) b.getState();
      const s = b.getState();
      if (s.phase === 'decision') b.choose(bot(s, s.pending)); else b.nextYear();
    }
    expect(b.getState()).toEqual(ctx.engine.runToEnd(a, bot));
  });
});

describe('世界不變：改選擇只透過狀態影響之後', () => {
  it('不同 bot 同種子：死亡年齡、配角、代號、路徑編號、市場序列都一樣', () => {
    for (let k = 0; k < 15; k++) {
      const seed = seedFor(2500, k);
      const inputs = ctx.engine.randomInputs(seed, 2026);
      const ends = ['random', 'frugal', 'enjoy'].map((b) => ctx.engine.runToEnd(newGame(seed, inputs), ctx.engine.BOTS[b]));
      const [a, ...rest] = ends;
      for (const b of rest) {
        const table = (x) => x.fate.tableDeathAge ?? x.fate.deathAge;
        expect(table(b)).toBe(table(a));
        expect(b.codename).toBe(a.codename);
        expect(b.pathNo).toBe(a.pathNo);
        expect(b.npcs.map((n) => [n.id, n.background ?? null])).toEqual(a.npcs.map((n) => [n.id, n.background ?? null]));
        const len = Math.min(a.history.length, b.history.length);
        expect(b.history.slice(0, len).map((h) => [h.stockReturn, h.inflation])).toEqual(a.history.slice(0, len).map((h) => [h.stockReturn, h.inflation]));
      }
    }
  });

  it('relive(game)：同種子、同 inputs、同世界的新局', () => {
    const seed = 2601;
    const g = newGame(seed, ctx.engine.randomInputs(seed, 2026));
    const end = ctx.engine.runToEnd(g, ctx.engine.BOTS.enjoy);
    const r = ctx.engine.relive(g);
    const s = r.getState();
    expect(s.seed).toBe(seed);
    expect(s.inputs).toEqual(end.inputs);
    expect(s.yearIndex).toBe(0);
    expect(s.phase).not.toBe('over');
    expect(s.fate.deathAge).toBe(end.fate.tableDeathAge ?? end.fate.deathAge);
    expect(s.codename).toBe(end.codename);
    expect(s.pathNo).toBe(end.pathNo);
    const end2 = ctx.engine.runToEnd(r, ctx.engine.BOTS.frugal);
    expect(end2.fate.tableDeathAge ?? end2.fate.deathAge).toBe(end.fate.tableDeathAge ?? end.fate.deathAge);
  });

  it('pathNo 在 1–100，通知單編號格式 TW-年份-0000', () => {
    for (let k = 0; k < 50; k++) {
      const s = newGame(seedFor(2700, k)).getState();
      expect(s.pathNo).toBeGreaterThanOrEqual(1);
      expect(s.pathNo).toBeLessThanOrEqual(100);
      expect(s.noticeNo).toBe(`TW-${s.retireYear}-${String(s.pathNo).padStart(4, '0')}`);
      expect(typeof s.codename).toBe('string');
      expect(s.codename.length).toBeGreaterThan(1);
      expect(s.npcs.length).toBeGreaterThanOrEqual(3);
      expect(s.npcs.length).toBeLessThanOrEqual(4);
    }
  });
});

describe('條件類不變量（大量種子）', () => {
  /** 跑 n 局，回傳所有出現過的 pending（含家庭型態）。 */
  function collect(n, family, base) {
    const out = [];
    for (let k = 0; k < n; k++) {
      const seed = seedFor(base, k);
      const inputs = { ...ctx.engine.randomInputs(seed, 2026), family };
      const res = playGame({ ...ctx, seed, inputs, bot: 'random' });
      for (const p of res.pendings) out.push({ ...p, seed, card: ctx.cards.get(p.eventId) });
    }
    return out;
  }

  it('沒有兒女不出現自己兒女的事件', () => {
    for (const family of ['single', 'partner']) {
      const bad = collect(60, family, 3000).filter((p) => p.card && (p.card.conditions?.kids === true || (p.card.tags || []).includes('kids')));
      expect(bad.map((p) => `${p.eventId}@seed${p.seed}`)).toEqual([]);
    }
  });

  it('沒有伴侶不出現金婚（和其他需要伴侶的事件）', () => {
    for (const family of ['single', 'single_kids']) {
      const bad = collect(60, family, 3100).filter((p) => p.card && (p.card.conditions?.partner === true || p.card.conditions?.partnerAlive === true || /golden/i.test(p.card.id) || /金婚/.test(p.card.title || '')));
      expect(bad.map((p) => `${p.eventId}@seed${p.seed}`)).toEqual([]);
    }
  });

  it('配角離開後不再出現；傳說每局最多一次', () => {
    let sawLeave = 0;
    for (let k = 0; k < 150; k++) {
      const seed = seedFor(3200, k);
      const res = playGame({ ...ctx, seed, inputs: ctx.engine.randomInputs(seed, 2026), bot: k % 2 ? 'frugal' : 'random' });
      const npcErr = res.errors.filter((e) => /NPC|legend/.test(e));
      expect(npcErr, `seed ${seed}: ${JSON.stringify(res.record)}`).toEqual([]);
      if (res.state.npcs.some((n) => n.left)) sawLeave++;
      expect(res.pendings.filter((p) => p.rarity === 'legend').length).toBeLessThanOrEqual(1);
    }
    // 至少有一些局真的有人離開，否則上面那條檢查沒有意義
    expect(sawLeave).toBeGreaterThan(0);
  });

  it('約 30 年的退休有 15–20 次決定（多種子平均，容許誤差）', () => {
    const per30 = [];
    for (let k = 0; k < 150; k++) {
      const seed = seedFor(3300, k);
      const res = playGame({ ...ctx, seed, inputs: { ...DEFAULT_INPUTS, age: 60, retireAge: 60 }, bot: 'random' });
      const years = res.state.history.length;
      if (years >= 25 && years <= 35) per30.push((res.state.decisions.length / years) * 30);
    }
    expect(per30.length).toBeGreaterThan(20);
    const m = per30.reduce((a, b) => a + b, 0) / per30.length;
    expect(m, `mean decisions per 30 years = ${m.toFixed(2)}`).toBeGreaterThanOrEqual(14);
    expect(m, `mean decisions per 30 years = ${m.toFixed(2)}`).toBeLessThanOrEqual(21);
  });

  it('保底：不會連續 3 年以上沒有任何決定', () => {
    for (let k = 0; k < 60; k++) {
      const seed = seedFor(3400, k);
      const res = playGame({ ...ctx, seed, inputs: { ...DEFAULT_INPUTS }, bot: 'random' });
      const years = new Set(res.state.decisions.map((d) => d.yearIndex));
      const last = res.state.history.length - 1;
      let gap = 0;
      for (let y = 0; y <= last; y++) {
        gap = years.has(y) ? 0 : gap + 1;
        expect(gap, `seed ${seed} yearIndex ${y}: ${JSON.stringify(res.record)}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('大事件之間至少隔 3 年（mandatory／threshold／world 除外）', () => {
    for (let k = 0; k < 80; k++) {
      const seed = seedFor(3500, k);
      const res = playGame({ ...ctx, seed, inputs: ctx.engine.randomInputs(seed, 2026), bot: 'enjoy' });
      const bigs = res.pendings.filter((p) => p.severity === 'big' && ['random', 'chain'].includes(ctx.cards.get(p.eventId)?.trigger));
      const allBig = res.pendings.filter((p) => p.severity === 'big');
      for (const b of bigs) {
        const prev = allBig.filter((p) => p.yearIndex < b.yearIndex).at(-1);
        if (prev) expect(b.yearIndex - prev.yearIndex, `seed ${seed} ${prev.eventId}→${b.eventId}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('每年最多一個主要決定', () => {
    for (let k = 0; k < 40; k++) {
      const seed = seedFor(3600, k);
      const res = playGame({ ...ctx, seed, inputs: ctx.engine.randomInputs(seed, 2026), bot: 'random' });
      const counts = {};
      for (const d of res.state.decisions) counts[d.yearIndex] = (counts[d.yearIndex] || 0) + 1;
      expect(Math.max(0, ...Object.values(counts)), `seed ${seed}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('結局頁用的分析函式', () => {
  it('parallelLives：100 條、玩家那條用自己的種子、1 秒內（CI 放寬到 3 秒）', () => {
    const seed = 42;
    const inputs = { ...DEFAULT_INPUTS };
    const t0 = performance.now();
    const lives = ctx.engine.parallelLives({ inputs, seed, library: ctx.library, market: ctx.market, n: 100 });
    const ms = performance.now() - t0;
    expect(lives.length).toBe(100);
    expect(ms).toBeLessThan(3000);
    const mine = newGame(seed, inputs).getState();
    const own = lives.find((l) => l.pathNo === mine.pathNo);
    expect(own).toBeTruthy();
    const neutralEnd = ctx.engine.runToEnd(newGame(seed, inputs), ctx.engine.BOTS.neutral);
    expect(own.ending.type).toBe(neutralEnd.ending.type);
    expect(own.ending.deathAge).toBe(neutralEnd.fate.deathAge);
    expect(new Set(lives.map((l) => l.pathNo)).size).toBe(100);
    for (const l of lives) {
      expect(l.assetsByAge.length).toBeGreaterThan(0);
      // 資產線從退休那年年初開始（點數 = 年數 + 1）；欠款時淨資產可以低於 0
      expect(l.assetsByAge.every((p) => Number.isFinite(p.assets))).toBe(true);
    }
    // 同樣輸入，結果相同
    expect(ctx.engine.parallelLives({ inputs, seed, library: ctx.library, market: ctx.market, n: 100 })).toEqual(lives);
  });

  it('fanBand：百分位由小到大', () => {
    const lives = ctx.engine.parallelLives({ inputs: { ...DEFAULT_INPUTS }, seed: 7, library: ctx.library, market: ctx.market, n: 100 });
    const band = ctx.engine.fanBand(lives);
    expect(band.length).toBeGreaterThan(5);
    for (const b of band) {
      expect(b.p10).toBeLessThanOrEqual(b.p25);
      expect(b.p25).toBeLessThanOrEqual(b.p50);
      expect(b.p50).toBeLessThanOrEqual(b.p75);
      expect(b.p75).toBeLessThanOrEqual(b.p90);
    }
  });

  it('whatIf：換掉的只有一個中大型決定，世界（死亡年齡）不變', () => {
    for (let k = 0; k < 5; k++) {
      const seed = seedFor(3700, k);
      const g = newGame(seed, ctx.engine.randomInputs(seed, 2026));
      const end = ctx.engine.runToEnd(g, ctx.engine.BOTS.random);
      const hasMediumBig = end.decisions.some((d) => d.severity !== 'small');
      const w = ctx.engine.whatIf(g.getRecord(), { library: ctx.library, market: ctx.market });
      if (!hasMediumBig) continue;
      expect(w.decision).toBeTruthy();
      expect(['medium', 'big']).toContain(w.decision.severity ?? ctx.cards.get(w.decision.eventId)?.severity);
      expect(w.alternatives.length).toBeGreaterThanOrEqual(1);
      for (const a of w.alternatives) {
        // 生命表的年齡不變；換個選擇可能讓健康提早耗盡
        expect(a.deathAge).toBeLessThanOrEqual(end.fate.tableDeathAge ?? end.fate.deathAge);
        if (w.decision.optionId) expect(a.optionId).not.toBe(w.decision.optionId);
      }
      expect(Number.isFinite(w.swing)).toBe(true);
    }
  });
});
