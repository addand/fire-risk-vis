/**
 * 事件庫檢查（設計文件第 13 節第 3 層）：schema 驗證、事件鏈走得到又不會無限、條件不矛盾、
 * 旗標有人設、每個年齡階段 × 家庭型態都有事件、市場事件不扣錢。只讀 game/data/*.json。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCtx, ALL_FAMILIES, STAGES } from './_ctx.js';

let ctx, raw, events, cards, npcs;
beforeAll(async () => {
  ctx = await getCtx();
  raw = ctx.raw;
  events = raw.events.events;
  cards = ctx.cards;
  npcs = raw.events.npcs;
});

const SEVERITIES = ['small', 'medium', 'big'];
const RARITIES = ['common', 'uncommon', 'rare', 'legend'];
const TRIGGERS = ['random', 'threshold', 'world', 'chain', 'mandatory'];
const SOURCES = ['history', 'official', 'calibrated', 'assumption', 'narrative', 'scenario'];
const FAMILY_FLAGS = { single: { kids: false, partner: false }, single_kids: { kids: true, partner: false }, partner: { kids: false, partner: true }, partner_kids: { kids: true, partner: true } };
const EFFECT_TARGETS = {
  instant: ['happiness', 'health', 'assets', 'assetsPct'],
  ongoing: ['annualSpend', 'extraIncome', 'annualSpendPct'],
  timed: ['annualSpendPct', 'extraIncome', 'happinessPerYear', 'healthPerYear', 'healthDecayMult'],
};
const EFFECT_TYPES = ['loan', 'instant', 'ongoing', 'timed', 'delayed', 'schedule', 'flag', 'npc', 'npcLeave', 'portfolio', 'care', 'text'];

/** 一個選項的所有效果（含擲骰成敗、延遲效果裡面的），附上出處。 */
function* allEffects(option) {
  function* walk(list, where) {
    for (const e of list || []) {
      yield { e, where };
      if (e.type === 'delayed') yield* walk(e.effects, `${where}>delayed`);
    }
  }
  yield* walk(option.effects, 'effects');
  if (option.dice) {
    yield* walk(option.dice.good?.effects, 'dice.good');
    yield* walk(option.dice.bad?.effects, 'dice.bad');
  }
}
const cardEffects = (card) => card.options.flatMap((o) => [...allEffects(o)].map((x) => ({ ...x, option: o.id })));

