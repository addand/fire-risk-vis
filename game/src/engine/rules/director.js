/**
 * 事件導演（SPEC §6 步驟 5–9）。
 *
 * 引擎認得的觸發方式與標籤（事件組請對齊）：
 *   - trigger "mandatory" + tag "care"        ：健康 < 25 且 state.care 為 null 時一定出現（照顧大事件）。
 *                                              選項應該用 {type:"care", mode} 設定照顧方式；沒設的話至少隔 3 年才會再跳。
 *   - trigger "mandatory" + tag "money_low"   ：收支吃緊：財富 < 20 且存款多於半年開銷時一定出現，每局一次（flags._money_low）。
 *   - trigger "mandatory" + tag "depleted"    ：存款只剩半年：0 < 存款 ≤ 6 個月開銷時一定出現，每局一次（flags._depleted）。
 *   - trigger "mandatory" + tag "lifeline"    ：求生模式：錢用完、收入付不起開銷的那一年一定出現（還有路可走才出），
 *                                              四個選項各有 path（work|family|aid|home），見 rules/survival.js。
 *   - trigger "mandatory" + tag "partner_loss"：（選填）伴侶的壽命到了那年一定出現；沒有這種卡時引擎寫一句系統紀錄、幸福 −10。
 *                                              伴侶離開時引擎設 family.partnerAlive = false 與 flags.partner_passed = true。
 *   - trigger "threshold"                     ：conditions 成立、且今年導演決定要有決定時優先出現，每張只出現一次；
 *                                              有 cooldown（> 0）且沒有 once 的卡可在冷卻後再出現。
 *   - trigger "chain"                         ：只會由 {type:"schedule"} 排進來；到期那年優先成為今年的決定
 *                                              （條件不成立就繼續等，最多 3 年；配角離開就取消）。
 *   - trigger "world" + tag "crash"（或 conditions.world.stockBelow）：今年股票名目報酬 ≤ −20% 的那年（一定跳出，不看每年機率）。
 *   - trigger "world" + tag "boom"（或 conditions.world.stockAbove）  ：今年股票名目報酬 ≥ +25% 的那年（照每年機率）。
 *   - trigger "world" + tag "inflation"（或 conditions.world.inflationAbove）：今年通膨 ≥ 5% 的那年（照每年機率）。
 *     有 conditions.world 時還要它本身成立（例如 stockBelow: -0.3 只在跌超過 30% 時）。
 *     股票報酬 = 美股與台股各半的名目報酬（history.stockReturn）。
 *   - trigger "random", rarity "legend"       ：每年另外 1.5%，每局最多一次。
 *   - trigger "random"（其他）                ：一般事件與配角事件（有 npc 欄位）。
 * 權重用到的標籤：bad（幸福低時變多；大事件後下一年 ×0.5）、rescue（幸福或財富 < 30 時 ×3）、
 *   health（健康越低越多）、scam（幸福越低越多）、travel（70 歲後漸少）。
 * 金流分類用到的標籤：scam、kids、travel、care、health/medical（其他歸 other）。
 */
import { V, clamp, stageOf } from '../config/assumptions.js';
import { lifestyleOf } from '../core/finance.js';
import { portfolioName } from '../core/market.js';
import { weightedIndex } from '../core/streams.js';
import { lifelineOpen } from './survival.js';

/** 存款只剩半年的門檻（萬）：V.wealth.depletedMonths 個月的開銷。 */
export function depletedLine(state) {
  return (V.wealth.depletedMonths / 12) * (state.yearNeed || state.annualSpend || 0);
}

/** 今年有沒有赤字：收入加存款付不起開銷（少花的或借來的）。 */
export function inDeficit(state) {
  return (state.yearGap || 0) + (state.yearBorrowed || 0) > 0.05;
}

/** 今年的世界狀態：{ stock, inflation, crash, boom, inflationHigh } */
export function worldOf(stock, inflation, portfolio = null) {
  return {
    stock,
    inflation,
    portfolio,
    crash: stock <= V.market.crashBelow,
    boom: stock >= V.market.boomAbove,
    inflationHigh: inflation >= V.market.inflationAbove,
  };
}

export function npcOf(state, id) {
  return state.npcs.find((n) => n.id === id) || null;
}

