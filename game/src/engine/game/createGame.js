/** 遊戲主體：createGame / nextYear / choose / getRecord / replay / relive / randomInputs。 */
import { survival } from '#domain/lifeTable.js';
import { V, clampIndex } from '../config/assumptions.js';
import { streamFor, randomInt, shuffled, hash32 } from '../core/streams.js';
import { bootstrapIndices, realReturn, stockReturn } from '../core/market.js';
import { laborInsuranceSetup, spendingFor, incomeFor, wealthScore, yearsOfRunway, lifestyleOf } from '../core/finance.js';
import { updateHealth, updateHappiness } from '../core/indices.js';
import { applyEffects, makeCtx } from '../rules/effects.js';
import { optionHints, optionHasFuture, estimateOption } from '../rules/hints.js';
import { selectDecision, pickGray, pruneChains, textFor, worldOf, worldCats, byLifestyle } from '../rules/director.js';
import { computeEnding, fillTemplate } from '../rules/ending.js';
import { FAMILY, PORTFOLIOS } from '../content/library.js';

const round1 = (x) => Math.round(x * 10) / 10 + 0; // + 0 把 −0 變成 0
const fmtMoney = (x) => {
  const v = Math.abs(x);
  return v >= 10 ? String(Math.round(v)) : String(round1(v));
};
/** JSON 來回：保證 getState() 可 JSON 序列化、−0 變 0。 */
const deepCopy = (x) => JSON.parse(JSON.stringify(x));

/**
 * 檢查並整理 inputs；不合法就丟 Error。表單（第 1 頁 v4）：
 * - 我的退休：retireAge、assets（可投資資產，萬，不含自住房）、annualSpend（預計年花費，萬，家庭支出，不含房貸、保險，跟著通膨）
 * - 我的生活：home（own 自有房 | rent 租屋 | family 和家人同住，免租）；
 *   自有房還在繳房貸：mortgageMonthly（元／月）、mortgageYears（還剩幾年）；已繳清就兩個都 0；
 *   租屋：rentMonthly（元／月，跟著通膨）；partner、kids（有／沒有）；insurancePremium（醫療或長照保險每年繳，萬；0 = 沒有）
 * - 我的投資方式：portfolio
 * 房貸和保費是固定的名目金額，在今天的錢裡每年依抽到的通膨縮水。
 * 推導欄位（引擎內部用）：age = retireAge、family（4 種）、insurance、loanMonthly、loanBalance（名目，萬）。
 * family（4 種）有給的話優先於 partner／kids。
 */
export function normalizeInputs(inp) {
  if (!inp || typeof inp !== 'object') throw new Error('inputs required');
  const errs = [];
  const num = (k, lo, hi, dflt) => {
    if ((inp[k] === undefined || inp[k] === null) && dflt !== undefined) return dflt;
    const v = Number(inp[k]);
    if (!Number.isFinite(v)) errs.push(`${k} must be a number`);
    else if (v < lo || v > hi) errs.push(`${k} must be within ${lo}..${hi}`);
    return v;
  };
  const retireAge = Math.round(num('retireAge', 40, 80));
  const home = inp.home;
  const rentMonthly = home === 'rent' ? num('rentMonthly', 0, 1e6, V.spending.defaultRentMonthly) : 0;
  const mortgageMonthly = home === 'own' ? num('mortgageMonthly', 0, 1e7, 0) : 0;
  const mortgageYears = mortgageMonthly > 0 ? Math.round(num('mortgageYears', 1, 50)) : 0;
  let partner = inp.partner;
  let kids = inp.kids;
  if (FAMILY.includes(inp.family)) {
    partner = inp.family === 'partner' || inp.family === 'partner_kids';
    kids = inp.family === 'single_kids' || inp.family === 'partner_kids';
  }
  partner = !!partner;
  kids = !!kids;
  const insurancePremium = num('insurancePremium', 0, 1e4, 0);
  const out = {
    retireAge,
    assets: num('assets', 0, 1e7),
    annualSpend: num('annualSpend', 0, 1e5),
    home,
    mortgageMonthly,
    mortgageYears,
    rentMonthly,
    partner,
    kids,
    insurancePremium,
    portfolio: inp.portfolio === undefined ? 'balanced' : inp.portfolio,
    currentYear: inp.currentYear === undefined ? 2026 : Math.round(num('currentYear', 1900, 3000)),
    ...(typeof inp.archetypeName === 'string' ? { archetype: String(inp.archetype || ''), archetypeName: inp.archetypeName } : {}),
    // 推導欄位
    age: retireAge,
    family: partner ? (kids ? 'partner_kids' : 'partner') : kids ? 'single_kids' : 'single',
    insurance: insurancePremium > 0,
    loanMonthly: mortgageMonthly,
    loanBalance: (mortgageMonthly * 12 * mortgageYears) / 10000,
  };
  if (!['own', 'rent', 'family'].includes(out.home)) errs.push('home must be own|rent|family');
  if (!PORTFOLIOS.includes(out.portfolio)) errs.push(`portfolio must be ${PORTFOLIOS.join('|')}`);
  if (errs.length) throw new Error(`invalid inputs: ${errs.join('; ')}`);
  return out;
}

