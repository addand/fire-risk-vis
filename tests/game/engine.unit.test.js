/**
 * 引擎單元測試（設計文件第 13 節第 1 層）：報酬公式、財富往前推算、生命表、幸福回歸、
 * 健康衰退、區塊拔靴。只用 SPEC §6 的公開 API，從 getState() 的 history／indices 驗證。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCtx, stepwise, flatMarket, repro, DEFAULT_INPUTS, seedFor } from './_ctx.js';
import { survival } from '../../src/domain/lifeTable.js';
import { laborInsuranceMonthly, laborInsuranceStatutoryAge, LI_MAX_SALARY } from '../../src/domain/taiwanBenefits.js';

let ctx;
beforeAll(async () => { ctx = await getCtx(); });

const play = (seed, inputs = DEFAULT_INPUTS, bot = 'neutral', market = ctx.market) => {
  const game = ctx.engine.createGame({ inputs: { ...inputs }, seed, library: ctx.library, market });
  const run = stepwise(game, ctx.engine.BOTS[bot]);
  return { game, ...run };
};

/** 這一步新增的紀錄裡，有沒有動到某個指標的 delta。 */
const stepTouched = (step, index) =>
  (step.after.log || []).slice((step.before.log || []).length).some((e) => e.deltas && Math.abs(e.deltas[index] || 0) > 1e-9);

/** 沒有限時效果、沒有到期延遲效果、沒有照顧安排、這年的紀錄沒動到該指標 ⇒ 乾淨年份。 */
const cleanYear = (step, index) =>
  step.kind === 'year' &&
  (step.before.timed || []).length === 0 &&
  !(step.before.delayed || []).some((d) => d.atYearIndex <= step.before.yearIndex) &&
  step.before.care == null && step.after.care == null &&
  !stepTouched(step, index) &&
  (step.after.history || []).length === (step.before.history || []).length + 1;

describe('ASSUMPTIONS 與起始狀態', () => {
  it('assumptions.js 匯出 ASSUMPTIONS 物件', async () => {
    const mod = await import('../../game/src/engine/config/assumptions.js');
    expect(mod.ASSUMPTIONS).toBeTypeOf('object');
    expect(Object.keys(mod.ASSUMPTIONS).length).toBeGreaterThan(3);
  });

  it('退休當年健康 80、幸福 70（設計文件第 2 節）', () => {
    const g = ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS }, seed: 1, library: ctx.library, market: ctx.market });
    const s = g.getState();
    expect(s.indices.health).toBe(80);
    expect(s.indices.happiness).toBe(70);
    expect(s.yearIndex).toBe(0);
    expect(s.phase).toBe('running');
    expect(s.age).toBe(DEFAULT_INPUTS.retireAge);
  });

  it('勞保：年資 = 退休年齡 − 22、投保薪資上限、請領年齡依出生年', () => {
    for (const [age, retireAge] of [[60, 60], [55, 58], [62, 65], [50, 55]]) {
      const inputs = { ...DEFAULT_INPUTS, age, retireAge };
      const s = ctx.engine.createGame({ inputs, seed: 3, library: ctx.library, market: ctx.market }).getState();
      const statutory = laborInsuranceStatutoryAge(inputs.currentYear - age);
      expect(s.laborInsurance.startAge).toBe(Math.max(retireAge, statutory));
      const annual = (laborInsuranceMonthly({ salary: LI_MAX_SALARY, years: retireAge - 22 }) * 12) / 10000;
      expect(s.laborInsurance.annual).toBeCloseTo(annual, 4);
    }
  });

  it('randomInputs：合法範圍、同種子相同', () => {
    for (let i = 0; i < 200; i++) {
      const a = ctx.engine.randomInputs(seedFor(9, i), 2026);
      expect(a).toEqual(ctx.engine.randomInputs(seedFor(9, i), 2026));
      expect(a.retireAge).toBeGreaterThanOrEqual(40);
      expect(a.retireAge).toBeLessThanOrEqual(80);
      expect(a.assets).toBeGreaterThanOrEqual(0);
      expect(['own', 'rent', 'family']).toContain(a.home);
      expect(typeof a.partner).toBe('boolean');
      expect(typeof a.kids).toBe('boolean');
      expect(['conservative', 'balanced', 'aggressive']).toContain(a.portfolio);
      expect(a.insurancePremium).toBeGreaterThanOrEqual(0);
      if (a.home !== 'own') expect(a.mortgageMonthly).toBe(0);
      if (a.home === 'rent') expect(a.rentMonthly).toBeGreaterThan(0);
      expect(ctx.engine.ARCHETYPES.map((x) => x.id)).toContain(a.archetype);
      // 合法：引擎接得下
      expect(() => ctx.engine.normalizeInputs(a)).not.toThrow();
      expect(a.currentYear).toBe(2026);
    }
  });
});

