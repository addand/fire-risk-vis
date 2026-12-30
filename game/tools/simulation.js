/**
 * 退休人生模擬器的批次模擬工具：讀資料、跑一局並檢查不變量、跑一批、比較機器人、重播紀錄。
 * game/sim.js（命令列）和 tests/game/*.test.js 都用這一份，測試和 CLI 用的是同一套不變量。
 * 不開瀏覽器，直接用 game/src/engine/index.js 的引擎 API。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_INPUTS as ENGINE_DEFAULT_INPUTS } from '../src/engine/config/defaults.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');

export const ENDING_TYPES = ['full', 'poor_happy', 'rich_quiet', 'memories', 'laughing', 'long_road', 'kept_money', 'impermanence', 'dependent'];
export const MAIN_BOTS = ['random', 'frugal', 'enjoy'];
export const INDEX_NAMES = ['wealth', 'health', 'happiness'];
export const MAX_AGE = 110;

/** 一組固定的典型起始條件（--inputs default）：引擎的 DEFAULT_INPUTS，年份固定 2026。 */
export const DEFAULT_INPUTS = Object.freeze({ ...ENGINE_DEFAULT_INPUTS, currentYear: 2026 });

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/**
 * 讀資料檔、載入引擎、建 library 和 market。
 * @returns {Promise<{engine, raw: {events, gray, codenames, story}, library, market, marketJson, cards: Map}>}
 */
export async function loadAll(root = ROOT) {
  const dataDir = path.join(root, 'game', 'data');
  const raw = {
    events: readJson(path.join(dataDir, 'events.json')),
    gray: readJson(path.join(dataDir, 'gray.json')),
    codenames: readJson(path.join(dataDir, 'codenames.json')),
    story: readJson(path.join(dataDir, 'story.json')),
  };
  const marketJson = readJson(path.join(root, 'public', 'data', 'tw_investor_annual.json'));
  const engine = await import(pathToFileURL(path.join(root, 'game', 'src', 'engine', 'index.js')).href);
  const library = engine.loadLibrary(structuredClone(raw));
  const market = engine.prepareMarket(marketJson);
  const cards = new Map((raw.events.events || []).map((c) => [c.id, c]));
  return { engine, raw, library, market, marketJson, cards };
}

// ---------------------------------------------------------------------------
// 一局：逐步跑，邊跑邊檢查不變量
// ---------------------------------------------------------------------------

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const hasKids = (family) => family === 'single_kids' || family === 'partner_kids';
const hasPartner = (family) => family === 'partner' || family === 'partner_kids';

/** 這張卡是「自己兒女」的事件嗎？（需要 conditions.kids，或標了 kids 標籤） */
export function isOwnKidsCard(card) {
  return !!card && (card.conditions?.kids === true || (card.tags || []).includes('kids'));
}
/** 這張卡是金婚嗎？ */
export function isGoldenAnniversaryCard(card) {
  return !!card && (/golden/i.test(card.id) || /金婚/.test(card.title || ''));
}

/**
 * 依 bot 跑完一局，每一步都檢查不變量。
 * @returns {{ state, record, errors: string[], steps, pendings: object[] }}
 */
