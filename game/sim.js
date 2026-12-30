/**
 * 退休人生模擬器：命令列批次模擬（測試組）。
 *
 *   node game/sim.js --seed 42 --bot frugal --runs 1000 [--json out.json] [--inputs random|default]
 *   node game/sim.js --bot all --runs 1000 --json sim-report.json     # random、frugal、enjoy 三個機器人
 *   node game/sim.js --seed 1234 --bot random --runs 1 --verbose      # 重現一局（印出完整狀態）
 *   node game/sim.js --replay record.json                             # 依選擇紀錄重播一局並檢查
 *
 * 不開瀏覽器，直接用 game/src/engine/index.js 的引擎 API。讀 game/data/*.json 和
 * public/data/tw_investor_annual.json。印出 JSON 報告；任何不變量失敗時 exit code 1，
 * 報告的 errors 帶種子、inputs 和選擇紀錄，可以直接重現。
 *
 * 這個檔案也被 tests/game/*.test.js 匯入（loadAll、playGame、checkLibraryCard、runBatch），
 * 所以測試和 CLI 用的是同一套不變量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');

export const ENDING_TYPES = ['full', 'poor_happy', 'rich_quiet', 'memories', 'laughing', 'long_road', 'kept_money', 'impermanence'];
export const MAIN_BOTS = ['random', 'frugal', 'enjoy'];
export const INDEX_NAMES = ['wealth', 'health', 'happiness'];
export const MAX_AGE = 110;

/** 一組固定的典型起始條件（--inputs default）。 */
export const DEFAULT_INPUTS = Object.freeze({
  retireAge: 60,
  assets: 1500,
  annualSpend: 48,
  home: 'own',
  mortgageMonthly: 0,
  mortgageYears: 0,
  partner: true,
  kids: true,
  insurancePremium: 3,
  portfolio: 'balanced',
  currentYear: 2026,
});

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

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
    const expectN = p.severity === 'small' ? 2 : 3;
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
  if (!s.ending) err('no ending');
  else {
    if (!ENDING_TYPES.includes(s.ending.type)) err(`unknown ending type ${s.ending.type}`);
    for (const k of INDEX_NAMES) {
      const v = s.ending.averages?.[k];
      if (!isNum(v) || v < 0 || v > 100) err(`ending.averages.${k} invalid: ${v}`);
    }
    if (s.ending.deathAge !== s.fate?.deathAge) err(`ending.deathAge ${s.ending.deathAge} != fate.deathAge ${s.fate?.deathAge}`);
    const hi = (k) => s.ending.averages[k] >= 50;
    const expectType = { 'true,true,true': 'full', 'false,true,true': 'poor_happy', 'true,true,false': 'rich_quiet', 'true,false,true': 'memories', 'false,false,true': 'laughing', 'false,true,false': 'long_road', 'true,false,false': 'kept_money', 'false,false,false': 'impermanence' }[[hi('wealth'), hi('health'), hi('happiness')].join(',')];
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

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const a = { seed: 42, bot: 'random', runs: 100, inputs: 'random', json: null, verbose: false, replay: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--seed') a.seed = Number(v());
    else if (k === '--bot') a.bot = v();
    else if (k === '--runs') a.runs = Number(v());
    else if (k === '--inputs') a.inputs = v();
    else if (k === '--json') a.json = v();
    else if (k === '--replay') a.replay = v();
    else if (k === '--verbose') a.verbose = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (!Number.isInteger(a.seed) || a.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!Number.isInteger(a.runs) || a.runs < 1) throw new Error('--runs must be a positive integer');
  if (!['random', 'default'].includes(a.inputs)) throw new Error('--inputs must be random or default');
  return a;
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(String(e.message)); process.exit(2); }
  if (args.help) {
    console.log('usage: node game/sim.js [--seed 42] [--bot random|frugal|enjoy|neutral|all] [--runs 1000] [--inputs random|default] [--json out.json] [--verbose] [--replay record.json]');
    return;
  }
  const ctx = await loadAll();
  const known = Object.keys(ctx.engine.BOTS || {});
  if (args.bot !== 'all' && !known.includes(args.bot)) { console.error(`unknown bot ${args.bot}; known: ${known.join(', ')}, all`); process.exit(2); }

  if (args.replay) {
    const record = readJson(args.replay);
    const state = replayRecord(ctx, record);
    const res = playGame({ ...ctx, seed: record.seed, inputs: record.inputs, bot: recordBot(record) });
    const same = JSON.stringify(res.state) === JSON.stringify(state);
    const out = { replayed: true, seed: record.seed, ending: state.ending, deathAge: state.fate?.deathAge, sameAsStepwise: same, errors: res.errors };
    console.log(JSON.stringify(args.verbose ? { ...out, state } : out, null, 2));
    process.exit(res.errors.length || !same ? 1 : 0);
  }

  const bots = args.bot === 'all' ? MAIN_BOTS : [args.bot];
  const reports = bots.map((bot) => runBatch(ctx, { seed: args.seed, bot, runs: args.runs, inputsMode: args.inputs, keepGames: args.verbose && args.runs === 1 }));
  const out = reports.length === 1 ? { ...reports[0] } : { seed: args.seed, runs: args.runs, inputsMode: args.inputs, bots: reports, dominatingBots: dominance(reports) };
  if (reports.length > 1 && out.dominatingBots.length) out.warnings = [`bot(s) ${out.dominatingBots.join(', ')} beat every other bot on all three averages`];
  if (args.verbose && args.runs === 1) out.games = reports.flatMap((r) => r.games);
  const text = JSON.stringify(out, null, 2);
  if (args.json) {
    fs.mkdirSync(path.dirname(path.resolve(args.json)), { recursive: true });
    fs.writeFileSync(args.json, text);
  }
  // 終端只印摘要（eventFires 太長時寫進 --json）
  const summary = (r) => ({ ...r, eventFires: args.json ? `(see ${args.json})` : r.eventFires });
  console.log(JSON.stringify(reports.length === 1 ? summary(out) : { ...out, bots: out.bots.map(summary) }, null, 2));
  const failed = reports.some((r) => r.errorCount > 0);
  if (failed) {
    for (const r of reports) for (const e of r.errors.slice(0, 5)) {
      console.error(`\n✗ bot=${e.bot} seed=${e.seed}\n  ${e.message.replace(/\n/g, '\n  ')}\n  inputs=${JSON.stringify(e.inputs)}\n  record=${JSON.stringify(e.record)}`);
    }
    console.error('\n重現：把 record 存成 record.json 後跑 node game/sim.js --replay record.json --verbose');
  }
  process.exit(failed ? 1 : 0);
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

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
}