describe('實質報酬公式', () => {
  it('history.realReturn = (1 + 股×(美股+台股)/2 + 債×美債 + 定存×cash − 費用) ÷ (1+通膨) − 1，三者同一年份', () => {
    const years = ctx.market;
    let checked = 0;
    for (let k = 0; k < 15; k++) {
      const { steps, game } = play(seedFor(100, k), { ...DEFAULT_INPUTS, portfolio: ['conservative', 'balanced', 'aggressive'][k % 3] }, 'random');
      for (const st of steps) {
        if (st.kind !== 'year' || st.after.history.length !== st.before.history.length + 1) continue;
        const h = st.after.history.at(-1);
        const my = years.find((y) => Math.abs(y.inflation - h.inflation) < 1e-12 && Math.abs((y.usStock + y.twStock) / 2 - h.stockReturn) < 1e-9);
        expect(my, `history row ${JSON.stringify(h)} matches no market year (stockReturn should be (usStock+twStock)/2) — ${repro(game)}`).toBeTruthy();
        const { stockShare: s, bondShare: b, cashShare: c } = st.before;
        expect(s + b + c).toBeCloseTo(1, 9);
        const fee = ctx.engine.ASSUMPTIONS.market.feePct.value / 100;
        const expected = (1 + s * (my.usStock + my.twStock) / 2 + b * my.usBond + c * my.cash - fee) / (1 + my.inflation) - 1;
        expect(h.realReturn).toBeCloseTo(expected, 9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('投資組合比例：保守 30/70、平衡 60/40、積極 90/10', () => {
    for (const [p, s, b] of [['conservative', 0.3, 0.7], ['balanced', 0.6, 0.4], ['aggressive', 0.9, 0.1]]) {
      const st = ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS, portfolio: p }, seed: 5, library: ctx.library, market: ctx.market }).getState();
      expect(st.stockShare).toBeCloseTo(s, 9);
      expect(st.bondShare).toBeCloseTo(b, 9);
      expect(st.cashShare).toBeCloseTo(0, 9);
    }
  });
});

describe('區塊拔靴（3–5 年一塊，循環取）', () => {
  it('連續年份的比例約 75%，中間的連續段都 ≥ 3 年', () => {
    const n = ctx.market.length;
    const idxOf = (h) => ctx.market.findIndex((y) => Math.abs(y.inflation - h.inflation) < 1e-12 && Math.abs((y.usStock + y.twStock) / 2 - h.stockReturn) < 1e-9);
    let transitions = 0, consecutive = 0;
    const shortInterior = [];
    for (let k = 0; k < 40; k++) {
      const seed = seedFor(200, k);
      const { state } = play(seed, { ...DEFAULT_INPUTS, retireAge: 55 }, 'neutral');
      const idx = state.history.map(idxOf);
      expect(idx.every((i) => i >= 0)).toBe(true);
      const runs = [];
      let len = 1;
      for (let t = 1; t < idx.length; t++) {
        transitions++;
        if (idx[t] === (idx[t - 1] + 1) % n) { consecutive++; len++; } else { runs.push(len); len = 1; }
      }
      runs.push(len);
      // 第一段可能被退休前年份切掉、最後一段可能被死亡切掉；中間段必須 ≥ 3
      runs.slice(1, -1).forEach((r) => { if (r < 3) shortInterior.push({ seed, r }); });
    }
    expect(shortInterior, JSON.stringify(shortInterior.slice(0, 5))).toEqual([]);
    const frac = consecutive / transitions;
    // 塊長 3–5 均勻 ⇒ 平均 4 ⇒ 約 3/4 的相鄰年份連續（再加上偶然接上的 1/51）
    expect(frac).toBeGreaterThan(0.65);
    expect(frac).toBeLessThan(0.86);
  });

  it('同種子市場序列相同，不同種子不同', () => {
    const a = play(7).state.history.map((h) => h.stockReturn);
    const b = play(7).state.history.map((h) => h.stockReturn);
    const c = play(8).state.history.map((h) => h.stockReturn);
    expect(a).toEqual(b);
    expect(a.slice(0, 10)).not.toEqual(c.slice(0, 10));
  });
});

describe('財富：往前推算淨現金流 × 4，上限 100', () => {
  const zero = flatMarket(70);

  /** 找出某個轉折年（勞保開始、貸款還完）前後兩年都是乾淨年份的變化量。 */
  function transitionDeltas(inputs, pickAge, seeds = 60) {
    const deltas = [];
    for (let k = 0; k < seeds; k++) {
      const { steps } = play(seedFor(300, k), inputs, 'neutral', zero);
      const years = steps.filter((s) => s.kind === 'year');
      for (let i = 0; i < years.length; i++) {
        const st = years[i];
        if (st.before.history.length === 0) continue;
        const prev = st.before.history.at(-1);
        const cur = st.after.history.at(-1);
        if (prev.age !== pickAge - 1 || cur.age !== pickAge) continue;
        // 前一年之後不能有選擇（選擇會直接改錢）
        const chose = (st.before.decisions || []).some((d) => d.yearIndex === prev.yearIndex);
        if (chose || !cleanYear(st, 'wealth') || cur.wealth >= 99.5 || prev.wealth >= 99.5) continue;
        deltas.push({ seed: seedFor(300, k), from: prev.wealth, to: cur.wealth, delta: cur.wealth - prev.wealth });
      }
    }
    return deltas;
  }

  it('勞保 65 歲開始領：64 → 65 歲財富不會往上跳', () => {
    const inputs = { ...DEFAULT_INPUTS, retireAge: 60, assets: 400, annualSpend: 48, loanBalance: 0 };
    const s0 = ctx.engine.createGame({ inputs, seed: 1, library: ctx.library, market: zero }).getState();
    expect(s0.laborInsurance.startAge).toBe(65);
    const d = transitionDeltas(inputs, 65);
    expect(d.length, 'no clean 64→65 transitions found').toBeGreaterThanOrEqual(3);
    for (const x of d) {
      expect(x.delta, JSON.stringify(x)).toBeLessThanOrEqual(1);
      expect(x.delta, JSON.stringify(x)).toBeGreaterThan(-12);
    }
  });

  it('貸款還完那年財富不會往上跳', () => {
    // 66 歲退休（勞保已開始）、100 萬貸款、每月 2 萬 ⇒ 約 4.2 年還完（70→71 歲附近）
    const inputs = { ...DEFAULT_INPUTS, retireAge: 66, assets: 600, loanBalance: 100, annualSpend: 60 };
    const payoffAge = 66 + Math.ceil(100 / 24);
    const d = [];
    for (const a of [payoffAge, payoffAge + 1]) d.push(...transitionDeltas(inputs, a, 40));
    expect(d.length).toBeGreaterThanOrEqual(3);
    for (const x of d) expect(x.delta, JSON.stringify(x)).toBeLessThanOrEqual(1);
  });

  it('報酬 0 的乾淨年份，財富每年大約少 4 分（少撐一年）', () => {
    const inputs = { ...DEFAULT_INPUTS, retireAge: 66, assets: 300, annualSpend: 60 };
    const deltas = [];
    for (let k = 0; k < 20; k++) {
      const { steps } = play(seedFor(400, k), inputs, 'neutral', zero);
      for (const st of steps) {
        if (!cleanYear(st, 'wealth') || st.before.history.length === 0) continue;
        const prev = st.before.history.at(-1), cur = st.after.history.at(-1);
        if ((st.before.decisions || []).some((d) => d.yearIndex === prev.yearIndex)) continue;
        if (prev.wealth >= 99.5 || cur.wealth <= 0.5 || prev.health < 42 || cur.health < 42) continue;
        deltas.push(cur.wealth - prev.wealth);
      }
    }
    expect(deltas.length).toBeGreaterThan(10);
    for (const x of deltas) {
      expect(x).toBeLessThanOrEqual(0.5);
      expect(x).toBeGreaterThan(-8);
    }
  });

  it('勞保年金夠付全部開銷 ⇒ 財富 100', () => {
    const inputs = { ...DEFAULT_INPUTS, retireAge: 65, assets: 200, annualSpend: 6, home: 'own', loanBalance: 0, insurancePremium: 3 };
    const g = ctx.engine.createGame({ inputs, seed: 11, library: ctx.library, market: zero });
    const s = g.getState();
    expect(s.laborInsurance.annual).toBeGreaterThan(s.annualSpend + 2);
    expect(s.indices.wealth).toBe(100);
    const after = g.nextYear();
    expect(after.history[0].wealth).toBeGreaterThanOrEqual(99.5);
  });

  it('資產 0 且開銷大於收入 ⇒ 財富 0', () => {
    const inputs = { ...DEFAULT_INPUTS, retireAge: 60, assets: 0, annualSpend: 72 };
    const s = ctx.engine.createGame({ inputs, seed: 12, library: ctx.library, market: zero }).getState();
    expect(s.indices.wealth).toBeLessThanOrEqual(4);
  });
});

describe('壽命：只看生命表，開局決定', () => {
  it('死亡年齡分布符合 survival("all") 的期望值與尾端', () => {
    const age = 60;
    const N = 3000;
    const ages = [];
    for (let i = 0; i < N; i++) {
      const s = ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS, age, retireAge: age }, seed: seedFor(500, i), library: ctx.library, market: ctx.market }).getState();
      ages.push(s.fate.deathAge);
    }
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(age);
    expect(Math.max(...ages)).toBeLessThanOrEqual(110);
    // 離散期望：E[deathAge] = age + Σ_{k≥1} S(age+k)，110 歲封頂
    let expected = age;
    for (let a = age + 1; a <= 110; a++) expected += survival('all', age, a);
    const m = ages.reduce((x, y) => x + y, 0) / N;
    expect(Math.abs(m - expected), `mean deathAge ${m.toFixed(2)} vs life table ${expected.toFixed(2)}`).toBeLessThan(1.0);
    for (const t of [75, 85, 95]) {
      const p = ages.filter((a) => a >= t).length / N;
      expect(Math.abs(p - survival('all', age, t)), `P(deathAge ≥ ${t})`).toBeLessThan(0.04);
    }
  });

  it('死亡年齡和錢、選擇無關（同種子、同年齡）', () => {
    for (let i = 0; i < 30; i++) {
      const seed = seedFor(600, i);
      const a = ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS }, seed, library: ctx.library, market: ctx.market }).getState();
      const b = ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS, assets: 50, annualSpend: 108, insurancePremium: 0 }, seed, library: ctx.library, market: ctx.market }).getState();
      expect(b.fate.deathAge).toBe(a.fate.deathAge);
    }
  });
});