export function playGame({ engine, library, market, cards, seed, inputs, bot = 'random', maxSteps = 600 }) {
  const errors = [];
  const botFn = typeof bot === 'function' ? bot : engine.BOTS[bot];
  if (typeof botFn !== 'function') throw new Error(`unknown bot ${bot}`);
  const game = engine.createGame({ inputs: structuredClone(inputs), seed, library, market });
  let state = game.getState();
  const leftNpcs = new Set();
  const seenOnce = new Map();
  const pendings = [];
  let legendCount = 0;
  let steps = 0;
  let pendingChecked = false;

  const err = (msg) => { if (errors.length < 20) errors.push(`[yearIndex ${state.yearIndex}, age ${state.age}] ${msg}`); };

  const checkState = (s) => {
    for (const k of INDEX_NAMES) {
      const v = s.indices?.[k];
      if (!isNum(v) || v < 0 || v > 100) err(`indices.${k} out of range: ${v}`);
    }
    if (!isNum(s.assets) || s.assets < -1e-9) err(`assets invalid: ${s.assets}`);
    for (const n of s.npcs || []) if (n.left) leftNpcs.add(n.id);
  };

  const checkPending = (s) => {
    const p = s.pending;
    if (!p) return;
    if (pendingChecked) return;
    pendingChecked = true;
    pendings.push({ yearIndex: s.yearIndex, age: s.age, eventId: p.eventId, severity: p.severity, rarity: p.rarity });
    const card = cards?.get(p.eventId);
    if (cards && !card) err(`pending event ${p.eventId} not in events.json`);
    if (!Array.isArray(p.options) || p.options.length < 2) err(`pending ${p.eventId} has <2 options`);
    const expectN = p.lifeline ? 4 : p.severity === 'small' ? 2 : 3;
    if (Array.isArray(p.options) && p.options.length !== expectN) err(`pending ${p.eventId} (${p.severity}) has ${p.options.length} options, expected ${expectN}`);
    for (const o of p.options || []) {
      for (const h of o.hints || []) {
        if (!INDEX_NAMES.includes(h.index) || !['sure', 'dice'].includes(h.kind) || ![1, 2, 3].includes(h.size)) {
          err(`pending ${p.eventId} option ${o.id} bad hint ${JSON.stringify(h)}`);
        }
      }
    }
    if (p.rarity === 'legend') legendCount++;
    if (p.npc) {
      if (leftNpcs.has(p.npc)) err(`NPC ${p.npc} left but reappeared in ${p.eventId}`);
      if (!(s.npcs || []).some((n) => n.id === p.npc)) err(`NPC ${p.npc} not drawn this game but appeared in ${p.eventId}`);
    }
    if (card) {
      // 財務狀態分層：觸發的當下真的在那一層（Alex 2026-12-30：還有 275 萬就跳資產見底）
      const line = engine.depletedLine(s);
      if (card.tags.includes('money_low') && !(s.assets > line && s.indices.wealth < 20)) err(`money_low ${card.id} with assets ${s.assets.toFixed(1)} (half-year line ${line.toFixed(1)}), wealth ${s.indices.wealth.toFixed(1)}`);
      if (card.tags.includes('depleted') && !(s.assets > 0.5 && s.assets <= line + 1e-9)) err(`depleted ${card.id} with assets ${s.assets.toFixed(1)} (half-year line ${line.toFixed(1)})`);
      if (card.tags.includes('safety') && !(s.assets <= 1 && engine.inDeficit(s))) err(`safety ${card.id} with assets ${s.assets.toFixed(1)}, deficit ${engine.inDeficit(s)}`);
      // 求生模式：救命索只在連基本開銷都要借、而且還有路可走的那年出現；走不了的路一定停用
      if (card.tags.includes('lifeline')) {
        if (!(s.assets <= 1 && engine.inDeficit(s))) err(`lifeline without being broke and in deficit (assets ${s.assets}, gap ${s.yearGap}, borrowed ${s.yearBorrowed})`);
        if (!(p.options || []).some((o) => !o.disabled)) err('lifeline with no open path');
        const at = { ...s, age: p.age };
        for (const o of p.options || []) {
          const lock = engine.pathLock(at, o.path);
          if (!!lock !== !!o.locked) err(`lifeline ${o.id} lock mismatch: engine ${lock}, pending ${o.locked}`);
          if (o.locked && !o.disabled) err(`lifeline ${o.id} locked but not disabled`);
        }
      }
      // 付得起檢查（路線 A）：能選的選項付得起，或花費在 1 萬以內；付不起的鎖住帶吐槽；不會改成借錢、也不用留後路
      const room = p.wallet ? p.wallet.room : Infinity;
      const free = engine.V.broke.freeExit;
      for (const o of p.options || []) {
        const need = o.need ?? o.cost ?? 0;
        if (!o.disabled && need > room + 0.1 && need > free + 1e-9) err(`option ${card.id}/${o.id} needs ${need} but wallet ${room}`);
        if (o.disabled && !o.locked && !o.lockText) err(`option ${card.id}/${o.id} locked without a lock text`);
        if (o.borrow) err(`option ${card.id}/${o.id} turned into borrowing`);
        if (o.fallback) err(`card ${card.id} had no affordable exit (fallback used for ${o.id})`);
      }
      if (!(p.options || []).some((o) => !o.disabled)) err(`card ${card.id} has no choosable option`);
      if (card.npc && leftNpcs.has(card.npc)) err(`NPC ${card.npc} left but reappeared in ${card.id}`);
      if (card.once) {
        seenOnce.set(card.id, (seenOnce.get(card.id) || 0) + 1);
        if (seenOnce.get(card.id) > 1) err(`once event ${card.id} fired twice`);
      }
      if (isOwnKidsCard(card) && !hasKids(s.inputs.family)) err(`own-kids event ${card.id} without kids (family=${s.inputs.family})`);
      if (isGoldenAnniversaryCard(card) && !hasPartner(s.inputs.family)) err(`golden anniversary ${card.id} without partner`);
      const c = card.conditions || {};
      if (c.partner === true && !hasPartner(s.inputs.family)) err(`partner event ${card.id} without partner`);
      if (c.kids === false && hasKids(s.inputs.family)) err(`no-kids event ${card.id} with kids`);
      if (c.partnerAlive === true && s.family && s.family.partnerAlive === false) err(`partnerAlive event ${card.id} after partner died`);
      if (c.home && c.home !== s.inputs.home) err(`home=${c.home} event ${card.id} for home=${s.inputs.home}`);
      if (typeof c.insurance === 'boolean' && c.insurance !== s.inputs.insurance) err(`insurance event ${card.id} mismatch`);
      // 年齡條件：pending 回傳時 age 可能已經 +1，容許 1 歲
      if (isNum(c.minAge) && s.age + 1 < c.minAge) err(`event ${card.id} minAge ${c.minAge} at age ${s.age}`);
      if (isNum(c.maxAge) && s.age - 1 > c.maxAge) err(`event ${card.id} maxAge ${c.maxAge} at age ${s.age}`);
    }
  };

  checkState(state);
  while (!game.isOver()) {
    if (++steps > maxSteps) { err(`game did not end within ${maxSteps} steps`); break; }
    if (state.phase === 'decision') {
      checkPending(state);
      const optionId = botFn(state, state.pending);
      if (!(state.pending.options || []).some((o) => o.id === optionId)) err(`bot returned unknown option ${optionId} for ${state.pending.eventId}`);
      state = game.choose(optionId);
      pendingChecked = false;
      checkState(state);
      continue;
    }
    const before = state;
    const delayedDue = (before.delayed || []).some((d) => d.atYearIndex <= before.yearIndex);
    const histLen = (before.history || []).length;
    state = game.nextYear();
    checkState(state);
    if (state.phase === 'decision') checkPending(state);
    // 資產會計：assets = (assets − (支出 − 收入)) × (1 + 實質報酬)，市場損益只算一次
    const hist = state.history || [];
    if (hist.length === histLen + 1 && !delayedDue) {
      const h = hist[hist.length - 1];
      if (isNum(h.spending) && isNum(h.income) && isNum(h.realReturn) && isNum(h.assets)) {
        // 先扣支出（和上一年從零用錢挪的錢）、加收入，再算報酬；有存款時才還欠家人的錢
        const expected = (before.assets - (h.spending + (h.carriedPaid || 0) - h.income)) * (1 + h.realReturn);
        const want = Math.max(0, Math.max(0, expected) - (h.repaid || 0));
        const tol = 0.05 + 1e-6 * Math.abs(want);
        if (Math.abs(h.assets - want) > tol) {
          err(`asset accounting: before ${before.assets.toFixed(3)}, spend ${h.spending.toFixed(3)}, income ${h.income.toFixed(3)}, r ${h.realReturn.toFixed(5)} ⇒ expected ${want.toFixed(3)}, got ${h.assets.toFixed(3)}`);
        }
      }
    } else if (hist.length > histLen + 1) {
      err(`nextYear wrote ${hist.length - histLen} history rows`);
    }
  }

  // 結束後的檢查
  const s = state;
  if (s.phase !== 'over') err(`phase ${s.phase} after game over`);
  for (const h of s.history || []) {
    for (const k of INDEX_NAMES) if (!isNum(h[k]) || h[k] < 0 || h[k] > 100) err(`history[${h.yearIndex}].${k} out of range: ${h[k]}`);
    if (!isNum(h.assets) || h.assets < 0) err(`history[${h.yearIndex}].assets invalid: ${h.assets}`);
  }
  // 會計守恆：退休時的資產 + 所有流入 = 所有流出 + 留下來的錢（誤差 ≤ 1 元 = 0.0001 萬）
  const sumIn = Object.values(s.flows?.in || {}).reduce((x, y) => x + y, 0);
  const sumOut = Object.values(s.flows?.out || {}).reduce((x, y) => x + y, 0);
  if (Math.abs(sumIn - sumOut) > 0.0001) err(`flows do not balance: in ${sumIn.toFixed(4)} out ${sumOut.toFixed(4)} (diff ${(sumIn - sumOut).toFixed(4)} 萬)`);
  if (Math.abs((s.flows?.out?.remaining ?? NaN) - s.assets) > 1e-6) err(`flows.out.remaining ${s.flows?.out?.remaining} != assets ${s.assets}`);
  // 結局頁的過世原因（Alex 2026-12-30）：每個結局剛好一句，年紀對得上
  const dl = s.ending && s.ending.deathLine;
  const dAge = s.fate.cause === 'bankrupt' ? s.fate.tableDeathAge ?? s.fate.deathAge : s.fate.deathAge;
  if (!dl || !dl.text) err('ending has no death line');
  else if (!dl.text.includes(`${dAge} 歲`)) err(`death line "${dl.id}" does not say ${dAge} 歲`);
  // 年底結算畫面的明細（Alex 2026-12-30）：年初 + 各項 = 年底（誤差 ≤ 1 元）
  for (const h of s.history || []) {
    const L = h.ledger;
    if (!L) { err(`history[${h.yearIndex}] has no ledger`); continue; }
    const sum = L.start + L.market + L.income + L.borrowed + L.spending + L.carried + L.repaid + L.eventIn + L.eventOut;
    if (Math.abs(sum - L.end) > 0.0001 || Math.abs(L.end - h.assets) > 1e-9) err(`ledger does not add up at age ${h.age}: ${sum.toFixed(4)} vs ${L.end}`);
    if (h.reveal && Math.abs(h.reveal.base * h.reveal.rTo - (h.marketGain || 0)) > 0.0001) err(`reveal at age ${h.age} uses another base than the market gain`);
  }
  // 擲骰（Alex 2026-12-30）：好結果的擲骰效果不扣分、壞結果不加分；文字不提這個家庭沒有的人
  for (const e of s.log || []) {
    if (e.kind !== 'decision' || !e.dice) continue;
    const d = e.dice.deltas || {};
    if (e.dice.good && ((d.happiness || 0) < -1e-9 || (d.health || 0) < -1e-9)) err(`dice good outcome lowered an index in ${e.eventId}`);
    if (!e.dice.good && ((d.happiness || 0) > 1e-9 || (d.health || 0) > 1e-9)) err(`dice bad outcome raised an index in ${e.eventId}`);
    if (!s.family?.partner && /另一半|伴侶|老伴/.test(e.dice.text || '')) err(`dice text mentions a partner without one in ${e.eventId}`);
    if (!s.family?.kids && /孩子|兒女|孫/.test(e.dice.text || '')) err(`dice text mentions kids without any in ${e.eventId}`);
  }
  // 欠款：借來的錢 − 還掉的錢 = 欠款
  const debtFlow = (s.flows?.in?.borrowed || 0) - (s.flows?.out?.repaid || 0);
  if (Math.abs(debtFlow - (s.familyDebt || 0)) > 0.0001) err(`debt ${s.familyDebt} != borrowed − repaid ${debtFlow}`);
  // 資產線點數 = 年數 + 1（含退休那年年初）
  const line = engine.assetLine(s.history || []);
  if (line.length !== (s.history || []).length + 1) err(`assetLine has ${line.length} points for ${(s.history || []).length} years`);
  if (line.length && Math.abs(line[0].assets - (s.history[0].start?.assets ?? NaN)) > 1e-9) err('assetLine does not start at the opening assets');
  // 救命索次數不超過上限
  const uses = engine.lifelineUses(s);
  const S = engine.V.survival;
  const maxUses = { work: S.workMaxUses, family: S.familyMaxUses, aid: S.aidMaxUses, home: S.homeMaxUses };
  for (const k of engine.LIFELINE_PATHS) if (uses[k] > maxUses[k]) err(`lifeline ${k} used ${uses[k]} times (max ${maxUses[k]})`);
  const chosen = (s.decisions || []).filter((d) => d.eventId === 'lifeline').length;
  if (chosen !== engine.LIFELINE_PATHS.reduce((a, k) => a + uses[k], 0)) err(`lifeline decisions ${chosen} != uses ${JSON.stringify(uses)}`);
  // 靠別人過完下半生：欠款超過上限、救命索都用完、提早結算（不是死亡）；健康歸零的死亡有死因
  if (s.fate?.cause === 'bankrupt') {
    if (s.ending?.type !== 'dependent') err(`bankrupt but ending ${s.ending?.type}`);
    if (!((s.familyDebt || 0) > engine.debtCap(s))) err(`bankrupt with debt ${s.familyDebt} <= cap ${engine.debtCap(s)}`);
    if (engine.anyLifelineOpen(s, library)) err('bankrupt while a lifeline is still open');
    if (!(s.fate.deathAge < s.fate.tableDeathAge)) err(`bankrupt at ${s.fate.deathAge} not before table death ${s.fate.tableDeathAge}`);
  } else if (s.ending?.type === 'dependent') err('dependent ending without bankruptcy');
  if (s.fate?.cause === 'health' && !s.fate.disease) err('health death without a disease');
  if (!s.ending) err('no ending');
  else {
    if (!ENDING_TYPES.includes(s.ending.type)) err(`unknown ending type ${s.ending.type}`);
    for (const k of INDEX_NAMES) {
      const v = s.ending.averages?.[k];
      if (!isNum(v) || v < 0 || v > 100) err(`ending.averages.${k} invalid: ${v}`);
    }
    if (s.ending.deathAge !== s.fate?.deathAge) err(`ending.deathAge ${s.ending.deathAge} != fate.deathAge ${s.fate?.deathAge}`);
    const hi = (k) => s.ending.averages[k] >= 50;
    const expectType = s.fate?.cause === 'bankrupt' ? 'dependent' : { 'true,true,true': 'full', 'false,true,true': 'poor_happy', 'true,true,false': 'rich_quiet', 'true,false,true': 'memories', 'false,false,true': 'laughing', 'false,true,false': 'long_road', 'true,false,false': 'kept_money', 'false,false,false': 'impermanence' }[[hi('wealth'), hi('health'), hi('happiness')].join(',')];
    if (s.ending.averages && expectType && s.ending.type !== expectType) err(`ending type ${s.ending.type} does not match averages ${JSON.stringify(s.ending.averages)} (expected ${expectType})`);
  }
  const deathAge = s.fate?.deathAge;
  if (!Number.isInteger(deathAge) || deathAge > MAX_AGE || deathAge < s.inputs.age) err(`fate.deathAge invalid: ${deathAge}`);
  const lastHist = (s.history || []).at(-1);
  if (lastHist && deathAge >= s.inputs.retireAge && lastHist.age !== deathAge) err(`last history age ${lastHist.age} != deathAge ${deathAge}`);
  if (legendCount > 1) err(`legend events fired ${legendCount} times`);
  const legendDecisions = (s.decisions || []).filter((d) => cards?.get(d.eventId)?.rarity === 'legend').length;
  if (legendDecisions > 1) err(`legend decisions ${legendDecisions}`);
  if (s.moneyOutAge != null && (!Number.isInteger(s.moneyOutAge) || s.moneyOutAge < s.inputs.age)) err(`moneyOutAge invalid: ${s.moneyOutAge}`);
  if ((s.decisions || []).length !== pendings.length) err(`decisions ${(s.decisions || []).length} != pendings seen ${pendings.length}`);

  return { state: s, record: game.getRecord(), errors, steps, pendings };
}