/** conditions 是否全部成立。card 可為 null（灰字）。 */
export function checkConditions(c, state, card, world) {
  if (!c) return true;
  const age = state.age;
  if (c.minAge !== undefined && age < c.minAge) return false;
  if (c.maxAge !== undefined && age > c.maxAge) return false;
  if (c.home !== undefined && state.inputs.home !== c.home) return false;
  if (c.kids !== undefined && state.family.kids !== c.kids) return false;
  if (c.partner !== undefined && state.family.partner !== c.partner) return false;
  if (c.partnerAlive !== undefined && (state.family.partner && state.family.partnerAlive) !== c.partnerAlive) return false;
  if (c.portfolio !== undefined && !c.portfolio.includes(portfolioName(state.stockShare))) return false;
  if (c.insurance !== undefined && state.inputs.insurance !== c.insurance) return false;
  if (c.lifestyle !== undefined && !c.lifestyle.includes(state.lifestyle ?? lifestyleOf(state))) return false;
  const val = (k) => (k === 'assets' ? state.assets : state.indices[k]);
  if (c.min) for (const k of Object.keys(c.min)) if (!(val(k) >= c.min[k])) return false;
  if (c.max) for (const k of Object.keys(c.max)) if (!(val(k) <= c.max[k])) return false;
  if (c.flags) for (const f of c.flags) if (!state.flags[f]) return false;
  if (c.notFlags) for (const f of c.notFlags) if (state.flags[f]) return false;
  if (c.npcAffinity || c.npcBackground) {
    const n = card && card.npc ? npcOf(state, card.npc) : null;
    if (!n) return false;
    if (c.npcAffinity) {
      if (c.npcAffinity.min !== undefined && n.affinity < c.npcAffinity.min) return false;
      if (c.npcAffinity.max !== undefined && n.affinity > c.npcAffinity.max) return false;
    }
    if (c.npcBackground && !c.npcBackground.includes(n.background)) return false;
  }
  if (c.world) {
    if (!world) return false;
    if (c.world.stockBelow !== undefined && !(world.stock <= c.world.stockBelow)) return false;
    if (c.world.stockAbove !== undefined && !(world.stock >= c.world.stockAbove)) return false;
    if (c.world.inflationAbove !== undefined && !(world.inflation >= c.world.inflationAbove)) return false;
    // 你的組合當年的實質報酬（決定要跟你的資產真的變化一致）
    if (c.world.portfolioBelow !== undefined && !(world.portfolio !== null && world.portfolio <= c.world.portfolioBelow)) return false;
    if (c.world.portfolioAbove !== undefined && !(world.portfolio !== null && world.portfolio >= c.world.portfolioAbove)) return false;
  }
  if (c.moneyOut !== undefined && (state.moneyOutAge !== null) !== c.moneyOut) return false;
  if (c.deficit !== undefined && inDeficit(state) !== c.deficit) return false;
  if (c.care !== undefined) {
    if (typeof c.care === 'boolean') {
      if ((state.care !== null) !== c.care) return false;
    } else if (Array.isArray(c.care)) {
      if (!c.care.includes(state.care)) return false;
    } else if (state.care !== c.care) return false;
  }
  return true;
}

function npcOk(state, card) {
  if (!card.npc) return true;
  const n = npcOf(state, card.npc);
  return !!n && !n.left;
}

/**
 * 這張卡這一局用完了沒：once 的卡出過就不再出；可重複的卡（repeat: n）最多出 n 次。
 * 選擇題預設一局只出一次（Alex 2026-12-30），只有年年會有的小事寫了 repeat。
 */
export function usedUp(card, state) {
  const seen = state.seen[card.id] || 0;
  if (card.once && seen > 0) return true;
  return !!card.maxRepeat && seen >= card.maxRepeat;
}

/** 共通資格：once／repeat、冷卻、配角、條件。 */
export function eligible(card, state, yi, world) {
  if (usedUp(card, state)) return false;
  if (state.cooldowns[card.id] !== undefined && state.cooldowns[card.id] > yi) return false;
  if (!npcOk(state, card)) return false;
  return checkConditions(card.conditions, state, card, world);
}

/** 卡片屬於哪些世界類別：標籤 crash/boom/inflation，或 conditions.world 的 stockBelow/stockAbove/inflationAbove。 */
export function worldCats(card) {
  const cats = new Set(card.tags.filter((t) => t === 'crash' || t === 'boom' || t === 'inflation'));
  const w = card.conditions && card.conditions.world;
  if (w) {
    if (w.stockBelow !== undefined) cats.add('crash');
    if (w.stockAbove !== undefined) cats.add('boom');
    if (w.inflationAbove !== undefined) cats.add('inflation');
  }
  return cats;
}