describe('幸福：每年往花費決定的目標拉回差距的 15%', () => {
  it('目標 = 50 + 10 × log2(花費比)，夾在 40–60', () => {
    const g = (spend, partner) => ctx.engine.createGame({ inputs: { ...DEFAULT_INPUTS, annualSpend: spend, partner, kids: false }, seed: 3, library: ctx.library, market: ctx.market }).getState();
    expect(ctx.engine.happinessTarget(g(64.8, true))).toBeCloseTo(50, 6);
    expect(ctx.engine.happinessTarget(g(32.4, true))).toBeCloseTo(40, 6);
    expect(ctx.engine.happinessTarget(g(64.8, false))).toBeCloseTo(60, 6);
    expect(ctx.engine.happinessTarget(g(500, true))).toBe(60);
    expect(ctx.engine.happinessTarget(g(6, true))).toBe(40);
    // 錢越多加得越少：多花一倍只加 10
    expect(ctx.engine.happinessTarget(g(48, true))).toBeLessThan(50);
  });

  it('乾淨年份 h₁ = h₀ + 0.15 × (目標 − h₀)', () => {
    let checked = 0;
    for (let k = 0; k < 40; k++) {
      const { steps, game } = play(seedFor(700, k), DEFAULT_INPUTS, 'random');
      for (const st of steps) {
        if (!cleanYear(st, 'happiness')) continue;
        const h0 = st.before.indices.happiness, h1 = st.after.indices.happiness;
        if (h0 < 1 || h0 > 99 || st.before.assets <= 0 || st.after.assets <= 0) continue;
        if (st.before.family.partnerAlive !== st.after.family.partnerAlive) continue;
        const t = ctx.engine.happinessTarget(st.before);
        expect(h1, `age ${st.before.age} h0=${h0} — ${repro(game)}`).toBeCloseTo(h0 + 0.15 * (t - h0), 4);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('健康：自然衰退 × 幸福倍率 + 隨機 −2..+1', () => {
  it('乾淨年份的變化落在 [−d×m − 2, −d×m + 1]', () => {
    let checked = 0;
    const base = (age) => (age < 70 ? 1 : age < 80 ? 2 : 3);
    for (let k = 0; k < 40; k++) {
      const { steps, game } = play(seedFor(800, k), { ...DEFAULT_INPUTS, retireAge: 62 }, 'random');
      for (const st of steps) {
        if (!cleanYear(st, 'health')) continue;
        const age = st.before.age;
        if ([69, 70, 79, 80].includes(age)) continue;
        const h0 = st.before.indices.health, h1 = st.after.indices.health;
        if (h0 < 5 || h0 > 97) continue;
        const m = Math.min(1.5, Math.max(0.5, 1 - 0.01 * (st.before.indices.happiness - 50)));
        const d = base(age) * m;
        const delta = h1 - h0;
        const msg = `age ${age} h0=${h0} happiness=${st.before.indices.happiness} delta=${delta} — ${repro(game)}`;
        expect(delta, msg).toBeGreaterThanOrEqual(-d - 2 - 1e-6);
        expect(delta, msg).toBeLessThanOrEqual(-d + 1 + 1e-6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('平均衰退隨年齡變快（<70、70–79、≥80）', () => {
    const byBand = { a: [], b: [], c: [] };
    for (let k = 0; k < 40; k++) {
      const { steps } = play(seedFor(900, k), { ...DEFAULT_INPUTS, retireAge: 62 }, 'neutral');
      for (const st of steps) {
        if (!cleanYear(st, 'health')) continue;
        const age = st.before.age;
        const h0 = st.before.indices.health;
        if (h0 < 5 || h0 > 97) continue;
        (age < 70 ? byBand.a : age < 80 ? byBand.b : byBand.c).push(st.after.indices.health - h0);
      }
    }
    const avg = (x) => x.reduce((p, q) => p + q, 0) / x.length;
    expect(byBand.a.length).toBeGreaterThan(10);
    expect(byBand.b.length).toBeGreaterThan(10);
    expect(avg(byBand.a)).toBeGreaterThan(avg(byBand.b));
    if (byBand.c.length > 10) expect(avg(byBand.b)).toBeGreaterThan(avg(byBand.c));
  });
});