/** 「幫我抽一個人生」的幾種典型人物（每個欄位在範圍內小幅隨機）。 */
export const ARCHETYPES = Object.freeze([
  { id: 'engineer', name: '提早退休的工程師', retireAge: [50, 55], assets: [1800, 3200], annualSpend: [50, 72], home: { own: 0.8, rent: 0.2 }, mortgage: [0.6, 25000, 45000, 8, 15], rent: [20000, 30000], partner: 0.75, kids: 0.6, premium: [0.8, 2, 5], portfolio: { aggressive: 0.6, balanced: 0.4 } },
  { id: 'office', name: '平凡上班族', retireAge: [60, 65], assets: [600, 1200], annualSpend: [36, 54], home: { own: 0.7, family: 0.1, rent: 0.2 }, mortgage: [0.4, 15000, 28000, 3, 10], rent: [12000, 20000], partner: 0.7, kids: 0.7, premium: [0.6, 1, 4], portfolio: { balanced: 0.6, conservative: 0.3, aggressive: 0.1 } },
  { id: 'freelancer', name: '租屋的自由工作者', retireAge: [58, 65], assets: [300, 800], annualSpend: [30, 45], home: { rent: 0.85, family: 0.15 }, mortgage: [0, 0, 0, 0, 0], rent: [12000, 22000], partner: 0.35, kids: 0.2, premium: [0.4, 1, 3], portfolio: { balanced: 0.5, aggressive: 0.3, conservative: 0.2 } },
  { id: 'worker', name: '退休金有限的勞工', retireAge: [62, 65], assets: [150, 450], annualSpend: [28, 40], home: { own: 0.5, family: 0.3, rent: 0.2 }, mortgage: [0.3, 10000, 18000, 2, 8], rent: [9000, 15000], partner: 0.6, kids: 0.7, premium: [0.3, 1, 2], portfolio: { conservative: 0.6, balanced: 0.4 } },
  { id: 'wealthy', name: '資產充裕的退休族', retireAge: [58, 63], assets: [3000, 6000], annualSpend: [72, 120], home: { own: 1 }, mortgage: [0.1, 30000, 50000, 2, 6], rent: [30000, 40000], partner: 0.85, kids: 0.8, premium: [0.9, 3, 8], portfolio: { balanced: 0.5, conservative: 0.3, aggressive: 0.2 } },
]);