function worldMatches(card, world) {
  const cats = worldCats(card);
  return (world.crash && cats.has('crash')) || (world.boom && cats.has('boom')) || (world.inflationHigh && cats.has('inflation'));
}

/** 權重：weight × 年齡倍率 × 狀態倍率 × 配角倍率（冷卻中的卡已排除）。 */
export function cardWeight(card, state, yi) {
  let w = card.weight;
  const t = card.tags;
  const h = state.indices.happiness;
  if (t.includes('travel')) w *= Math.max(0.3, 1 - V.director.travelAge * Math.max(0, state.age - 70));
  if (t.includes('bad')) {
    w *= 1 + V.director.lowHappinessBad * Math.max(0, 50 - h);
    if (yi - state.lastBigYearIndex === 1) w *= V.director.badAfterBig;
  }
  if (t.includes('rescue') && (h < V.director.rescueLine || state.indices.wealth < V.director.rescueLine)) w *= V.director.rescueMult;
  if (t.includes('health')) w *= 1 + V.director.lowHealthHealth * Math.max(0, 60 - state.indices.health);
  if (t.includes('scam')) w *= 1 + V.director.scamLowHappiness * Math.max(0, 50 - h);
  // 家庭狀態塑造人生：另一半還在就常有伴侶事件，有兒女就常有兒女事件
  if (t.includes('partner') && state.family.partner && state.family.partnerAlive) w *= V.director.partnerWeight;
  if (t.includes('kids') && state.family.kids) w *= V.director.kidsWeight;
  if (card.npc) {
    const n = npcOf(state, card.npc);
    w *= V.director.npcWeight * clamp(1 + 0.25 * (n ? n.affinity : 0), 0.25, 2);
  }
  return Math.max(0, w);
}

function pickWeighted(rng, cards, state, yi) {
  if (cards.length === 0) return null;
  const i = weightedIndex(rng, cards.map((c) => cardWeight(c, state, yi)));
  return i < 0 ? null : cards[i];
}

function bigBlocked(card, state, yi) {
  return card.severity === 'big' && yi - state.lastBigYearIndex < V.director.bigSpacing;
}

export function decisionProbability(state, yi) {
  const gap = yi - state.lastDecisionYearIndex;
  const p = V.director.decisionProb;
  return gap <= 1 ? p[0] : gap === 2 ? p[1] : p[2];
}

/**
 * 選出今年的主要決定。rng = streamFor(seed,'event',yi)。
 * @returns {{card, source:'mandatory'|'threshold'|'chain'|'world'|'legend'|'random', chainEntry?}|null}
 */