// ---------------------------------------------------------------------------
// 批次
// ---------------------------------------------------------------------------

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** 第 i 局的世界種子。 */
export const seedFor = (base, i) => (base + i * 7919) >>> 0;

/** 跑一個 bot 的批次並彙整成報告。 */
export function runBatch(ctx, { seed = 42, bot = 'random', runs = 100, inputsMode = 'random', keepGames = false } = {}) {
  const { engine, cards } = ctx;
  const t0 = Date.now();
  const games = [];
  const errors = [];
  const fires = Object.fromEntries([...cards.keys()].map((id) => [id, 0]));
  const endings = Object.fromEntries(ENDING_TYPES.map((t) => [t, 0]));
  const decisionCounts = [], per30 = [], bigCounts = [], legendGames = [], deathAges = [], tableDeathAges = [], healthDeaths = [], moneyOutAges = [], yearsPlayed = [];
  const avg = { wealth: [], health: [], happiness: [] };
  const sev = { small: [], medium: [], big: [] };
  let moneyOut = 0;
  let bankrupt = 0;
  let lifelineGames = 0;
  const lifelineUses = { work: 0, family: 0, aid: 0, home: 0 };
  for (let i = 0; i < runs; i++) {
    const s = seedFor(seed, i);
    const inputs = inputsMode === 'default' ? { ...DEFAULT_INPUTS } : engine.randomInputs(s, 2026);
    let res;
    try {
      res = playGame({ ...ctx, seed: s, inputs, bot });
    } catch (e) {
      errors.push({ seed: s, bot, inputs, message: `exception: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`, record: null });
      continue;
    }
    if (res.errors.length) errors.push({ seed: s, bot, inputs, message: res.errors.join('\n'), record: res.record });
    const st = res.state;
    const years = (st.history || []).length;
    yearsPlayed.push(years);
    const nDec = (st.decisions || []).length;
    decisionCounts.push(nDec);
    if (years >= 10) per30.push((nDec / years) * 30);
    const bySev = { small: 0, medium: 0, big: 0 };
    for (const p of res.pendings) bySev[p.severity] = (bySev[p.severity] || 0) + 1;
    for (const k of Object.keys(sev)) sev[k].push(bySev[k] || 0);
    bigCounts.push(bySev.big || 0);
    legendGames.push(res.pendings.filter((p) => p.rarity === 'legend').length);
    for (const p of res.pendings) if (p.eventId in fires) fires[p.eventId]++;
    if (st.ending) {
      endings[st.ending.type] = (endings[st.ending.type] || 0) + 1;
      for (const k of INDEX_NAMES) avg[k].push(st.ending.averages[k]);
    }
    if (st.fate?.cause === 'bankrupt') bankrupt++;
    if ((st.decisions || []).some((d) => d.eventId === 'lifeline')) lifelineGames++;
    for (const k of Object.keys(lifelineUses)) lifelineUses[k] += st.survival?.[k] || 0;
    if (st.fate) {
      deathAges.push(st.fate.deathAge);
      tableDeathAges.push(st.fate.tableDeathAge ?? st.fate.deathAge);
      healthDeaths.push(st.fate.cause === 'health' ? 1 : 0);
    }
    if (st.moneyOutAge != null) { moneyOut++; moneyOutAges.push(st.moneyOutAge); }
    if (keepGames) games.push({ seed: s, inputs, state: st, record: res.record, pendings: res.pendings });
  }
  const sortedDec = [...decisionCounts].sort((a, b) => a - b);
  const n = decisionCounts.length || 1;
  const report = {
    bot, seed, runs, inputsMode,
    durationMs: Date.now() - t0,
    decisions: {
      mean: round(mean(decisionCounts)), min: sortedDec[0] ?? null, p10: quantile(sortedDec, 0.1), p50: quantile(sortedDec, 0.5), p90: quantile(sortedDec, 0.9), max: sortedDec.at(-1) ?? null,
      per30Years: round(mean(per30)),
      bySeverityMean: Object.fromEntries(Object.entries(sev).map(([k, v]) => [k, round(mean(v))])),
      bigPerGame: round(mean(bigCounts)),
    },
    yearsPlayed: round(mean(yearsPlayed)),
    legend: { games: legendGames.filter((x) => x > 0).length, rate: round(legendGames.filter((x) => x > 0).length / n), maxPerGame: Math.max(0, ...legendGames) },
    endings,
    endingShare: Object.fromEntries(Object.entries(endings).map(([k, v]) => [k, round(v / n)])),
    moneyOutRate: round(moneyOut / n),
    // 求生模式：遇到救命索的局、靠別人過完下半生（破產結局）的局、每條路平均用幾次
    lifelineRate: round(lifelineGames / n),
    bankruptRate: round(bankrupt / n),
    lifelineUses: Object.fromEntries(Object.entries(lifelineUses).map(([k, v]) => [k, round(v / n)])),
    avgDeathAge: round(mean(deathAges), 2),
    // 生命表抽到的年齡（不受選擇影響）和健康耗盡提早離開的比例
    avgTableDeathAge: round(mean(tableDeathAges), 2),
    healthDeathRate: round(mean(healthDeaths), 3),
    avgMoneyOutAge: round(mean(moneyOutAges), 2),
    averages: Object.fromEntries(INDEX_NAMES.map((k) => [k, round(mean(avg[k]), 2)])),
    eventFires: fires,
    unreachedEvents: Object.entries(fires).filter(([, v]) => v === 0).map(([k]) => k),
    errorCount: errors.length,
    errors: errors.slice(0, 50),
  };
  report.warnings = batchWarnings(report);
  if (keepGames) Object.defineProperty(report, 'games', { value: games, enumerable: false });
  return report;
}

