/** 結局：8 種類型、反思句、人生小傳。 */
import { ENDING_NAMES } from '../config/assumptions.js';
import { yearsOfRunway } from '../core/finance.js';
import { hash32 } from '../core/streams.js';
import { fillTemplate } from '../content/text.js';

/** 依三指標一生平均（>= 50 為高）判斷結局類型。 */
export function endingType({ wealth, health, happiness }) {
  const W = wealth >= 50;
  const H = health >= 50;
  const P = happiness >= 50;
  if (W && H && P) return 'full';
  if (!W && H && P) return 'poor_happy';
  if (W && H && !P) return 'rich_quiet';
  if (W && !H && P) return 'memories';
  if (!W && !H && P) return 'laughing';
  if (!W && H && !P) return 'long_road';
  if (W && !H && !P) return 'kept_money';
  return 'impermanence';
}

export function lifetimeAverages(state) {
  const rows = state.history;
  if (rows.length === 0) return { ...state.indices };
  const s = { wealth: 0, health: 0, happiness: 0 };
  for (const r of rows) {
    s.wealth += r.wealth;
    s.health += r.health;
    s.happiness += r.happiness;
  }
  return { wealth: s.wealth / rows.length, health: s.health / rows.length, happiness: s.happiness / rows.length };
}


function pick(arr, seed, key) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  return arr[hash32(seed, 'story', key) % arr.length];
}

/** 正值：錢比你多活的年數；負值：你比錢多活的年數。 */
export function moneyOutlivedYears(state) {
  const death = state.fate.deathAge;
  if (state.moneyOutAge !== null) return -(death - state.moneyOutAge);
  return Math.round(yearsOfRunway(state, death + 1, state.yearIndex + 1, 50));
}

function reflectionText(story, n, state) {
  if (state && state.fate.cause === 'bankrupt') {
    const later = (state.fate.tableDeathAge ?? state.fate.deathAge) - state.fate.deathAge;
    return later > 0 ? `你 ${state.fate.deathAge} 歲把錢和退路都用完了，之後大約 ${later} 年要靠別人照顧` : `你 ${state.fate.deathAge} 歲把錢和退路都用完了`;
  }
  const r = (story && story.reflections) || {};
  if (n > 0) return fillTemplate(r.moneyOutlived || '你的錢比你多活了 {n} 年', { n });
  if (n < 0) return fillTemplate(r.youOutlived || '你比你的錢多活了 {n} 年', { n: -n });
  return r.even || '你和你的錢差不多同時走完這一段路';
}

/** 人生小傳：只用這局真的發生的事；3–4 句。 */
export function lifeStory(state, lib, type) {
  const story = (lib.story && lib.story.story) || {};
  const seed = state.seed;
  const decisions = state.log.filter((l) => l.kind === 'decision');
  const out = [];
  const add = (key, vars) => {
    const t = pick(story[key], seed, key);
    if (!t) return;
    const s = fillTemplate(t, vars);
    if (!/\{\w+\}/.test(s)) out.push(s);
  };
  // 最重要的財務決定
  const big = decisions.filter((d) => Math.abs(d.money || 0) >= 5).sort((a, b) => Math.abs(b.money) - Math.abs(a.money) || a.yearIndex - b.yearIndex)[0];
  if (big) add('biggestMoney', { age: big.age, choice: big.choice.label, event: big.title, n: Math.round(Math.abs(big.money)) });
  // 最值得的花費
  const spend = decisions
    .filter((d) => (d.money || 0) < 0 && d.deltas.happiness > 0 && d !== big)
    .sort((a, b) => b.deltas.happiness - a.deltas.happiness || a.yearIndex - b.yearIndex)[0];
  if (spend) add('bestSpend', { age: spend.age, choice: spend.choice.label, event: spend.title, n: Math.round(-spend.money) });
  // 最長久的關係
  const met = {};
  for (const d of decisions) {
    const card = lib.byId[d.eventId];
    if (card && card.npc) met[card.npc] = (met[card.npc] || 0) + 1;
  }
  const bond = state.npcs
    .filter((n) => !n.left && met[n.id] && n.affinity >= 1)
    .sort((a, b) => b.affinity - a.affinity || met[b.id] - met[a.id])[0];
  if (bond) add('longestBond', { npc: bond.name, n: met[bond.id] });
  // 沒有發生的人生：拒絕過的旅行邀請
  const missed = decisions.filter((d) => {
    const card = lib.byId[d.eventId];
    return card && card.tags.includes('travel') && !(d.deltas.happiness > 0) && !((d.money || 0) < 0);
  }).length;
  if (missed >= 2) add('missed', { n: missed });
  const lines = (lib.story && lib.story.endings && lib.story.endings[type] && lib.story.endings[type].lines) || [];
  for (const l of lines) {
    if (out.length >= 3) break;
    const s = fillTemplate(l, { age: state.inputs.retireAge, n: state.fate.deathAge - state.inputs.retireAge });
    if (!/\{\w+\}/.test(s) && !out.includes(s)) out.push(s);
  }
  if (state.fate.cause === 'health') out.unshift(`你在 ${state.fate.deathAge} 歲因為${state.fate.disease || '重病'}過世，健康比錢先用完。`);
  if (state.fate.cause === 'bankrupt') out.unshift(`你在 ${state.moneyOutAge ?? state.fate.deathAge} 歲把存款用完，${state.fate.deathAge} 歲時欠款超過上限，打工、借錢、補助這些路也都走過了。`);
  if (out.length < 3) out.push(state.fate.cause === 'bankrupt' ? `你在 ${state.inputs.retireAge} 歲退休，${state.fate.deathAge} 歲起靠別人過日子。` : `你在 ${state.inputs.retireAge} 歲退休，${state.fate.deathAge} 歲過世。`);
  if (out.length < 3) out.push(`這一路上你做了 ${state.decisions.length} 個決定。`);
  if (out.length < 3) out.push('平凡的日子，也是一輩子。');
  return out.slice(0, 4);
}