export function selectDecision(state, lib, yi, world, rng) {
  const uLegend = rng();
  const uRoll = rng();
  const uRarity = rng();
  const rollOK = uRoll < decisionProbability(state, yi);
  const pools = lib.pools;

  // 5. 必要事件
  if (state.indices.health < V.health.careLine && state.care === null) {
    const c = pickWeighted(rng, pools.care.filter((x) => eligible(x, state, yi, world)), state, yi);
    if (c) return { card: c, source: 'mandatory' };
  }
  // 求生模式：錢用完、收入付不起開銷的那一年（要少花或借錢），強制跳出救命索（還有路可走才跳）
  if (state.assets <= 1 && inDeficit(state) && pools.lifeline && pools.lifeline.length) {
    const c = pickWeighted(rng, pools.lifeline.filter((x) => eligible(x, state, yi, world) && lifelineOpen(x, state)), state, yi);
    if (c) return { card: c, source: 'mandatory' };
  }
  // 財務狀態分三層（Alex 2026-12-30：還有 275 萬就叫資產見底不合理）：
  //   收支吃緊：撐不到 5 年（財富 < 20），存款還多於半年開銷
  //   存款只剩半年：0 < 存款 ≤ 6 個月開銷
  //   長期赤字：存款 0、收入付不起開銷 → 安全網事件（conditions.deficit）
  const halfYear = depletedLine(state);
  if (state.indices.wealth < V.wealth.moneyLowLine && !state.flags._money_low && state.assets > halfYear) {
    const c = pickWeighted(rng, pools.moneyLow.filter((x) => eligible(x, state, yi, world)), state, yi);
    if (c) return { card: c, source: 'mandatory' };
  }
  if (state.assets > 0.5 && state.assets <= halfYear && !state.flags._depleted && pools.depleted) {
    const c = pickWeighted(rng, pools.depleted.filter((x) => eligible(x, state, yi, world)), state, yi);
    if (c) return { card: c, source: 'mandatory' };
  }
  if (state.flags._partner_loss_pending) {
    const c = pickWeighted(rng, pools.partnerLoss.filter((x) => eligible(x, state, yi, world)), state, yi);
    if (c) return { card: c, source: 'mandatory' };
  }
  // 門檻事件（照每年機率；SPEC 只讓必要事件與排定的鏈不看機率）
  if (rollOK) {
    const pool = pools.threshold.filter((x) => (x.cooldown > 0 || !state.seen[x.id]) && eligible(x, state, yi, world));
    const c = pickWeighted(rng, pool, state, yi);
    if (c) return { card: c, source: 'threshold' };
  }
  // 6. 到期的事件鏈
  const due = state.delayed
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => d.eventId && d.atYearIndex <= yi)
    .sort((a, b) => a.d.atYearIndex - b.d.atYearIndex || a.i - b.i);
  for (const { d } of due) {
    const card = lib.byId[d.eventId];
    if (!card) continue;
    if (!bigBlocked(card, state, yi) && !usedUp(card, state) && npcOk(state, card) && checkConditions(card.conditions, state, card, world)) {
      return { card, source: 'chain', chainEntry: d };
    }
  }
  // 7. 世界事件
  if (world.crash || world.boom || world.inflationHigh) {
    const pool = pools.world.filter((x) => worldMatches(x, world) && eligible(x, state, yi, world));
    const crashPool = world.crash ? pool.filter((x) => worldCats(x).has('crash')) : [];
    if (V.director.crashBypassesRoll && crashPool.length) {
      const c = pickWeighted(rng, crashPool, state, yi);
      if (c) return { card: c, source: 'world' };
    }
    if (rollOK) {
      const c = pickWeighted(rng, pool, state, yi);
      if (c) return { card: c, source: 'world' };
    }
  }
  // 傳說
  if (uLegend < V.director.legendPerYear && !state.legendUsed) {
    const c = pickWeighted(rng, pools.legend.filter((x) => eligible(x, state, yi, world)), state, yi);
    if (c) return { card: c, source: 'legend' };
  }
  // 8. 一般事件與配角事件
  if (!rollOK) return null;
  const pool = pools.random.filter((x) => !bigBlocked(x, state, yi) && eligible(x, state, yi, world));
  if (pool.length === 0) return null;
  const R = V.director.rarity;
  const first = uRarity < R.common ? 'common' : uRarity < R.common + R.uncommon ? 'uncommon' : 'rare';
  const order = [first, ...['common', 'uncommon', 'rare'].filter((r) => r !== first)];
  for (const r of order) {
    const c = pickWeighted(rng, pool.filter((x) => x.rarity === r), state, yi);
    if (c) return { card: c, source: 'random' };
  }
  return null;
}

/** 丟掉等太久或配角已離開的鏈。 */
export function pruneChains(state, lib, yi) {
  state.delayed = state.delayed.filter((d) => {
    if (!d.eventId) return true;
    if (d.atYearIndex > yi) return true;
    const card = lib.byId[d.eventId];
    if (!card) return false;
    if (card.npc && !npcOk(state, card)) return false;
    if (usedUp(card, state)) return false;
    return yi - d.atYearIndex < V.director.chainMaxWait;
  });
}

/** 9. 灰字：依年齡階段，沒用過的優先，callback 類 ×2。rng = event 串流（續用）。 */
export function pickGray(state, lib, rng, world) {
  const stage = stageOf(state.age);
  const pool = lib.gray.filter((l) => l.stages.includes(stage) && checkConditions(l.conditions, state, null, world));
  if (pool.length === 0) return null;
  // callback 類 ×2；依生活等級寫的灰字 ×2，讓花費和文字對得起來；伴侶、兒女的句子 ×5
  const family = (c) => !!c && (c.partnerAlive === true || c.partner === true || c.kids === true);
  const w = pool.map(
    (l) =>
      ((l.kind === 'callback' ? 2 : 1) * (l.conditions && l.conditions.lifestyle ? 2 : 1) * (family(l.conditions) ? V.director.familyGrayWeight : 1)) /
      (1 + 4 * (state.grayUsed[l.id] || 0)),
  );
  const i = weightedIndex(rng, w);
  return i < 0 ? null : pool[i];
}