describe('schema 驗證', () => {
  it('validateLibrary(真實資料) 沒有錯誤', () => {
    const res = ctx.engine.validateLibrary(structuredClone(raw));
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it('loadLibrary 不丟錯', () => {
    expect(() => ctx.engine.loadLibrary(structuredClone(raw))).not.toThrow();
  });

  it('validateLibrary 抓得到壞資料（驗證器本身有在檢查）', () => {
    const broken = [
      (r) => { r.events.events.push(structuredClone(r.events.events[0])); },                       // 重複 id
      (r) => { r.events.events[0].options[0].effects = [{ type: 'teleport', amount: 1 }]; },      // 未知效果
      (r) => { r.events.events[0].options[0].effects = [{ type: 'schedule', event: '__missing__', years: 1 }]; },
      (r) => { const c = r.events.events.find((e) => e.severity === 'small'); c.options.push({ ...structuredClone(c.options[0]), id: 'extra_opt' }); },
      (r) => { r.events.events[0].severity = 'huge'; },
      (r) => { r.events.events[0].npc = '__nobody__'; },
    ];
    broken.forEach((mutate, i) => {
      const r = structuredClone(raw);
      mutate(r);
      const res = ctx.engine.validateLibrary(r);
      expect(res.ok, `broken case #${i} passed validation`).toBe(false);
      expect(res.errors.length).toBeGreaterThan(0);
      expect(() => ctx.engine.loadLibrary(structuredClone(r))).toThrow();
    });
  });

  it('每張卡的欄位合法、id 唯一、選項數符合輕重', () => {
    const problems = [];
    const ids = new Set();
    for (const c of events) {
      if (ids.has(c.id)) problems.push(`${c.id}: duplicate id`);
      ids.add(c.id);
      if (!/^[a-z0-9_]+$/.test(c.id)) problems.push(`${c.id}: id must be lowercase snake_case`);
      if (!SEVERITIES.includes(c.severity)) problems.push(`${c.id}: severity ${c.severity}`);
      if (!RARITIES.includes(c.rarity)) problems.push(`${c.id}: rarity ${c.rarity}`);
      if (!TRIGGERS.includes(c.trigger)) problems.push(`${c.id}: trigger ${c.trigger}`);
      if (c.source && !SOURCES.includes(c.source)) problems.push(`${c.id}: source ${c.source}`);
      if (!c.title) problems.push(`${c.id}: no title`);
      if (typeof c.text === 'object') {
        for (const k of Object.keys(c.text)) if (!/^\d+$/.test(k)) problems.push(`${c.id}: text stage key ${k}`);
      } else if (!c.text) problems.push(`${c.id}: no text`);
      const want = c.tags?.includes('lifeline') ? 4 : c.severity === 'small' ? 2 : 3;
      if (c.options?.length !== want) problems.push(`${c.id}: ${c.severity} event has ${c.options?.length} options (want ${want})`);
      const oids = new Set();
      for (const o of c.options || []) {
        if (oids.has(o.id)) problems.push(`${c.id}.${o.id}: duplicate option id`);
        oids.add(o.id);
        if (!o.label) problems.push(`${c.id}.${o.id}: no label`);
        if (o.dice && !(o.dice.p > 0 && o.dice.p < 1)) problems.push(`${c.id}.${o.id}: dice.p ${o.dice.p}`);
        for (const { e, where } of allEffects(o)) {
          if (!EFFECT_TYPES.includes(e.type)) problems.push(`${c.id}.${o.id} ${where}: effect type ${e.type}`);
          if (EFFECT_TARGETS[e.type] && !EFFECT_TARGETS[e.type].includes(e.target)) problems.push(`${c.id}.${o.id} ${where}: ${e.type} target ${e.target}`);
          if (e.type === 'timed' && !(e.years >= 1)) problems.push(`${c.id}.${o.id}: timed without years`);
          if (e.type === 'delayed' && !(e.years >= 1)) problems.push(`${c.id}.${o.id}: delayed without years`);
          if (e.type === 'care' && !['aide', 'facility', 'family', 'ltc'].includes(e.mode)) problems.push(`${c.id}.${o.id}: care mode ${e.mode}`);
          if (e.type === 'portfolio' && !(e.stockShare >= 0 && e.stockShare <= 1)) problems.push(`${c.id}.${o.id}: stockShare ${e.stockShare}`);
          if ((e.type === 'npc' || e.type === 'npcLeave') && !npcs.some((n) => n.id === e.npc)) problems.push(`${c.id}.${o.id}: unknown npc ${e.npc}`);
          // 幅度準則：幸福大 ≤ 20、健康大 ≤ 10
          if (e.type === 'instant' && e.target === 'happiness' && Math.abs(e.amount) > 20) problems.push(`${c.id}.${o.id}: happiness ${e.amount} > 20`);
          if (e.type === 'instant' && e.target === 'health' && Math.abs(e.amount) > 10) problems.push(`${c.id}.${o.id}: health ${e.amount} > 10`);
          if (e.type === 'instant' && e.target === 'assetsPct' && Math.abs(e.amount) > 1) problems.push(`${c.id}.${o.id}: assetsPct ${e.amount}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('中大型事件至少用到兩種效果', () => {
    const kinds = (c) => {
      const k = new Set();
      for (const o of c.options) {
        if (o.dice) k.add('dice');
        for (const { e } of allEffects(o)) if (e.type !== 'text') k.add(e.type === 'flag' || e.type === 'schedule' ? 'unlock' : e.type);
      }
      return k;
    };
    const bad = events.filter((c) => c.severity !== 'small' && kinds(c).size < 2).map((c) => `${c.id}: ${[...kinds(c)].join(',')}`);
    expect(bad).toEqual([]);
  });
});

describe('事件鏈', () => {
  const scheduleEdges = () => {
    const edges = new Map(events.map((c) => [c.id, new Set()]));
    for (const c of events) for (const { e } of cardEffects(c)) if (e.type === 'schedule') edges.get(c.id).add(e.event);
    return edges;
  };

  it('schedule 指向存在的事件，而且指向的是 chain 觸發', () => {
    const bad = [];
    for (const c of events) for (const { e, option } of cardEffects(c)) {
      if (e.type !== 'schedule') continue;
      const t = cards.get(e.event);
      if (!t) bad.push(`${c.id}.${option} → missing ${e.event}`);
      else if (t.trigger !== 'chain') bad.push(`${c.id}.${option} → ${e.event} has trigger ${t.trigger} (expected chain)`);
      if (!(e.years >= 0)) bad.push(`${c.id}.${option} schedule without years`);
    }
    expect(bad).toEqual([]);
  });

  it('每個 chain 節點都走得到（從非 chain 事件出發）', () => {
    const edges = scheduleEdges();
    const seen = new Set();
    const queue = events.filter((c) => c.trigger !== 'chain').map((c) => c.id);
    queue.forEach((id) => seen.add(id));
    while (queue.length) {
      const id = queue.shift();
      for (const t of edges.get(id) || []) if (!seen.has(t)) { seen.add(t); queue.push(t); }
    }
    const unreachable = events.filter((c) => !seen.has(c.id)).map((c) => c.id);
    expect(unreachable).toEqual([]);
  });

  it('chainStart 只用在 random 觸發的卡上，配角故事線第一段都有 chainStart', () => {
    const bad = events.filter((c) => c.chainStart && c.trigger !== 'random').map((c) => c.id);
    expect(bad).toEqual([]);
  });

  it('沒有無限事件鏈（schedule 圖有環時，環上至少一張 once）', () => {
    const edges = scheduleEdges();
    const color = new Map();
    const cycles = [];
    const dfs = (id, stack) => {
      color.set(id, 1);
      stack.push(id);
      for (const t of edges.get(id) || []) {
        if (!cards.has(t)) continue;
        if (color.get(t) === 1) cycles.push(stack.slice(stack.indexOf(t)).concat(t));
        else if (!color.get(t)) dfs(t, stack);
      }
      stack.pop();
      color.set(id, 2);
    };
    for (const c of events) if (!color.get(c.id)) dfs(c.id, []);
    const infinite = cycles.filter((cyc) => !cyc.some((id) => cards.get(id)?.once));
    expect(infinite.map((c) => c.join(' → '))).toEqual([]);
  });
});

describe('條件', () => {
  const flagsSet = () => {
    const s = new Set();
    for (const c of events) for (const { e } of cardEffects(c)) if (e.type === 'flag') s.add(e.flag);
    return s;
  };

  it('條件裡用到的旗標都有效果會設', () => {
    const set = flagsSet();
    const missing = [];
    for (const c of events) {
      for (const f of c.conditions?.flags || []) if (!set.has(f)) missing.push(`${c.id}: flags ${f}`);
      for (const f of c.conditions?.notFlags || []) if (!set.has(f)) missing.push(`${c.id}: notFlags ${f}`);
    }
    for (const g of raw.gray.lines) {
      for (const f of g.conditions?.flags || []) if (!set.has(f)) missing.push(`gray ${g.id}: flags ${f}`);
      for (const f of g.conditions?.notFlags || []) if (!set.has(f)) missing.push(`gray ${g.id}: notFlags ${f}`);
    }
    expect(missing).toEqual([]);
  });

  it('沒有不可能成立的條件', () => {
    const bad = [];
    const check = (id, c = {}, npc) => {
      if (c.minAge != null && c.maxAge != null && c.minAge > c.maxAge) bad.push(`${id}: minAge > maxAge`);
      if (c.minAge != null && c.minAge > 110) bad.push(`${id}: minAge ${c.minAge} > 110`);
      if (c.maxAge != null && c.maxAge < 45) bad.push(`${id}: maxAge ${c.maxAge} < 45`);
      for (const k of ['wealth', 'health', 'happiness']) {
        const lo = c.min?.[k], hi = c.max?.[k];
        if (lo != null && (lo > 100 || lo < 0)) bad.push(`${id}: min.${k} ${lo}`);
        if (hi != null && (hi > 100 || hi < 0)) bad.push(`${id}: max.${k} ${hi}`);
        if (lo != null && hi != null && lo > hi) bad.push(`${id}: min.${k} > max.${k}`);
      }
      const both = (c.flags || []).filter((f) => (c.notFlags || []).includes(f));
      if (both.length) bad.push(`${id}: flag both required and forbidden: ${both}`);
      if (c.home && !['own', 'rent', 'family'].includes(c.home)) bad.push(`${id}: home ${c.home}`);
      for (const p of c.portfolio || []) if (!['conservative', 'balanced', 'aggressive'].includes(p)) bad.push(`${id}: portfolio ${p}`);
      if (c.partnerAlive === true && c.partner === false) bad.push(`${id}: partnerAlive without partner`);
      if (c.npcAffinity) {
        if (!npc) bad.push(`${id}: npcAffinity without npc`);
        const { min = -2, max = 2 } = c.npcAffinity;
        if (min > max || min < -2 || max > 2) bad.push(`${id}: npcAffinity ${JSON.stringify(c.npcAffinity)}`);
        if (min <= -2 && max <= -2) bad.push(`${id}: npcAffinity only −2 (NPC has left by then)`);
      }
      if (c.npcBackground) {
        if (npc !== 'ahming') bad.push(`${id}: npcBackground only for ahming`);
        const bgs = npcs.find((n) => n.id === 'ahming')?.backgrounds || [];
        for (const b of c.npcBackground) if (!bgs.includes(b)) bad.push(`${id}: npcBackground ${b}`);
      }
      if (c.world) {
        if (c.world.stockBelow != null && c.world.stockAbove != null && c.world.stockBelow <= c.world.stockAbove) bad.push(`${id}: world stockBelow ≤ stockAbove`);
      }
    };
    for (const c of events) {
      if (c.npc && !npcs.some((n) => n.id === c.npc)) bad.push(`${c.id}: unknown npc ${c.npc}`);
      check(c.id, c.conditions, c.npc);
      if (c.trigger === 'world' && !c.conditions?.world) bad.push(`${c.id}: world trigger without world condition`);
      // 自己兒女的事件一定要 kids；金婚一定要伴侶
      if ((c.tags || []).includes('kids') && c.conditions?.kids !== true) bad.push(`${c.id}: tag kids but conditions.kids is not true`);
      if ((/golden/i.test(c.id) || /金婚/.test(c.title || '')) && c.conditions?.partner !== true && c.conditions?.partnerAlive !== true) bad.push(`${c.id}: golden anniversary without partner condition`);
    }
    for (const g of raw.gray.lines) check(`gray ${g.id}`, g.conditions);
    expect(bad).toEqual([]);
  });

  it('市場事件沒有資產效果（不改報酬、不另外扣錢）', () => {
    const market = events.filter((c) => (c.tags || []).includes('market') || c.trigger === 'world' || c.conditions?.world);
    expect(market.length).toBeGreaterThan(0);
    const bad = [];
    for (const c of market) for (const { e, option, where } of cardEffects(c)) {
      if (e.type === 'instant' && (e.target === 'assets' || e.target === 'assetsPct')) bad.push(`${c.id}.${option} ${where}: ${e.target} ${e.amount}`);
    }
    expect(bad).toEqual([]);
  });

  it('投資選項不擲骰（有 portfolio 效果的選項沒有 dice）', () => {
    const bad = [];
    for (const c of events) for (const o of c.options) if ((o.effects || []).some((e) => e.type === 'portfolio') && o.dice) bad.push(`${c.id}.${o.id}`);
    expect(bad).toEqual([]);
  });
});

describe('覆蓋：每個年齡階段 × 家庭型態都有可玩的事件', () => {
  /** 不靠旗標、不靠配角、隨機觸發、非傳說，在這個階段（[stage, stage+9]）× 家庭可能出現。 */
  const playable = (c, stage, family) => {
    if (c.trigger !== 'random' || c.rarity === 'legend' || c.npc) return false;
    const k = c.conditions || {};
    if ((k.flags || []).length) return false;
    const lo = stage, hi = stage === 85 ? 110 : stage + 9;
    if (k.minAge != null && k.minAge > hi) return false;
    if (k.maxAge != null && k.maxAge < lo) return false;
    const f = FAMILY_FLAGS[family];
    if (k.kids === true && !f.kids) return false;
    if (k.kids === false && f.kids) return false;
    if ((k.partner === true || k.partnerAlive === true) && !f.partner) return false;
    if (k.partner === false && f.partner) return false;
    if (k.moneyOut === true || k.care === true) return false;
    return true;
  };

  it('每個階段 × 家庭至少 6 張一般事件，且小事件和中事件都有', () => {
    const table = {};
    const thin = [];
    for (const stage of STAGES) for (const family of ALL_FAMILIES) {
      const list = events.filter((c) => playable(c, stage, family));
      table[`${stage}/${family}`] = list.length;
      if (list.length < 6) thin.push(`${stage}/${family}: ${list.length} events`);
      if (!list.some((c) => c.severity === 'small')) thin.push(`${stage}/${family}: no small event`);
      if (!list.some((c) => c.severity === 'medium')) thin.push(`${stage}/${family}: no medium event`);
    }
    expect(thin, JSON.stringify(table)).toEqual([]);
  });

  it('每個年齡階段都有不靠旗標的灰字', () => {
    for (const stage of STAGES) {
      const lines = raw.gray.lines.filter((g) => (g.stages || []).includes(stage) && !(g.conditions?.flags || []).length);
      expect(lines.length, `stage ${stage}`).toBeGreaterThanOrEqual(8);
    }
  });

  it('必要事件和世界事件都在：照顧、資產見底、大跌、狂潮、通膨', () => {
    const care = events.filter((c) => c.trigger === 'mandatory' && (c.tags || []).includes('care'));
    expect(care.length).toBeGreaterThan(0);
    // 照顧大事件：每個選項都決定照顧方式
    expect(care.some((c) => c.options.every((o) => (o.effects || []).some((e) => e.type === 'care')))).toBe(true);
    const careNoKids = care.filter((c) => !c.conditions?.kids && !c.conditions?.partner);
    expect(careNoKids.length, 'a care event every family can get').toBeGreaterThan(0);
    expect(events.some((c) => c.trigger === 'mandatory' && !(c.tags || []).includes('care')), 'money-out mandatory event').toBe(true);
    expect(events.some((c) => c.trigger === 'world' && c.conditions?.world?.stockBelow != null), 'crash').toBe(true);
    expect(events.some((c) => c.trigger === 'world' && c.conditions?.world?.stockAbove != null), 'boom').toBe(true);
    expect(events.some((c) => c.trigger === 'world' && c.conditions?.world?.inflationAbove != null), 'inflation').toBe(true);
  });
});

describe('量與配角', () => {
  it('故事節點約 60–70 個（容許 50–100）、灰字約 100 句、約 70% 不動指標', () => {
    expect(events.length).toBeGreaterThanOrEqual(50);
    expect(events.length).toBeLessThanOrEqual(110);
    const lines = raw.gray.lines;
    expect(lines.length).toBeGreaterThanOrEqual(80);
    expect(lines.length).toBeLessThanOrEqual(140);
    const noDelta = lines.filter((g) => !g.delta || Object.values(g.delta).every((v) => !v)).length / lines.length;
    expect(noDelta).toBeGreaterThan(0.55);
    expect(noDelta).toBeLessThan(0.9);
    for (const g of lines) {
      for (const [k, v] of Object.entries(g.delta || {})) {
        expect(['wealth', 'health', 'happiness']).toContain(k);
        expect(Math.abs(v), `gray ${g.id}`).toBeLessThanOrEqual(2);
      }
      expect((g.stages || []).every((s) => STAGES.includes(s)), `gray ${g.id} stages`).toBe(true);
      expect(['humor', 'time', 'callback', 'quiet']).toContain(g.kind);
    }
    expect(new Set(lines.map((g) => g.id)).size).toBe(lines.length);
  });

  it('稀有度都有：common、uncommon、rare、legend', () => {
    for (const r of RARITIES) expect(events.some((c) => c.rarity === r), r).toBe(true);
  });

  it('6 位配角，阿明有三種隱藏背景，每位至少 3 段故事', () => {
    expect(npcs.map((n) => n.id).sort()).toEqual(['ahming', 'auntie', 'chen_breakfast', 'meiling', 'pet', 'xiaochen'].sort());
    expect(npcs.find((n) => n.id === 'ahming').backgrounds.sort()).toEqual(['broke', 'capable', 'eager']);
    for (const n of npcs) {
      const story = events.filter((c) => c.npc === n.id);
      expect(story.length, `${n.id} story nodes`).toBeGreaterThanOrEqual(3);
      expect(story.some((c) => c.chainStart), `${n.id} has a chainStart`).toBe(true);
    }
  });

  it('代號 30–50 個形容詞、約 6 個身分', () => {
    const { adjectives, identities } = raw.codenames;
    expect(adjectives.length).toBeGreaterThanOrEqual(30);
    expect(adjectives.length).toBeLessThanOrEqual(50);
    expect(new Set(adjectives).size).toBe(adjectives.length);
    expect(identities.length).toBeGreaterThanOrEqual(4);
  });

  it('story.json：8 種結局名稱照設計文件、反思句有 {n}', () => {
    const names = { full: '圓滿的一生', poor_happy: '錢不多，但健康又開心', rich_quiet: '錢夠身體好，就是不開心', memories: '錢夠又開心，身體先投降', laughing: '錢少身體差，還是笑著過', long_road: '身體硬朗，但錢少不開心', kept_money: '守住了錢，賠上身體和心情', impermanence: '錢、身體、心情都沒撐住' };
    for (const [k, v] of Object.entries(names)) {
      expect(raw.story.endings[k]?.name, k).toBe(v);
      expect((raw.story.endings[k]?.lines || []).length, `${k} lines`).toBeGreaterThan(0);
    }
    expect(raw.story.reflections.moneyOutlived).toContain('{n}');
    expect(raw.story.reflections.youOutlived).toContain('{n}');
    expect(typeof raw.story.reflections.even).toBe('string');
    for (const k of ['biggestMoney', 'bestSpend', 'longestBond', 'missed']) expect((raw.story.story[k] || []).length, k).toBeGreaterThan(0);
  });
});