/**
 * 錢用完之後的日子（結局頁的教育段）：從錢用完那年起到最後，平均每個月能花多少（萬，實質）。
 * 沒用完錢就回傳 null。
 */
export function afterMoneyOut(state) {
  if (state.moneyOutAge === null) return null;
  const rows = state.history.filter((h) => h.age >= state.moneyOutAge);
  if (!rows.length) return null;
  const spent = rows.reduce((s, h) => s + (h.spending || 0), 0);
  const need = rows.reduce((s, h) => s + (h.need || 0), 0);
  const borrowed = rows.reduce((s, h) => s + (h.borrowed || 0), 0);
  return {
    age: state.moneyOutAge,
    years: rows.length,
    monthly: Math.round((spent / rows.length / 12) * 100) / 100,
    neededMonthly: Math.round((need / rows.length / 12) * 100) / 100,
    borrowed: Math.round(borrowed * 10) / 10,
    debt: Math.round((state.familyDebt || 0) * 10) / 10,
  };
}

/**
 * 結局頁的過世原因（Alex 2026-12-30：黑色幽默，像「可惜 71 歲開車經過藍色的海，與人擦撞落海」）。
 * 句子在 story.json 的 deathLines，每句有條件 when：
 *   cause（table 壽命到了、health 健康歸零、bankrupt 先結算；沒寫就是 table）、disease（健康歸零的死因）、
 *   flags（這一生設過的旗標，全部都要有）、chose（選過其中一個「事件.選項」）、kids、partner（走的時候另一半還在）、
 *   minAge／maxAge（過世的年紀）、moneyOut（錢有沒有用完）、minAssets（最後還剩多少萬）。
 * 符合的句子依 weight 抽一句（越貼近這一生的越重），只看種子，同一局重跑一樣。
 * 破產結局的人生先結算，句子寫的是生命表那一年的事（tableDeathAge）。
 */
export function deathAgeOf(state) {
  return state.fate.cause === 'bankrupt' ? state.fate.tableDeathAge ?? state.fate.deathAge : state.fate.deathAge;
}
export function deathLineMatches(line, state) {
  const w = line.when || {};
  const cause = state.fate.cause || 'table';
  const age = deathAgeOf(state);
  const flags = state.flags || {};
  const chose = new Set((state.decisions || []).map((d) => `${d.eventId}.${d.optionId}`));
  const partner = !!(state.family.partner && state.family.partnerAlive !== false);
  if ((w.cause || 'table') !== cause) return false;
  if (w.disease !== undefined && w.disease !== state.fate.diseaseId) return false;
  if (w.flags && !w.flags.every((f) => flags[f])) return false;
  if (w.chose && !w.chose.some((c) => chose.has(c))) return false;
  if (w.kids !== undefined && !!state.family.kids !== w.kids) return false;
  if (w.partner !== undefined && partner !== w.partner) return false;
  if (w.minAge !== undefined && age < w.minAge) return false;
  if (w.maxAge !== undefined && age > w.maxAge) return false;
  if (w.moneyOut !== undefined && (state.moneyOutAge !== null && state.moneyOutAge !== undefined) !== w.moneyOut) return false;
  if (w.minAssets !== undefined && !(state.assets >= w.minAssets)) return false;
  return true;
}
export function deathLineFor(state, lib) {
  const pool = (lib.story && lib.story.deathLines) || [];
  const ok = pool.filter((l) => deathLineMatches(l, state));
  if (!ok.length) return null;
  const total = ok.reduce((s, l) => s + (l.weight || 1), 0);
  let u = hash32(state.seed, 'deathLine') % total;
  for (const l of ok) {
    const wgt = l.weight || 1;
    if (u < wgt) return { id: l.id, text: fillTemplate(l.text, { age: deathAgeOf(state) }) };
    u -= wgt;
  }
  return null;
}

export function computeEnding(state, lib) {
  const averages = lifetimeAverages(state);
  const type = state.fate.cause === 'bankrupt' ? 'dependent' : endingType(averages);
  const n = moneyOutlivedYears(state);
  const name = (lib.story && lib.story.endings && lib.story.endings[type] && lib.story.endings[type].name) || ENDING_NAMES[type];
  return {
    type,
    name,
    reflection: reflectionText(lib.story, n, state),
    story: lifeStory(state, lib, type),
    averages,
    deathAge: state.fate.deathAge,
    deathCause: state.fate.cause || 'table',
    ...(state.fate.disease ? { disease: state.fate.disease } : {}),
    deathLine: deathLineFor(state, lib),
    ...(state.fate.cause === 'bankrupt' ? { tableDeathAge: state.fate.tableDeathAge } : {}),
    afterMoneyOut: afterMoneyOut(state),
    moneyOutAge: state.moneyOutAge,
    yearsMoneyOutlived: n,
  };
}
