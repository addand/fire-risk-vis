/** 結局：8 種類型、反思句、人生小傳。 */
import { ENDING_NAMES } from '../config/assumptions.js';
import { yearsOfRunway } from '../core/finance.js';
import { hash32 } from '../core/streams.js';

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

export function fillTemplate(t, vars) {
  return t.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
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

function reflectionText(story, n) {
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
  if (state.fate.cause === 'health') out.unshift(`你在 ${state.fate.deathAge} 歲那年，健康先用完了。錢和日子都還在，身體已經走不動了。`);
  if (out.length < 3) out.push(`你在 ${state.inputs.retireAge} 歲退休，走到了 ${state.fate.deathAge} 歲。`);
  if (out.length < 3) out.push(`這一路上你做了 ${state.decisions.length} 個決定。`);
  if (out.length < 3) out.push('平凡的日子，也是一輩子。');
  return out.slice(0, 4);
}

export function computeEnding(state, lib) {
  const averages = lifetimeAverages(state);
  const type = endingType(averages);
  const n = moneyOutlivedYears(state);
  const name = (lib.story && lib.story.endings && lib.story.endings[type] && lib.story.endings[type].name) || ENDING_NAMES[type];
  return {
    type,
    name,
    reflection: reflectionText(lib.story, n),
    story: lifeStory(state, lib, type),
    averages,
    deathAge: state.fate.deathAge,
    deathCause: state.fate.cause || 'table',
    moneyOutAge: state.moneyOutAge,
    yearsMoneyOutlived: n,
  };
}