function pickWeighted(r, table) {
  const entries = Object.entries(table);
  let u = r() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) {
    u -= w;
    if (u <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** 「幫我抽一個人生」：先抽一種典型人物，再在它的範圍內小幅隨機（今年退休）。 */
export function randomInputs(seed, currentYear = 2026) {
  const r = streamFor(seed, 'inputs');
  const arch = ARCHETYPES[randomInt(r, ARCHETYPES.length)];
  const between = ([lo, hi], step = 1) => lo + step * randomInt(r, Math.floor((hi - lo) / step) + 1);
  const retireAge = between(arch.retireAge);
  const assets = between(arch.assets, 10);
  const annualSpend = between(arch.annualSpend);
  const home = pickWeighted(r, arch.home);
  const [pMort, mLo, mHi, yLo, yHi] = arch.mortgage;
  const paying = home === 'own' && r() < pMort;
  const mortgageMonthly = paying ? between([mLo, mHi], 1000) : 0;
  const mortgageYears = paying ? between([yLo, yHi]) : 0;
  const rentMonthly = home === 'rent' ? between(arch.rent, 1000) : 0;
  const partner = r() < arch.partner;
  const kids = r() < arch.kids;
  const [pIns, iLo, iHi] = arch.premium;
  const insurancePremium = r() < pIns ? between([iLo * 2, iHi * 2]) / 2 : 0;
  const portfolio = pickWeighted(r, arch.portfolio);
  return { archetype: arch.id, archetypeName: arch.name, retireAge, assets, annualSpend, home, mortgageMonthly, mortgageYears, rentMonthly, partner, kids, insurancePremium, portfolio, currentYear };
}

/** 從 fromAge 起逐年擲骰（生命表），回傳死亡年齡。 */
function rollDeathAge(rng, fromAge) {
  for (let a = fromAge; a < V.life.maxAge; a++) {
    const q = 1 - survival('all', a, a + 1);
    if (rng() < q) return a;
  }
  return V.life.maxAge;
}

function emptyFlows() {
  return {
    in: { assets: 0, laborInsurance: 0, work: 0, windfall: 0, market: 0 },
    out: { living: 0, medical: 0, care: 0, kids: 0, travel: 0, scam: 0, loan: 0, other: 0, marketLoss: 0, remaining: 0 },
  };
}

/** 開局時一次決定的世界（全部由種子決定，與選擇無關）。 */
export function buildWorld(seed, inputs, library, market) {
  const preYears = inputs.retireAge - inputs.age;
  const need = Math.max(V.market.horizon, preYears + (V.life.maxAge - inputs.retireAge) + 1);
  const seq = bootstrapIndices(streamFor(seed, 'market'), market.length, need);
  const life = streamFor(seed, 'life');
  const deathAge = rollDeathAge(life, inputs.retireAge);
  const partnerDeathAge = rollDeathAge(life, inputs.retireAge);
  const npcRng = streamFor(seed, 'npc');
  const [lo, hi] = V.director.npcCount;
  const count = Math.min(library.npcs.length, lo + randomInt(npcRng, hi - lo + 1));
  const order = shuffled(npcRng, library.npcs.map((n) => n.id));
  const bgRoll = npcRng();
  const picked = order.slice(0, count);
  const npcs = library.npcs
    .filter((n) => picked.includes(n.id))
    .sort((a, b) => picked.indexOf(a.id) - picked.indexOf(b.id))
    .map((n) => {
      const o = { id: n.id, name: n.name, affinity: 0, stage: 0, left: false };
      if (n.backgrounds && n.backgrounds.length) o.background = n.backgrounds[Math.floor(bgRoll * n.backgrounds.length)];
      return o;
    });
  const meta = streamFor(seed, 'meta');
  const adj = library.codenames.adjectives[randomInt(meta, library.codenames.adjectives.length)];
  const ident = library.codenames.identities[randomInt(meta, library.codenames.identities.length)];
  const pathNo = 1 + randomInt(meta, 100);
  return { seq, preYears, deathAge, partnerDeathAge, npcs, codename: `${adj}${ident}`, pathNo };
}

function initialState(seed, inputs, library, market, world) {
  const p = V.market.portfolios[inputs.portfolio];
  const retireYear = inputs.currentYear + world.preYears;
  let assets = inputs.assets;
  const annualPayment = (inputs.loanMonthly * 12) / 10000;
  let balance = annualPayment > 0 ? inputs.loanBalance : 0;
  for (let t = 0; t < world.preYears; t++) {
    const my = market[world.seq[t]];
    assets *= 1 + realReturn(my, p.stock, p.bond, p.cash);
    balance = Math.max(0, balance - annualPayment);
  }
  assets = Math.max(0, assets);
  const li = laborInsuranceSetup(inputs);
  const flows = emptyFlows();
  flows.in.assets = assets;
  if (li.lumpSum > 0) {
    assets += li.lumpSum;
    flows.in.laborInsurance += li.lumpSum;
  }
  const rent = inputs.home === 'rent' ? (inputs.rentMonthly * 12) / 10000 : 0;
  const partner = inputs.family === 'partner' || inputs.family === 'partner_kids';
  const kids = inputs.family === 'single_kids' || inputs.family === 'partner_kids';
  const state = {
    version: 1,
    seed,
    inputs: { ...inputs },
    codename: world.codename,
    pathNo: world.pathNo,
    noticeNo: `TW-${retireYear}-${String(world.pathNo).padStart(4, '0')}`,
    retireYear,
    age: inputs.retireAge,
    calendarYear: retireYear,
    yearIndex: 0,
    phase: 'running',
    assets,
    startAssets: assets,
    annualSpend: inputs.annualSpend + rent,
    loan: { balance, annualPayment },
    nominalFactor: 1, // 房貸、保費這類固定名目金額換成今天的錢：每年除以 (1 + 抽到的通膨)
    laborInsurance: { startAge: li.startAge, annual: li.annual, monthly: li.monthly, years: li.years, lumpSum: li.lumpSum },
    extraIncome: 0,
    stockShare: p.stock,
    bondShare: p.bond,
    cashShare: p.cash,
    care: null,
    indices: { wealth: 0, health: V.health.start, happiness: V.happiness.start },
    family: { partner, kids, partnerAlive: partner },
    npcs: world.npcs.map((n) => ({ ...n })),
    flags: {},
    cooldowns: {},
    seen: {},
    grayUsed: {},
    enjoyCounts: {},
    timed: [],
    delayed: [],
    pending: null,
    log: [],
    history: [],
    decisions: [],
    legendUsed: false,
    lastDecisionYearIndex: -1,
    lastBigYearIndex: -99,
    moneyOutAge: null,
    fate: { deathAge: world.deathAge, partnerDeathAge: partner ? world.partnerDeathAge : null, cause: 'table' },
    ending: null,
    flows,
  };
  state.flows.out.remaining = assets;
  state.indices.wealth = wealthScore(state, state.age, 0);
  state.lifestyle = lifestyleOf(state); // 生活等級（只影響文字）
  return state;
}

const r3 = (x) => Math.round(x * 1000) / 1000 + 0;
/** 給機器人用的估計（畫面不要顯示）：確定效果與期望值，錢為萬。 */
function estimateForBots(o, state, age) {
  const e = estimateOption(o, state, age);
  return {
    sure: { wealth: r3(e.sure.wealth), health: r3(e.sure.health), happiness: r3(e.sure.happiness), portfolio: e.sure.portfolio },
    expected: { wealth: r3(e.expected.wealth), health: r3(e.expected.health), happiness: r3(e.expected.happiness) },
  };
}

/** 事件文字可用的佔位符：{age} {year} {stockPct} {inflationPct} {npc}。 */
/** 選項確定要花的錢（萬，只看固定金額）。 */
function optionCost(o) {
  let c = 0;
  for (const e of o.effects || []) if (e.type === 'instant' && e.target === 'assets' && e.amount < 0) c -= e.amount;
  return c;
}

/**
 * 選項看錢包：花費超過「存款 + 零用錢（一年收入的 5%）」就付不起。
 * 有兒女可以跟孩子借；沒有就不能選。全部都付不起時，最便宜的那個可以跟親友借，總有路可走。
 */
function walletCheck(state, options) {
  const pocket = V.broke.pocketShare * incomeFor(state, state.age, state.yearIndex).total;
  const room = Math.max(0, state.assets) + pocket;
  const lender = state.family.kids ? '孩子' : '親友';
  const rows = options.map((o) => {
    const cost = optionCost(o);
    const ok = cost <= 0.05 || cost <= room + 1e-9;
    return { o, cost, disabled: !ok && !state.family.kids, borrow: !ok && state.family.kids, lender };
  });
  if (rows.every((r) => r.disabled)) {
    const cheapest = rows.reduce((a, b) => (b.cost < a.cost ? b : a));
    cheapest.disabled = false;
    cheapest.borrow = true;
  }
  return rows;
}

/**
 * 健康歸零那年人生就結束（Alex 2026-12-30）。生命表抽到的死亡年齡照舊，
 * 這裡只會把它提前到今年，並記下原因：health（健康耗盡）或 table（壽命）。
 */
function healthEnds(state, age, at = state) {
  if (state.indices.health > 0.5 || age >= state.fate.deathAge) return false;
  state.fate.tableDeathAge = state.fate.tableDeathAge ?? state.fate.deathAge;
  state.fate.deathAge = age;
  state.fate.cause = 'health';
  logEntry(state, { kind: 'system', text: `${age} 歲這一年，身體撐不住了。健康用完的那一年，人生也走到了終點。`, marker: 'healthOut' }, at);
  return true;
}

function runwayText(y) {
  if (y < 1) return '不到 1';
  return String(Math.round(y));
}

function textVars(state, card, wld) {
  const n = card.npc ? state.npcs.find((x) => x.id === card.npc) : null;
  return {
    age: state.age,
    year: state.calendarYear,
    stockPct: wld ? Math.round(Math.abs(wld.stock) * 100) : undefined,
    // 你的資產今年因為市場變了多少（萬、%），和紀錄、資產線用同一個數字
    marketWan: state.yearMarketGain !== undefined ? Math.round(Math.abs(state.yearMarketGain)).toLocaleString('en-US') : undefined,
    portfolioPct: wld && wld.portfolio !== null ? Math.round(Math.abs(wld.portfolio) * 100) : undefined,
    inflationPct: wld ? Math.round(wld.inflation * 1000) / 10 : undefined,
    npc: n ? n.name : undefined,
    // 跟錢有關的事件寫出真的數字：存款幾萬、照現在花法還能撐幾年（和財富指數同一套算法）
    assets: Math.round(Math.max(0, state.assets)).toLocaleString('en-US'),
    runway: runwayText(yearsOfRunway(state, state.age + 1, state.yearIndex + 1)),
  };
}

function logEntry(state, fields, at = state) {
  const e = {
    yearIndex: at.yearIndex,
    age: at.age,
    calendarYear: at.calendarYear,
    kind: fields.kind,
    text: fields.text,
    deltas: fields.deltas || { wealth: 0, health: 0, happiness: 0 },
  };
  for (const k of ['severity', 'rarity', 'eventId', 'title', 'resultText', 'sureText', 'sureDeltas', 'sureMoney', 'sureLater', 'choice', 'dice', 'marker', 'money']) {
    if (fields[k] !== undefined && fields[k] !== null) e[k] = fields[k];
  }
  state.log.push(e);
  return e;
}

/** 一邊擲骰效果的粗略分數：幸福、健康點數；財富 1 萬 = 0.5 點；比例 1% = 1 點；延後效果照算。 */
function sideScore(effects = []) {
  let v = 0;
  for (const e of effects || []) {
    if (e.type === 'delayed' || e.type === 'schedule') v += sideScore(e.effects);
    else if (e.type === 'npc') v += 3 * (e.affinity || 0);
    else if (e.target === 'happiness' || e.target === 'health') v += (e.amount || 0) * (e.years || 1);
    else if (e.target === 'assets') v += 0.5 * (e.amount || 0) * (e.years || 1);
    else if (e.target === 'assetsPct') v += 100 * (e.amount || 0);
  }
  return v;
}
/** 擲到的這一邊比另一邊好（true）、差（false），差不多就是 null。 */
export function diceLuck(dice, success) {
  const a = sideScore(dice.success?.effects);
  const b = sideScore(dice.fail?.effects);
  if (Math.abs(a - b) < 0.5) return null;
  return success ? a > b : b > a;
}
/**
 * 確定效果裡「之後幾年才看得到」的部分，算成每年的金額（萬），結果卡寫「每年少花 4 萬，連 3 年」。
 * 只是說明，數字用選的那一刻的年花費估。
 */
export function laterEffects(effects = [], state) {
  const out = [];
  for (const e of effects || []) {
    if (e.type === 'timed' && e.target === 'annualSpendPct') out.push({ kind: 'spend', perYear: round1(e.amount * state.annualSpend), years: e.years });
    else if (e.type === 'timed' && e.target === 'extraIncome') out.push({ kind: 'income', perYear: round1(e.amount), years: e.years });
    else if (e.type === 'ongoing' && e.target === 'annualSpendPct') out.push({ kind: 'spend', perYear: round1(e.amount * state.annualSpend), years: null });
    else if (e.type === 'ongoing' && e.target === 'annualSpend') out.push({ kind: 'spend', perYear: round1(e.amount), years: null });
    else if (e.type === 'ongoing' && e.target === 'extraIncome') out.push({ kind: 'income', perYear: round1(e.amount), years: null });
    else if (e.type === 'timed' && (e.target === 'healthPerYear' || e.target === 'happinessPerYear')) out.push({ kind: e.target === 'healthPerYear' ? 'health' : 'happiness', perYear: e.amount, years: e.years });
    else if (e.type === 'timed' && e.target === 'healthDecayMult') out.push({ kind: 'healthDecay', perYear: e.amount, years: e.years });
    else if (e.type === 'delayed' || e.type === 'schedule') out.push({ kind: 'later', years: e.years || 1 });
    else if (e.type === 'portfolio') out.push({ kind: 'portfolio', stockShare: e.stockShare ?? null });
  }
  return out;
}

function hasDelayed(effects = []) {
  return (effects || []).some((e) => e.type === 'delayed' || e.type === 'schedule');
}
const snap = (s) => ({ wealth: s.indices.wealth, health: s.indices.health, happiness: s.indices.happiness });
const diff = (a, b) => ({ wealth: b.wealth - a.wealth + 0, health: b.health - a.health + 0, happiness: b.happiness - a.happiness + 0 });

function callbackText(lib, cb, delta) {
  const t = (lib.story && lib.story.callbacks) || {};
  const n = fmtMoney(delta);
  const reduced = cb.to.stockShare < cb.from.stockShare;
  if (reduced) {
    return delta < 0
      ? (t.missedRebound || '你錯過了反彈：如果沒換，今年資產會多 {n} 萬。').replace('{n}', n)
      : (t.avoidedDrop || '你躲過了下跌：換了之後，今年少虧 {n} 萬。').replace('{n}', n);
  }
  return delta >= 0
    ? (t.boughtRight || '加碼押對了：今年因此多賺 {n} 萬。').replace('{n}', n)
    : (t.boughtWrong || '加碼之後市場不給面子：今年因此少了 {n} 萬。').replace('{n}', n);
}

/**
 * @param {{inputs, seed:number, library, market}} opts
 */
export function createGame({ inputs, seed, library, market }) {
  if (!library || !library.pools) throw new Error('createGame: library must come from loadLibrary()');
  if (!Array.isArray(market) || market.length === 0) throw new Error('createGame: market must come from prepareMarket()');
  const seedN = Math.floor(Number(seed)) >>> 0;
  const inp = normalizeInputs(inputs);
  const world = buildWorld(seedN, inp, library, market);
  let state = initialState(seedN, inp, library, market, world);

  function finish() {
    state.ending = computeEnding(state, library);
    state.phase = 'over';
    state.pending = null;
  }

  function setPending(sel, wld) {
    const { card, source } = sel;
    const yi = state.yearIndex;
    state.seen[card.id] = (state.seen[card.id] || 0) + 1;
    const cd = card.trigger === 'mandatory' ? Math.max(card.cooldown, V.director.mandatoryRepeat) : card.cooldown;
    if (cd > 0) state.cooldowns[card.id] = yi + cd;
    if (sel.chainEntry) state.delayed = state.delayed.filter((d) => d !== sel.chainEntry);
    if (card.rarity === 'legend' || source === 'legend') state.legendUsed = true;
    if (card.tags.includes('money_low')) state.flags._money_low = true;
    if (card.tags.includes('partner_loss')) delete state.flags._partner_loss_pending;
    state.lastDecisionYearIndex = yi;
    if (card.severity === 'big') state.lastBigYearIndex = yi;
    if (card.npc) {
      const n = state.npcs.find((x) => x.id === card.npc);
      if (n) n.stage += 1;
    }
    let marker = null;
    if (card.rarity === 'legend') marker = 'legend';
    else if (card.trigger === 'world' && wld.crash && worldCats(card).has('crash')) marker = 'crash';
    else if (card.trigger === 'world' && wld.boom && worldCats(card).has('boom')) marker = 'boom';
    // 第二次以後出現：用 textAgain，並標出上次選了什麼（Alex 2026-12-30）
    const prev = [...state.log].reverse().find((l) => l.kind === 'decision' && l.eventId === card.id);
    const last = prev && prev.choice ? { optionId: prev.choice.optionId, label: prev.choice.label.replace(/（上次選的）|（錢不夠，跟.+借）/g, '') } : null;
    const again = !!(last && card.textAgain);
    state.pending = {
      eventId: card.id,
      severity: card.severity,
      rarity: card.rarity,
      trigger: card.trigger,
      source,
      title: card.title,
      text: fillTemplate(again ? card.textAgain : textFor(byLifestyle(card, 'text', state), state.age), { ...textVars(state, card, wld), lastChoice: last ? last.label : '' }),
      lifestyle: state.lifestyle,
      ...(card.npc ? { npc: card.npc } : {}),
      ...(marker ? { marker } : {}),
      yearIndex: yi,
      age: state.age,
      calendarYear: state.calendarYear,
      options: walletCheck(state, card.options).map(({ o, cost, disabled, borrow, lender }) => ({
        id: o.id,
        label: byLifestyle(o, 'label', state) + (last && last.optionId === o.id ? '（上次選的）' : '') + (borrow ? `（錢不夠，跟${lender}借）` : ''),
        cost,
        ...(disabled ? { disabled: true } : {}),
        ...(borrow ? { borrow: true } : {}),
        hints: optionHints(o, state, state.age),
        future: optionHasFuture(o, state, state.age),
        estimate: estimateForBots(o, state, state.age),
      })),
    };
    state.phase = 'decision';
  }

  function nextYearInternal() {
    if (state.phase === 'over') return;
    if (state.phase === 'decision') throw new Error('pending decision');
    const yi = state.yearIndex;
    const age = state.age;
    const my = market[world.seq[world.preYears + yi]];
    const r = realReturn(my, state.stockShare, state.bondShare, state.cashShare);
    const stock = stockReturn(my);
    const wld = worldOf(stock, my.inflation, r);

    // 1. 市場與現金流
    const before = snap(state);
    const startAssets = state.assets;
    const inc = incomeFor(state, age, yi);
    state.lifestyle = lifestyleOf(state);
    const sp = spendingFor(state, age, yi);
    let scale = 1;
    // 上一年選項花費超過存款、從零用錢挪的部分，今年要從生活費裡省下來
    const carried = state.pocketShort || 0;
    state.pocketShort = 0;
    const available = state.assets + inc.total;
    const carriedPaid = Math.min(carried, Math.max(0, available));
    const base = available - sp.total - carriedPaid;
    let moneyOutNow = false;
    let assetsBase;
    const gap = Math.max(0, -base) + (carried - carriedPaid);
    state.flows.out.other += carriedPaid;
    state.yearMarketGain = 0;
    if (base < 0) {
      scale = sp.total > 0 ? Math.max(0, available - carriedPaid) / sp.total : 0;
      state.assets = 0;
      assetsBase = 0;
      if (state.moneyOutAge === null) {
        state.moneyOutAge = age;
        moneyOutNow = true;
      }
    } else {
      assetsBase = base;
      const gain = base * r;
      state.yearMarketGain = gain;
      state.assets = Math.max(0, base + gain);
      // 市場損益：淨值為正記在 in.market，為負記在 out.marketLoss（桑基圖兩邊加總相等）
      const net = state.flows.in.market - state.flows.out.marketLoss + gain;
      state.flows.in.market = Math.max(0, net);
      state.flows.out.marketLoss = Math.max(0, -net);
    }
    // 今年錢在付完支出後就用完了：市場漲跌跟你的錢無關，股市大跌、狂潮的決定不會出
    if (!(assetsBase > 0)) wld.portfolio = null;
    const f = state.flows;
    f.in.laborInsurance += inc.labor;
    f.in.work += inc.work;
    f.out.living += sp.living * scale;
    f.out.medical += sp.medical * scale;
    f.out.care += sp.care * scale;
    f.out.loan += sp.loan * scale;
    // 錢不夠：少花的部分照實記，幸福跟著掉；醫療和長照沒付的部分，健康掉得更快
    state.yearNeed = sp.total;
    if (gap > 0.05 && sp.total > 0) {
      const gapRatio = Math.min(1, gap / sp.total);
      const careNeed = sp.medical + sp.care;
      const careGap = careNeed > 0 ? Math.min(1, (careNeed * (1 - scale)) / careNeed) : 0;
      const b0 = snap(state);
      state.indices.happiness = clampIndex(state.indices.happiness - V.broke.happinessAtFullGap * gapRatio);
      state.indices.health = clampIndex(state.indices.health - V.broke.healthAtFullCareGap * careGap);
      state.yearGap = gap;
      state.yearGapDeltas = diff(b0, snap(state));
    } else {
      state.yearGap = 0;
      state.yearGapDeltas = null;
    }
    // 欠家人的錢：有存款時慢慢還
    let repaid = 0;
    if ((state.familyDebt || 0) > 0 && state.assets > 0) {
      const pay = Math.min(state.familyDebt, state.assets * V.broke.repayShare);
      state.assets -= pay;
      state.familyDebt -= pay;
      state.flows.out.other += pay;
      repaid = pay;
      if (state.familyDebt <= 0.05) {
        state.familyDebt = 0;
        logEntry(state, { kind: 'system', text: '跟孩子借的錢還清了。孩子說不用還，你還是還了。', marker: 'debtPaid' });
      }
    }
    const hadLoan = state.loan.balance > 0;
    state.loan.balance = Math.max(0, state.loan.balance - sp.loanNominal);
    if (hadLoan && state.loan.balance <= 1e-9) {
      state.loan.balance = 0;
      logEntry(state, { kind: 'system', text: `${age} 歲，房貸繳完了。之後每個月少一筆固定支出。`, marker: 'loanDone' });
    }
    state.nominalFactor = state.nominalFactor / (1 + my.inflation);
    if (state.laborInsurance.annual > 0 && age === state.laborInsurance.startAge) {
      logEntry(state, {
        kind: 'system',
        text: `勞保年金第一次入帳：每月約 ${String(state.laborInsurance.monthly).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} 元。`,
        marker: 'labor',
      });
    }
    if (moneyOutNow) {
      logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子，不夠的部分只能省下來，幸福和健康都會受影響。', marker: 'moneyOut' });
    }
    // 換股比的回呼
    for (const d of state.delayed) {
      if (d.callback && d.atYearIndex === yi && d.callback.kind === 'portfolio') {
        const rFrom = realReturn(my, d.callback.from.stockShare, d.callback.from.bondShare, d.callback.from.cashShare);
        const rTo = realReturn(my, d.callback.to.stockShare, d.callback.to.bondShare, d.callback.to.cashShare);
        const delta = (rTo - rFrom) * assetsBase;
        logEntry(state, { kind: 'system', text: callbackText(library, d.callback, delta), eventId: d.sourceId || undefined });
      }
    }
    state.delayed = state.delayed.filter((d) => !(d.callback && d.atYearIndex <= yi));

    // 2–3. 健康與幸福
    updateHealth(state, streamFor(state.seed, 'health', yi), age, yi);
    updateHappiness(state, yi);

    // 伴侶
    if (state.family.partner && state.family.partnerAlive && state.fate.partnerDeathAge !== null && age >= state.fate.partnerDeathAge) {
      state.family.partnerAlive = false;
      state.flags.partner_passed = true;
      if (library.pools.partnerLoss.length) state.flags._partner_loss_pending = true;
      else {
        const b = snap(state);
        state.indices.happiness = clampIndex(state.indices.happiness + V.happiness.partnerLoss);
        logEntry(state, { kind: 'system', text: '這一年，老伴先走了一步。', deltas: diff(b, snap(state)) });
      }
    }

    // 6a. 到期的延遲效果
    const dueEffects = state.delayed.filter((d) => d.effects && d.atYearIndex <= yi);
    if (dueEffects.length) {
      state.delayed = state.delayed.filter((d) => !(d.effects && d.atYearIndex <= yi));
      for (const d of dueEffects) {
        const card = d.sourceId ? library.byId[d.sourceId] || null : null;
        const b = snap(state);
        const ctx = makeCtx(card, yi, age, 1);
        applyEffects(state, d.effects, ctx);
        state.indices.wealth = wealthScore(state, age + 1, yi + 1);
        const text = ctx.notes.length ? ctx.notes.join(' ') : card ? `「${card.title}」的後續。` : '過去的決定有了後續。';
        logEntry(state, {
          kind: 'system',
          text,
          eventId: card ? card.id : undefined,
          deltas: diff(b, snap(state)),
          money: ctx.money ? round1(ctx.money) : undefined,
        });
        if (ctx.moneyOutNow) logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子，不夠的部分只能省下來，幸福和健康都會受影響。', marker: 'moneyOut' });
      }
    }

    // 4. 財富重算
    state.indices.wealth = wealthScore(state, age + 1, yi + 1);

    // 5–8. 導演
    pruneChains(state, library, yi);
    const erng = streamFor(state.seed, 'event', yi);
    const sel = selectDecision(state, library, yi, wld, erng);
    if (sel) setPending(sel, wld);
    const worldDecision = sel && sel.card.trigger === 'world';
    if (!worldDecision && (wld.crash || wld.boom || wld.inflationHigh)) {
      const pct = Math.round(stock * 100);
      // 錢用完以後手上沒有股票，股市的漲跌只是新聞（Alex 2026-12-30 回報）
      const broke = state.assets <= 0;
      // 新聞寫股市的漲跌，也寫你的資產因為市場實際變了多少，兩個數字都是引擎當年用的
      const g = state.yearMarketGain || 0;
      const mine = Math.abs(g) < 0.5 ? '你的資產幾乎沒受影響。' : g < 0 ? `你的資產因為市場少了大約 ${Math.round(-g).toLocaleString('en-US')} 萬。` : `你的資產因為市場反而多了大約 ${Math.round(g).toLocaleString('en-US')} 萬。`;
      const text = wld.crash
        ? broke ? `股市跌了 ${-pct}%。你手上已經沒有股票，這次跌的不是你的錢。` : `股市跌了 ${-pct}%。${mine}`
        : wld.boom
          ? broke ? `股市漲了 ${pct}%，連菜市場都在聊股票。你手上已經沒有股票，只能聽聽。` : `股市漲了 ${pct}%，連菜市場都在聊股票。${mine}`
          : `通膨 ${Math.round(my.inflation * 100)}%，便當又漲價了。`;
      logEntry(state, { kind: 'world', text, marker: broke ? undefined : wld.crash ? 'crash' : wld.boom ? 'boom' : undefined });
    }
    // 9. 灰字
    if (!sel) {
      const g = pickGray(state, library, erng, wld);
      if (g) {
        const b = snap(state);
        if (g.delta) {
          if (g.delta.happiness) state.indices.happiness = clampIndex(state.indices.happiness + g.delta.happiness);
          if (g.delta.health) state.indices.health = clampIndex(state.indices.health + g.delta.health);
        }
        state.grayUsed[g.id] = (state.grayUsed[g.id] || 0) + 1;
        logEntry(state, { kind: 'gray', severity: 'gray', text: g.text, deltas: diff(b, snap(state)), eventId: g.id });
      }
    }
    // 過期的限時效果
    state.timed = state.timed.filter((t) => t.untilYearIndex > yi);

    // 10. history
    const after = snap(state);
    state.history.push({
      yearIndex: yi,
      age,
      calendarYear: state.calendarYear,
      assets: state.assets,
      wealth: after.wealth,
      health: after.health,
      happiness: after.happiness,
      // 年初的數字：事件拍顯示這些，結算拍從這裡滾到年底（Alex 2026-12-30）
      start: { assets: startAssets, wealth: before.wealth, health: before.health, happiness: before.happiness },
      realReturn: r,
      stockReturn: stock,
      inflation: my.inflation,
      marketYear: my.year,
      income: inc.total,
      spending: sp.total * scale,
      marketGain: state.yearMarketGain || 0,
      need: state.yearNeed ?? sp.total,
      gap: state.yearGap || 0,
      gapDeltas: state.yearGapDeltas || null,
      carriedPaid,
      repaid,
      living: sp.living * scale,
      lifestyle: state.lifestyle,
      deltas: diff(before, after),
    });
    state.flows.out.remaining = state.assets;
    healthEnds(state, age);
    if (age >= state.fate.deathAge) {
      if (state.phase !== 'decision') finish();
      return; // 死亡那年不再往下一年走（有待決定就等選完再結算）
    }
    // 然後 age+1、calendarYear+1、yearIndex+1（待決定的 pending 帶著它自己的 yearIndex / age）
    state.age += 1;
    state.yearIndex += 1;
    state.calendarYear += 1;
  }

  function chooseInternal(optionId) {
    if (state.phase !== 'decision' || !state.pending) throw new Error('no pending decision');
    const card = library.byId[state.pending.eventId];
    const opt = card.options.find((o) => o.id === optionId);
    if (!opt) throw new Error(`unknown option "${optionId}" for event "${card.id}"`);
    const p = state.pending;
    const pOpt = (p.options || []).find((o) => o.id === optionId);
    if (pOpt && pOpt.disabled) throw new Error(`option "${optionId}" for event "${card.id}" is not affordable`);
    const yi = p.yearIndex;
    const age = p.age;
    const at = { yearIndex: yi, age, calendarYear: p.calendarYear };
    const b = snap(state);
    const enjoyFactor = card.enjoyTag ? Math.pow(V.happiness.enjoyDecay, state.enjoyCounts[card.enjoyTag] || 0) : 1;
    const ctx = makeCtx(card, yi, age, enjoyFactor);
    ctx.borrow = !!(pOpt && pOpt.borrow);
    applyEffects(state, opt.effects, ctx);
    if (ctx.borrowed > 0.05) {
      state.indices.happiness = clampIndex(state.indices.happiness + V.broke.borrowHappiness);
      ctx.notes.push(`錢不夠，跟${state.family.kids ? '孩子' : '親友'}借了 ${fmtMoney(-ctx.borrowed)} 萬。`);
    } else if (ctx.pocket > 0.05) {
      ctx.notes.push(`存款不夠，其中 ${fmtMoney(-ctx.pocket)} 萬要從明年的生活費裡省下來。`);
    }
    // 確定效果和擲骰效果分開記，畫面才能分兩行講清楚（Alex 2026-12-30：看不懂擲骰有沒有作用）
    const sureMoney = ctx.money;
    const sureNotes = ctx.notes.length;
    const sureLater = laterEffects(opt.effects, state);
    const mid = { ...snap(state), wealth: wealthScore(state, age + 1, yi + 1) };
    let dice = null;
    if (opt.dice) {
      const u = streamFor(state.seed, 'dice', yi)();
      const success = u < opt.dice.p;
      const roll = Math.min(100, Math.floor(u * 100) + 1); // d100：1..p×100 是 success 那一邊
      const side = success ? opt.dice.success : opt.dice.fail;
      if (side) applyEffects(state, side.effects, ctx);
      dice = {
        p: opt.dice.p,
        success,
        roll,
        stake: opt.dice.stake || null,
        lucky: diceLuck(opt.dice, success),
        text: side?.text || null,
        later: hasDelayed(side?.effects),
      };
    }
    if (card.enjoyTag && ctx.happyGain) state.enjoyCounts[card.enjoyTag] = (state.enjoyCounts[card.enjoyTag] || 0) + 1;
    state.indices.wealth = wealthScore(state, age + 1, yi + 1);
    const end = snap(state);
    const deltas = diff(b, end);
    const sureDeltas = diff(b, mid);
    const moneyText = (m) => (m < -0.05 ? `（花了 ${fmtMoney(m)} 萬）` : m > 0.05 ? `（多了 ${fmtMoney(m)} 萬）` : '');
    const sureWords = [byLifestyle(opt, 'resultText', state), ...ctx.notes.slice(0, sureNotes)].filter(Boolean);
    const sureParts = [...sureWords, moneyText(sureMoney)].filter(Boolean);
    if (dice) {
      dice.deltas = diff(mid, end);
      dice.money = round1(ctx.money - sureMoney);
      dice.notes = ctx.notes.slice(sureNotes);
      dice.moneyText = moneyText(ctx.money - sureMoney);
    }
    const parts = dice ? [...sureParts.filter((x) => x !== moneyText(sureMoney)), dice.text, ...dice.notes, moneyText(ctx.money)].filter(Boolean) : sureParts;
    logEntry(state, {
      kind: 'decision',
      severity: p.severity,
      rarity: p.rarity,
      eventId: p.eventId,
      title: p.title,
      text: p.text,
      resultText: parts.join(' '),
      sureText: sureWords.join(' '),
      sureMoney: round1(sureMoney),
      sureDeltas,
      sureLater,
      choice: { optionId: opt.id, label: byLifestyle(opt, 'label', state) },
      dice,
      deltas,
      marker: ctx.marker || p.marker || null,
      money: round1(ctx.money),
    }, at);
    if (ctx.moneyOutNow) logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子，不夠的部分只能省下來，幸福和健康都會受影響。', marker: 'moneyOut' }, at);
    state.decisions.push({ yearIndex: yi, age, eventId: p.eventId, optionId: opt.id, severity: p.severity, dice });
    const last = state.history[state.history.length - 1];
    if (last && last.yearIndex === yi) {
      const now = snap(state);
      last.assets = state.assets;
      last.wealth = now.wealth;
      last.health = now.health;
      last.happiness = now.happiness;
      last.deltas = {
        wealth: last.deltas.wealth + deltas.wealth,
        health: last.deltas.health + deltas.health,
        happiness: last.deltas.happiness + deltas.happiness,
      };
    }
    state.flows.out.remaining = state.assets;
    state.pending = null;
    state.phase = 'running';
    healthEnds(state, age, at);
    if (age >= state.fate.deathAge) finish();
  }

  const game = {
    library,
    market,
    seed: seedN,
    inputs: inp,
    getState: () => deepCopy(state),
    nextYear() {
      nextYearInternal();
      return deepCopy(state);
    },
    choose(optionId) {
      chooseInternal(optionId);
      return deepCopy(state);
    },
    isOver: () => state.phase === 'over',
    getRecord: () => ({
      seed: seedN,
      inputs: { ...inp },
      choices: state.decisions.map((d) => ({ yearIndex: d.yearIndex, eventId: d.eventId, optionId: d.optionId })),
      years: state.history.length,
    }),
    /** 內部：不複製的狀態（機器人與批次模擬用，請勿修改）。 */
    _peek: () => state,
    _step: nextYearInternal,
    _choose: chooseInternal,
    /** 內部：世界的市場年份序列（第 k 個退休年用 market[_world.seq[_world.preYears + k]]）。 */
    _world: world,
  };
  return game;
}

/**
 * 依紀錄重播。紀錄的事件和這局對不上就丟 Error。
 * record.years（選填）：重播到第幾年為止；沒有就一路重播到結局（途中缺選擇會丟錯）。
 */
export function replay(record, { library, market }) {
  const game = createGame({ inputs: record.inputs, seed: record.seed, library, market });
  const choices = record.choices || [];
  let k = 0;
  const target = Number.isInteger(record.years) ? record.years : Infinity;
  for (let guard = 0; guard < 500; guard++) {
    const s = game._peek();
    if (s.phase === 'over') break;
    if (s.phase === 'decision') {
      const c = choices[k];
      if (!c) {
        if (s.history.length >= target) break;
        throw new Error(`replay: record has no choice for year ${s.pending.yearIndex} (event "${s.pending.eventId}")`);
      }
      if (c.yearIndex !== s.pending.yearIndex || c.eventId !== s.pending.eventId) {
        throw new Error(`replay: record expects "${c.eventId}" in year ${c.yearIndex}, game has "${s.pending.eventId}" in year ${s.pending.yearIndex}`);
      }
      game._choose(c.optionId);
      k += 1;
      continue;
    }
    if (s.history.length >= target) break;
    game._step();
  }
  if (k < choices.length) throw new Error(`replay: ${choices.length - k} recorded choices were not used`);
  return game;
}

/** 同種子、同 inputs，新局。 */
export function relive(game) {
  return createGame({ inputs: game.inputs, seed: game.seed, library: game.library, market: game.market });
}

export { hash32 };