/** 不讓 CLI 失敗、但值得看的統計警告（設計目標）。 */
export function batchWarnings(r) {
  const w = [];
  const p30 = r.decisions.per30Years;
  if (p30 != null && (p30 < 15 || p30 > 20)) w.push(`decisions per 30 years = ${p30} (design target 15–20)`);
  const top = Math.max(...Object.values(r.endingShare));
  if (top > 0.8) w.push(`one ending type covers ${Math.round(top * 100)}% of games`);
  if (Object.values(r.endings).filter((v) => v > 0).length < 3) w.push('fewer than 3 ending types reached');
  if (r.legend.rate > 0.6) w.push(`legend rate ${r.legend.rate} looks too high`);
  return w;
}

/** 有沒有一個 bot 三個平均都最高（全面勝出）。 */
export function dominance(reports) {
  const out = [];
  for (const a of reports) {
    const others = reports.filter((b) => b !== a);
    if (others.length && others.every((b) => INDEX_NAMES.every((k) => a.averages[k] > b.averages[k]))) out.push(a.bot);
  }
  return out;
}

/** 依紀錄重播並檢查（--replay）。 */
export function replayRecord(ctx, record) {
  const game = ctx.engine.replay(record, { library: ctx.library, market: ctx.market });
  return game.getState();
}

/** 用紀錄裡的選擇當 bot（重播時逐步檢查）。 */
export function recordBot(record) {
  const queue = [...record.choices];
  return (state, pending) => {
    const next = queue.shift();
    if (!next || next.eventId !== pending.eventId) {
      throw new Error(`record mismatch at yearIndex ${state.yearIndex}: pending ${pending.eventId}, record has ${next ? next.eventId : 'nothing'}`);
    }
    return next.optionId;
  };
}
