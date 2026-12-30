/**
 * 事件庫的格式：列舉值、條件與效果的欄位、validateLibrary（events / gray / codenames / story）。
 * validateLibrary 收集「所有」問題：errors 會讓 loadLibrary 丟錯；warnings 是設計準則，不擋載入。
 */
import { V, STAGES, ENDING_NAMES } from '../config/assumptions.js';

export const SEVERITIES = ['small', 'medium', 'big'];
export const RARITIES = ['common', 'uncommon', 'rare', 'legend'];
export const TRIGGERS = ['random', 'threshold', 'world', 'chain', 'mandatory'];
export const SOURCES = ['history', 'official', 'calibrated', 'assumption', 'narrative', 'scenario'];
export const CARE_MODES = ['aide', 'facility', 'family', 'ltc'];
export const BACKGROUNDS = ['capable', 'eager', 'broke'];
export const GRAY_KINDS = ['humor', 'time', 'callback', 'quiet'];
export const FAMILY = ['single', 'single_kids', 'partner', 'partner_kids'];
export const PORTFOLIOS = ['conservative', 'balanced', 'aggressive'];
export const WORLD_TAGS = ['crash', 'boom', 'inflation'];
export const MARKET_TAGS = ['crash', 'boom', 'inflation', 'market'];
export const LIFELINE_PATHS = ['work', 'family', 'aid', 'home'];

const EFFECT_TARGETS = {
  instant: ['happiness', 'health', 'assets', 'assetsPct'],
  ongoing: ['annualSpend', 'extraIncome', 'annualSpendPct'],
  timed: ['annualSpendPct', 'extraIncome', 'happinessPerYear', 'healthPerYear', 'healthDecayMult'],
};
const COND_KEYS = new Set([
  'minAge', 'maxAge', 'home', 'kids', 'partner', 'partnerAlive', 'portfolio', 'insurance', 'min', 'max',
  'flags', 'notFlags', 'npcAffinity', 'npcBackground', 'world', 'moneyOut', 'deficit', 'care', 'lifestyle',
]);
export const LIFESTYLE_KEYS = ['frugal', 'normal', 'comfortable'];

/** xxxByLifestyle：{ frugal?, normal?, comfortable? }，值的檢查交給 check。 */
function validateByLifestyle(v, where, errors, check) {
  if (v === undefined) return;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return errors.push(`${where}: must be an object of frugal|normal|comfortable`);
  for (const k of Object.keys(v)) {
    if (!LIFESTYLE_KEYS.includes(k)) errors.push(`${where}: unknown lifestyle "${k}"`);
    else check(v[k], `${where}.${k}`);
  }
}
const ID_RE = /^[a-z0-9_]+$/;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isInt = (x) => Number.isInteger(x);
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isBool = (x) => typeof x === 'boolean';

function validateText(t, where, errors) {
  if (isStr(t)) return;
  if (t && typeof t === 'object' && !Array.isArray(t)) {
    const keys = Object.keys(t);
    if (keys.length === 0) errors.push(`${where}: text object is empty`);
    for (const k of keys) {
      if (!/^\d+$/.test(k)) errors.push(`${where}: text key "${k}" must be a stage start age (e.g. "55")`);
      if (!isStr(t[k])) errors.push(`${where}: text["${k}"] must be a non-empty string`);
    }
    return;
  }
  errors.push(`${where}: text must be a string or {stageAge: string}`);
}

export function validateConditions(c, where, errors, ctx) {
  if (c === undefined) return;
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    errors.push(`${where}: conditions must be an object`);
    return;
  }
  for (const k of Object.keys(c)) if (!COND_KEYS.has(k)) errors.push(`${where}: unknown condition "${k}"`);
  for (const k of ['minAge', 'maxAge']) if (k in c && !isNum(c[k])) errors.push(`${where}: ${k} must be a number`);
  if ('lifestyle' in c && !(Array.isArray(c.lifestyle) && c.lifestyle.length && c.lifestyle.every((x) => LIFESTYLE_KEYS.includes(x)))) {
    errors.push(`${where}: lifestyle must be an array of ${LIFESTYLE_KEYS.join('|')}`);
  }
  if ('home' in c && !['own', 'rent', 'family'].includes(c.home)) errors.push(`${where}: home must be own|rent|family`);
  for (const k of ['kids', 'partner', 'partnerAlive', 'insurance', 'moneyOut', 'deficit']) {
    if (k in c && !isBool(c[k])) errors.push(`${where}: ${k} must be boolean`);
  }
  if ('care' in c) {
    const v = c.care;
    const ok = isBool(v) || CARE_MODES.includes(v) || (Array.isArray(v) && v.every((m) => CARE_MODES.includes(m)));
    if (!ok) errors.push(`${where}: care must be boolean, a care mode or an array of modes`);
  }
  if ('portfolio' in c && !(Array.isArray(c.portfolio) && c.portfolio.every((p) => PORTFOLIOS.includes(p)))) {
    errors.push(`${where}: portfolio must be an array of ${PORTFOLIOS.join('|')}`);
  }
  for (const k of ['min', 'max']) {
    if (!(k in c)) continue;
    const allowed = k === 'min' ? ['wealth', 'health', 'happiness', 'assets'] : ['wealth', 'health', 'happiness', 'assets'];
    if (!c[k] || typeof c[k] !== 'object') errors.push(`${where}: ${k} must be an object`);
    else for (const kk of Object.keys(c[k])) {
      if (!allowed.includes(kk)) errors.push(`${where}: ${k}.${kk} is not a known index`);
      else if (!isNum(c[k][kk])) errors.push(`${where}: ${k}.${kk} must be a number`);
    }
  }
  for (const k of ['flags', 'notFlags']) {
    if (k in c && !(Array.isArray(c[k]) && c[k].every(isStr))) errors.push(`${where}: ${k} must be an array of strings`);
  }
  if ('npcAffinity' in c) {
    const a = c.npcAffinity;
    if (!a || typeof a !== 'object') errors.push(`${where}: npcAffinity must be {min,max}`);
    else for (const kk of Object.keys(a)) {
      if (!['min', 'max'].includes(kk) || !isNum(a[kk])) errors.push(`${where}: npcAffinity.${kk} invalid`);
    }
    if (ctx && !ctx.npc) errors.push(`${where}: npcAffinity needs card.npc`);
  }
  if ('npcBackground' in c) {
    if (!(Array.isArray(c.npcBackground) && c.npcBackground.every((b) => BACKGROUNDS.includes(b)))) {
      errors.push(`${where}: npcBackground must be an array of ${BACKGROUNDS.join('|')}`);
    }
    if (ctx && ctx.npc !== 'ahming') errors.push(`${where}: npcBackground is only for npc "ahming"`);
  }
  if ('world' in c) {
    const w = c.world;
    if (!w || typeof w !== 'object') errors.push(`${where}: world must be an object`);
    else for (const kk of Object.keys(w)) {
      if (!['stockBelow', 'stockAbove', 'inflationAbove', 'portfolioBelow', 'portfolioAbove'].includes(kk)) errors.push(`${where}: world.${kk} unknown`);
      else if (!isNum(w[kk])) errors.push(`${where}: world.${kk} must be a number`);
    }
  }
}

/** 遞迴走過一串效果（含 delayed 內層）。 */
export function walkEffects(effects, fn) {
  if (!Array.isArray(effects)) return;
  for (const e of effects) {
    fn(e);
    if (e && e.type === 'delayed') walkEffects(e.effects, fn);
  }
}

/** 一個選項所有效果（確定、擲骰好結果、擲骰壞結果）。 */
export function allOptionEffects(opt) {
  const out = [];
  walkEffects(opt.effects, (e) => out.push(e));
  if (opt.dice) {
    walkEffects(opt.dice.good && opt.dice.good.effects, (e) => out.push(e));
    walkEffects(opt.dice.bad && opt.dice.bad.effects, (e) => out.push(e));
  }
  return out;
}

const REQUIRE_KEYS = new Set(['assets', 'kids', 'partner']);
export const FAMILY_KINDS = ['partner_kids', 'kids', 'partner', 'solo'];
const PARTNER_WORDS = /另一半|伴侶|老伴|老公|老婆|太太|先生/;
const KIDS_WORDS = /孩子|兒女|兒子|女兒|孫/;
/** 擲骰兩邊文字講到的人，卡片的條件要保證他們在（不然要寫進 textByFamily）。 */
function familyNeeds(ev, o) {
  const c = ev.conditions || {};
  const r = o.requires || {};
  return {
    partner: c.partner === true || r.partner === true || (Array.isArray(ev.tags) && ev.tags.includes('partner')),
    kids: c.kids === true || r.kids === true || o.path === 'family',
  };
}

/** 一串效果裡（含延後的）往好、往壞的方向。好結果不能有任何扣分，壞結果不能有任何加分（Alex 2026-12-30）。 */
const SCORE_TARGETS = new Set(['happiness', 'health', 'assets', 'assetsPct', 'healthPerYear', 'happinessPerYear', 'extraIncome']);
function signsOf(effects) {
  const out = { neg: [], pos: [] };
  walkEffects(effects, (e) => {
    if (!e || typeof e !== 'object' || !SCORE_TARGETS.has(e.target) || !isNum(e.amount)) return;
    if (e.amount < 0) out.neg.push(e);
    if (e.amount > 0 && (e.target === 'happiness' || e.target === 'health' || e.target === 'healthPerYear' || e.target === 'happinessPerYear')) out.pos.push(e);
  });
  return out;
}
/** 拿回錢的年數（延後的資產效果）；沒有就是 null。 */
function paybackYears(effects) {
  for (const e of effects || []) if (e && e.type === 'delayed' && (e.effects || []).some((x) => x && x.type === 'instant' && x.target === 'assets')) return e.years;
  return null;
}

/** 一段結果文字（擲骰或揭曉）的家庭檢查：家庭版本不能提到這個家庭沒有的人，通用文字提到的人要有卡片條件保證。 */
function checkFamilyText(s, sw, need, errors) {
  if (s.textByFamily !== undefined) {
    if (!s.textByFamily || typeof s.textByFamily !== 'object') errors.push(`${sw}.textByFamily must be an object`);
    else for (const [k, t] of Object.entries(s.textByFamily)) {
      if (!FAMILY_KINDS.includes(k)) errors.push(`${sw}.textByFamily: unknown family "${k}" (${FAMILY_KINDS.join('|')})`);
      else if (!isStr(t) || !t.trim()) errors.push(`${sw}.textByFamily.${k} must be a non-empty string`);
      else {
        if ((k === 'kids' || k === 'solo') && PARTNER_WORDS.test(t)) errors.push(`${sw}.textByFamily.${k}: mentions a partner`);
        if ((k === 'partner' || k === 'solo') && KIDS_WORDS.test(t)) errors.push(`${sw}.textByFamily.${k}: mentions kids`);
      }
    }
  }
  if (isStr(s.text)) {
    if (PARTNER_WORDS.test(s.text) && !need.partner) errors.push(`${sw}.text mentions a partner but the card does not require one; move it to textByFamily`);
    if (KIDS_WORDS.test(s.text) && !need.kids) errors.push(`${sw}.text mentions kids but the card does not require them; move it to textByFamily`);
  }
}

/** 揭曉文案：好壞兩邊都要有標題和故事，故事要寫出今年股市漲跌 {pct} 和差多少萬 {n}。 */
function validateReveal(o, ev, ow, errors) {
  const r = o.reveal;
  if (!r || typeof r !== 'object') return errors.push(`${ow}: reveal must be an object`);
  const need = familyNeeds(ev, o);
  for (const side of ['good', 'bad']) {
    const s = r[side];
    const sw = `${ow} reveal.${side}`;
    if (!s || typeof s !== 'object') {
      errors.push(`${sw}: reveal needs both a good and a bad outcome`);
      continue;
    }
    if (!isStr(s.title) || !s.title.trim()) errors.push(`${sw}: title is required`);
    if (!isStr(s.text) || !s.text.trim()) errors.push(`${sw}: text is required`);
    for (const t of [s.text, ...Object.values(s.textByFamily || {})]) {
      if (isStr(t) && !(t.includes('{pct}') && t.includes('{n}'))) errors.push(`${sw}: every text needs {pct} (今年股市漲跌) and {n} (差多少萬)`);
    }
    for (const k of Object.keys(s)) if (!['title', 'text', 'textByFamily'].includes(k)) errors.push(`${sw}: unknown field "${k}"`);
    checkFamilyText(s, sw, need, errors);
  }
}

function validateDice(o, ev, ow, errors, ctx) {
  const d = o.dice;
  if (!d || typeof d !== 'object') return errors.push(`${ow}: dice must be an object`);
  if (!isNum(d.p) || d.p <= 0 || d.p >= 1) errors.push(`${ow}: dice.p (好結果的機率) must be within (0, 1)`);
  for (const k of Object.keys(d)) if (!['p', 'good', 'bad'].includes(k)) errors.push(`${ow}: dice.${k} is not used any more; dice is { p, good, bad }`);
  const need = familyNeeds(ev, o);
  for (const side of ['good', 'bad']) {
    const s = d[side];
    const sw = `${ow} dice.${side}`;
    if (!s || typeof s !== 'object') {
      errors.push(`${sw}: every dice needs both a good and a bad outcome`);
      continue;
    }
    if (!isStr(s.title) || !s.title.trim()) errors.push(`${sw}: title (結果的大字標題) is required`);
    else if ([...s.title].length > 10) errors.push(`${sw}: title should be short (≤ 10 字)`);
    if (!isStr(s.text) || !s.text.trim()) errors.push(`${sw}: text (這條路的故事) is required`);
    if (!Array.isArray(s.effects)) errors.push(`${sw}: effects must be an array (use [] for none)`);
    if (s.settlesEarly !== undefined && s.settlesEarly !== true) errors.push(`${sw}: settlesEarly must be true when set`);
    for (const k of Object.keys(s)) if (!['title', 'text', 'effects', 'textByFamily', 'settlesEarly'].includes(k)) errors.push(`${sw}: unknown field "${k}"`);
    (s.effects || []).forEach((e, k) => validateEffect(e, `${sw}.effects[${k}]`, errors, ctx));
    walkEffects(s.effects, (e) => {
      if (e && e.type === 'npc') errors.push(`${sw}: dice outcomes must not change NPC affinity (用幸福、健康、財富這三個核心數值)`);
    });
    const sg = signsOf(s.effects);
    if (side === 'good' && sg.neg.length) errors.push(`${sw}: good outcome must not lower anything (${sg.neg.map((e) => `${e.target} ${e.amount}`).join(', ')})`);
    if (side === 'bad' && sg.pos.length) errors.push(`${sw}: bad outcome must not raise happiness/health (${sg.pos.map((e) => `${e.target} ${e.amount}`).join(', ')})`);
    // 通用 text 是沒有對應家庭版本時用的：講到另一半或孩子，卡片條件就要保證他們在
    checkFamilyText(s, sw, need, errors);
  }
  // 好壞兩條路拿回錢的年數要一樣，除非壞結果明寫「提前清算」
  if (d.good && d.bad) {
    const a = paybackYears(d.good.effects);
    const b = paybackYears(d.bad.effects);
    const early = d.good.settlesEarly === true || d.bad.settlesEarly === true;
    if (a !== null && b !== null && a !== b && !early) {
      errors.push(`${ow}: good and bad outcomes settle in different years (${a} vs ${b}); use the same year, or mark the earlier side settlesEarly (提前清算)`);
    }
  }
}

function validateEffect(e, where, errors, ctx) {
  if (!e || typeof e !== 'object') {
    errors.push(`${where}: effect must be an object`);
    return;
  }
  switch (e.type) {
    case 'instant':
    case 'ongoing':
      if (!EFFECT_TARGETS[e.type].includes(e.target)) errors.push(`${where}: ${e.type} target "${e.target}" invalid`);
      if (!isNum(e.amount)) errors.push(`${where}: amount must be a number`);
      if (e.target === 'assetsPct' && isNum(e.amount) && (e.amount < -1 || e.amount > 1)) errors.push(`${where}: assetsPct must be within -1..1`);
      break;
    case 'timed':
      if (!EFFECT_TARGETS.timed.includes(e.target)) errors.push(`${where}: timed target "${e.target}" invalid`);
      if (!isNum(e.amount)) errors.push(`${where}: amount must be a number`);
      if (!isInt(e.years) || e.years < 1) errors.push(`${where}: timed.years must be an integer >= 1`);
      break;
    case 'delayed':
      if (!isInt(e.years) || e.years < 1) errors.push(`${where}: delayed.years must be an integer >= 1`);
      if (!Array.isArray(e.effects) || e.effects.length === 0) errors.push(`${where}: delayed.effects must be a non-empty array`);
      else e.effects.forEach((ee, i) => validateEffect(ee, `${where}.effects[${i}]`, errors, ctx));
      break;
    case 'schedule':
      if (!isStr(e.event)) errors.push(`${where}: schedule.event must be an event id`);
      else if (!ctx.ids.has(e.event)) errors.push(`${where}: schedule target "${e.event}" does not exist`);
      if (e.years !== undefined && (!isInt(e.years) || e.years < 1)) errors.push(`${where}: schedule.years must be an integer >= 1`);
      break;
    case 'flag':
      if (!isStr(e.flag)) errors.push(`${where}: flag.flag must be a string`);
      if (e.value !== undefined && !isBool(e.value) && !isNum(e.value)) errors.push(`${where}: flag.value must be boolean or number`);
      break;
    case 'npc':
      if (!ctx.npcIds.has(e.npc)) errors.push(`${where}: npc "${e.npc}" does not exist`);
      if (!isInt(e.affinity)) errors.push(`${where}: npc.affinity must be an integer`);
      break;
    case 'npcLeave':
      if (!ctx.npcIds.has(e.npc)) errors.push(`${where}: npc "${e.npc}" does not exist`);
      break;
    case 'portfolio':
      if (!isNum(e.stockShare) || e.stockShare < 0 || e.stockShare > 1) errors.push(`${where}: portfolio.stockShare must be within 0..1`);
      for (const k of ['bondShare', 'cashShare']) {
        if (k in e && (!isNum(e[k]) || e[k] < 0 || e[k] > 1)) errors.push(`${where}: portfolio.${k} must be within 0..1`);
      }
      if ('callback' in e && !isBool(e.callback)) errors.push(`${where}: portfolio.callback must be boolean`);
      break;
    case 'care':
      if (!CARE_MODES.includes(e.mode)) errors.push(`${where}: care.mode must be ${CARE_MODES.join('|')}`);
      break;
    case 'text':
      if (!isStr(e.text)) errors.push(`${where}: text.text must be a non-empty string`);
      break;
    case 'loan':
      // 金額由引擎依今年的缺口算（share = 缺口的幾成）
      if (e.share !== undefined && (!isNum(e.share) || e.share <= 0 || e.share > 1)) errors.push(`${where}: loan.share must be within (0, 1]`);
      if (e.amount !== undefined && (!isNum(e.amount) || e.amount < 0)) errors.push(`${where}: loan.amount must be a number >= 0`);
      break;
    default:
      errors.push(`${where}: unknown effect type "${e.type}"`);
  }
}

function effectCategory(e) {
  if (e.type === 'flag' || e.type === 'schedule') return 'unlock';
  if (e.type === 'delayed') return 'delayed';
  if (e.type === 'npc' || e.type === 'npcLeave' || e.type === 'text') return null;
  if (e.type === 'portfolio') return 'ongoing';
  if (e.type === 'care') return 'ongoing';
  return e.type;
}

function validateEvents(raw, errors, warnings) {
  if (!raw || typeof raw !== 'object') {
    errors.push('events: must be an object {version, npcs, events}');
    return;
  }
  const npcs = Array.isArray(raw.npcs) ? raw.npcs : [];
  if (!Array.isArray(raw.npcs)) errors.push('events.npcs must be an array');
  const npcIds = new Set();
  npcs.forEach((n, i) => {
    const w = `npcs[${i}]`;
    if (!n || !isStr(n.id) || !ID_RE.test(n.id)) errors.push(`${w}: id must match ${ID_RE}`);
    else if (npcIds.has(n.id)) errors.push(`${w}: duplicate npc id "${n.id}"`);
    else npcIds.add(n.id);
    if (!n || !isStr(n.name)) errors.push(`${w}: name must be a string`);
    if (n && n.backgrounds !== undefined && !(Array.isArray(n.backgrounds) && n.backgrounds.length > 0 && n.backgrounds.every((b) => BACKGROUNDS.includes(b)))) {
      errors.push(`${w}: backgrounds must be a non-empty array of ${BACKGROUNDS.join('|')}`);
    }
  });
  if (npcs.length < V.director.npcCount[1]) warnings.push(`npcs: only ${npcs.length} npcs; the engine picks ${V.director.npcCount.join('–')} per game`);
  const events = Array.isArray(raw.events) ? raw.events : [];
  if (!Array.isArray(raw.events)) errors.push('events.events must be an array');
  const ids = new Set();
  const dup = new Set();
  for (const ev of events) {
    if (ev && isStr(ev.id)) {
      if (ids.has(ev.id)) dup.add(ev.id);
      ids.add(ev.id);
    }
  }
  for (const d of dup) errors.push(`events: duplicate id "${d}"`);
  const ctx = { ids, npcIds };
  const edges = new Map();
  const byId = new Map();
  events.forEach((ev, i) => {
    const w = `event ${ev && ev.id ? `"${ev.id}"` : `#${i}`}`;
    if (!ev || typeof ev !== 'object') {
      errors.push(`${w}: must be an object`);
      return;
    }
    byId.set(ev.id, ev);
    if (!isStr(ev.id) || !ID_RE.test(ev.id)) errors.push(`${w}: id must match ${ID_RE}`);
    if (!isStr(ev.title)) errors.push(`${w}: title must be a string`);
    validateText(ev.text, w, errors);
    validateByLifestyle(ev.textByLifestyle, `${w}.textByLifestyle`, errors, (t, ww) => validateText(t, ww, errors));
    if (!SEVERITIES.includes(ev.severity)) errors.push(`${w}: severity must be ${SEVERITIES.join('|')}`);
    if (!RARITIES.includes(ev.rarity)) errors.push(`${w}: rarity must be ${RARITIES.join('|')}`);
    if (!TRIGGERS.includes(ev.trigger)) errors.push(`${w}: trigger must be ${TRIGGERS.join('|')}`);
    if (ev.npc !== undefined && !npcIds.has(ev.npc)) errors.push(`${w}: npc "${ev.npc}" does not exist`);
    if (ev.chainStart !== undefined && !isBool(ev.chainStart)) errors.push(`${w}: chainStart must be boolean`);
    if (ev.weight !== undefined && (!isNum(ev.weight) || ev.weight < 0)) errors.push(`${w}: weight must be a number >= 0`);
    if (ev.cooldown !== undefined && (!isInt(ev.cooldown) || ev.cooldown < 0)) errors.push(`${w}: cooldown must be an integer >= 0`);
    if (ev.once !== undefined && !isBool(ev.once)) errors.push(`${w}: once must be boolean`);
    if (ev.repeat !== undefined && (!isInt(ev.repeat) || ev.repeat < 2)) errors.push(`${w}: repeat must be an integer >= 2`);
    if (ev.repeat !== undefined && ev.once === true) errors.push(`${w}: repeat and once cannot both be set`);
    if (ev.textAgain !== undefined && !isStr(ev.textAgain)) errors.push(`${w}: textAgain must be a string`);
    if (ev.tags !== undefined && !(Array.isArray(ev.tags) && ev.tags.every(isStr))) errors.push(`${w}: tags must be an array of strings`);
    if (ev.enjoyTag !== undefined && !isStr(ev.enjoyTag)) errors.push(`${w}: enjoyTag must be a string`);
    if (ev.source !== undefined && !SOURCES.includes(ev.source)) errors.push(`${w}: source must be ${SOURCES.join('|')}`);
    validateConditions(ev.conditions, w, errors, { npc: ev.npc });
    const opts = Array.isArray(ev.options) ? ev.options : [];
    if (!Array.isArray(ev.options)) errors.push(`${w}: options must be an array`);
    // 救命索（tag lifeline）一次列出四條路：打工、跟孩子借、申請補助、以房養老
    const isLifeline = Array.isArray(ev.tags) && ev.tags.includes('lifeline');
    const want = isLifeline ? LIFELINE_PATHS.length : ev.severity === 'small' ? 2 : 3;
    if (SEVERITIES.includes(ev.severity) && opts.length !== want) errors.push(`${w}: ${ev.severity} event needs ${want} options, has ${opts.length}`);
    const optIds = new Set();
    const cats = new Set();
    const targets = [];
    const isMarket = ev.trigger === 'world' || (Array.isArray(ev.tags) && ev.tags.some((t) => MARKET_TAGS.includes(t)));
    opts.forEach((o, j) => {
      const ow = `${w} option ${o && o.id ? `"${o.id}"` : `#${j}`}`;
      if (!o || typeof o !== 'object') {
        errors.push(`${ow}: must be an object`);
        return;
      }
      if (!isStr(o.id) || !ID_RE.test(o.id)) errors.push(`${ow}: id must match ${ID_RE}`);
      else if (optIds.has(o.id)) errors.push(`${ow}: duplicate option id`);
      else optIds.add(o.id);
      if (!isStr(o.label)) errors.push(`${ow}: label must be a string`);
      if (o.resultText !== undefined && !isStr(o.resultText)) errors.push(`${ow}: resultText must be a string`);
      if (isLifeline && !LIFELINE_PATHS.includes(o.path)) errors.push(`${ow}: lifeline options need path ${LIFELINE_PATHS.join('|')}`);
      if (!isLifeline && o.path !== undefined) errors.push(`${ow}: path is only for lifeline events`);
      validateByLifestyle(o.labelByLifestyle, `${ow}.labelByLifestyle`, errors, (t, ww) => { if (!isStr(t)) errors.push(`${ww}: must be a string`); });
      validateByLifestyle(o.resultTextByLifestyle, `${ow}.resultTextByLifestyle`, errors, (t, ww) => { if (!isStr(t)) errors.push(`${ww}: must be a string`); });
      if (o.effects !== undefined && !Array.isArray(o.effects)) errors.push(`${ow}: effects must be an array`);
      (o.effects || []).forEach((e, k) => validateEffect(e, `${ow} effects[${k}]`, errors, ctx));
      if (o.lockText !== undefined && (!isStr(o.lockText) || !o.lockText.trim())) errors.push(`${ow}: lockText must be a non-empty string`);
      if (o.requires !== undefined) {
        const r = o.requires;
        if (!r || typeof r !== 'object') errors.push(`${ow}: requires must be an object`);
        else for (const k of Object.keys(r)) {
          if (!REQUIRE_KEYS.has(k)) errors.push(`${ow}: unknown requires "${k}" (assets|kids|partner)`);
          else if (k === 'assets' ? !isNum(r[k]) || r[k] < 0 : r[k] !== true) errors.push(`${ow}: requires.${k} must be ${k === 'assets' ? 'a number ≥ 0 (萬)' : 'true'}`);
        }
      }
      const callback = (o.effects || []).some((e) => e && e.type === 'portfolio' && e.callback);
      if (callback && o.reveal === undefined) errors.push(`${ow}: portfolio callback options need reveal.good and reveal.bad (明年年底結算的揭曉文案)`);
      if (o.reveal !== undefined) {
        if (!callback) errors.push(`${ow}: reveal is only for portfolio options with callback`);
        validateReveal(o, ev, ow, errors);
      }
      if (o.dice !== undefined) {
        validateDice(o, ev, ow, errors, ctx);
        cats.add('dice');
      }
      for (const e of allOptionEffects(o)) {
        if (!e || typeof e !== 'object') continue;
        const c = effectCategory(e);
        if (c) cats.add(c);
        if (e.type === 'schedule' && isStr(e.event)) targets.push(e.event);
        if (isMarket && e.type === 'instant' && (e.target === 'assets' || e.target === 'assetsPct')) {
          errors.push(`${ow}: market/world events must not change assets directly (instant ${e.target})`);
        }
        if (e.type === 'portfolio' && o.dice) warnings.push(`${ow}: portfolio options should not roll dice (the next year's market decides)`);
      }
    });
    edges.set(ev.id, targets);
    if ((ev.severity === 'medium' || ev.severity === 'big') && cats.size < 2) {
      warnings.push(`${w}: medium/big events should use at least two effect kinds (uses ${[...cats].join(', ') || 'none'})`);
    }
    if (ev.trigger === 'mandatory' && Array.isArray(ev.tags) && ev.tags.includes('care')) {
      opts.forEach((o) => {
        if (!allOptionEffects(o).some((e) => e && e.type === 'care')) warnings.push(`${w} option "${o.id}": a care event option should set a care mode`);
      });
    }
    if (ev.rarity === 'legend' && ev.trigger !== 'random') warnings.push(`${w}: legend cards are drawn by the yearly legend roll only when trigger is "random"`);
    if (ev.trigger === 'world' && !(Array.isArray(ev.tags) && ev.tags.some((t) => WORLD_TAGS.includes(t))) && !(ev.conditions && ev.conditions.world)) {
      errors.push(`${w}: world events need a tag crash|boom|inflation or conditions.world`);
    }
  });
  // Mandatory events the engine relies on.
  const has = (trigger, tag) => events.some((e) => e && e.trigger === trigger && Array.isArray(e.tags) && e.tags.includes(tag));
  if (!has('mandatory', 'care')) errors.push('events: need at least one event with trigger "mandatory" and tag "care"');
  if (!has('mandatory', 'money_low')) errors.push('events: need at least one event with trigger "mandatory" and tag "money_low"');
  const condKey = { crash: 'stockBelow', boom: 'stockAbove', inflation: 'inflationAbove' };
  for (const tag of WORLD_TAGS) {
    const ok = has('world', tag) || events.some((e) => e && e.trigger === 'world' && e.conditions && e.conditions.world && e.conditions.world[condKey[tag]] !== undefined);
    if (!ok) warnings.push(`events: no world event for "${tag}" (tag or conditions.world.${condKey[tag]})`);
  }
  // Chain reachability: every trigger:"chain" card must be scheduled from a reachable card.
  const reachable = new Set();
  const stack = events.filter((e) => e && e.trigger !== 'chain' && isStr(e.id)).map((e) => e.id);
  while (stack.length) {
    const id = stack.pop();
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const t of edges.get(id) || []) if (!reachable.has(t)) stack.push(t);
  }
  for (const ev of events) {
    if (ev && ev.trigger === 'chain' && !reachable.has(ev.id)) errors.push(`event "${ev.id}": chain node is never scheduled from a reachable event`);
    if (ev && ev.chainStart && ev.trigger !== 'random') warnings.push(`event "${ev.id}": chainStart is meant for random-trigger cards`);
  }
  for (const [from, ts] of edges) for (const t of ts) {
    const target = byId.get(t);
    if (target && target.trigger !== 'chain') warnings.push(`event "${from}": schedules "${t}" whose trigger is "${target.trigger}" (it will still fire as a chain)`);
  }
  // Cycles in the schedule graph where no card is "once" ⇒ could repeat forever.
  const color = new Map();
  const path = [];
  const reported = new Set();
  const dfs = (id) => {
    color.set(id, 1);
    path.push(id);
    for (const t of edges.get(id) || []) {
      if (!byId.has(t)) continue;
      if (color.get(t) === 1) {
        const cyc = path.slice(path.indexOf(t));
        const key = [...cyc].sort().join('>');
        if (!reported.has(key) && !cyc.some((c) => byId.get(c).once === true)) {
          reported.add(key);
          errors.push(`events: schedule cycle without a "once" card: ${cyc.join(' -> ')} -> ${t}`);
        }
      } else if (!color.get(t)) dfs(t);
    }
    path.pop();
    color.set(id, 2);
  };
  for (const id of edges.keys()) if (!color.get(id)) dfs(id);
  return { npcIds };
}

function validateGray(raw, errors, warnings) {
  if (!raw || !Array.isArray(raw.lines)) {
    errors.push('gray: must be {version, lines: [...]}');
    return;
  }
  const ids = new Set();
  raw.lines.forEach((l, i) => {
    const w = `gray ${l && l.id ? `"${l.id}"` : `#${i}`}`;
    if (!l || !isStr(l.id)) errors.push(`${w}: id must be a string`);
    else if (ids.has(l.id)) errors.push(`${w}: duplicate id`);
    else ids.add(l.id);
    if (!l || !isStr(l.text)) errors.push(`${w}: text must be a string`);
    if (!l || !Array.isArray(l.stages) || l.stages.length === 0 || !l.stages.every((s) => STAGES.includes(s))) {
      errors.push(`${w}: stages must be a non-empty array of ${STAGES.join('|')}`);
    }
    if (l && l.kind !== undefined && !GRAY_KINDS.includes(l.kind)) errors.push(`${w}: kind must be ${GRAY_KINDS.join('|')}`);
    if (l) validateConditions(l.conditions, w, errors, { npc: null });
    if (l && l.delta !== undefined) {
      if (!l.delta || typeof l.delta !== 'object') errors.push(`${w}: delta must be an object`);
      else for (const [k, v] of Object.entries(l.delta)) {
        if (!['happiness', 'health'].includes(k)) errors.push(`${w}: delta.${k} invalid (only happiness|health)`);
        else if (!isNum(v)) errors.push(`${w}: delta.${k} must be a number`);
        else if (Math.abs(v) > 2) warnings.push(`${w}: gray delta should be tiny (|${v}| > 2)`);
      }
    }
  });
  for (const st of STAGES) if (!raw.lines.some((l) => l && Array.isArray(l.stages) && l.stages.includes(st) && !l.conditions)) {
    warnings.push(`gray: no unconditional line for stage ${st}`);
  }
}

function validateCodenames(raw, errors) {
  if (!raw || typeof raw !== 'object') {
    errors.push('codenames: must be {adjectives, identities}');
    return;
  }
  for (const k of ['adjectives', 'identities']) {
    if (!Array.isArray(raw[k]) || raw[k].length === 0 || !raw[k].every(isStr)) errors.push(`codenames.${k} must be a non-empty array of strings`);
  }
}

const DEATH_WHEN = new Set(['cause', 'disease', 'flags', 'chose', 'kids', 'partner', 'minAge', 'maxAge', 'moneyOut', 'minAssets']);
const DEATH_CAUSES = ['table', 'health', 'bankrupt'];

/**
 * 結局頁的過世原因（Alex 2026-12-30）：每句要有 {age}；條件只能用 DEATH_WHEN；旗標要真的有事件會設；
 * 提到另一半或孩子，條件要保證他們在；每種結局都要有沒條件也一定抽得到的句子。
 */
function validateDeathLines(lines, errors, events) {
  if (lines === undefined) return errors.push('story.deathLines must be an array (結局頁的過世原因)');
  if (!Array.isArray(lines) || !lines.length) return errors.push('story.deathLines must be a non-empty array');
  const flagsSet = new Set();
  const choices = new Set();
  for (const ev of (events && events.events) || []) for (const o of ev.options || []) {
    choices.add(`${ev.id}.${o.id}`);
    walkEffects(o.effects, (e) => e && e.type === 'flag' && flagsSet.add(e.flag));
    if (o.dice) for (const side of ['good', 'bad']) walkEffects(o.dice[side] && o.dice[side].effects, (e) => e && e.type === 'flag' && flagsSet.add(e.flag));
  }
  const ids = new Set();
  lines.forEach((l, i) => {
    const w = `story.deathLines ${l && l.id ? `"${l.id}"` : `#${i}`}`;
    if (!l || typeof l !== 'object') return errors.push(`${w}: must be an object`);
    if (!isStr(l.id) || !l.id.trim()) errors.push(`${w}: id must be a string`);
    else if (ids.has(l.id)) errors.push(`${w}: duplicate id`);
    else ids.add(l.id);
    if (!isStr(l.text) || !l.text.includes('{age}')) errors.push(`${w}: text must be a string with {age}`);
    if (l.weight !== undefined && !(isNum(l.weight) && l.weight > 0)) errors.push(`${w}: weight must be > 0`);
    const c = l.when || {};
    if (typeof c !== 'object') return errors.push(`${w}: when must be an object`);
    for (const k of Object.keys(c)) if (!DEATH_WHEN.has(k)) errors.push(`${w}: unknown condition "${k}"`);
    if (c.cause !== undefined && !DEATH_CAUSES.includes(c.cause)) errors.push(`${w}: cause must be ${DEATH_CAUSES.join('|')}`);
    if (c.disease !== undefined && c.cause !== 'health') errors.push(`${w}: disease is only for cause health`);
    for (const f of c.flags || []) if (!flagsSet.has(f)) errors.push(`${w}: flag "${f}" is never set by an event`);
    for (const x of c.chose || []) if (!choices.has(x)) errors.push(`${w}: chose "${x}" is not an event option`);
    for (const k of ['kids', 'partner', 'moneyOut']) if (c[k] !== undefined && typeof c[k] !== 'boolean') errors.push(`${w}: ${k} must be true or false`);
    for (const k of ['minAge', 'maxAge', 'minAssets']) if (c[k] !== undefined && !isNum(c[k])) errors.push(`${w}: ${k} must be a number`);
    if (isStr(l.text)) {
      const kidsOk = c.kids === true || (c.flags || []).includes('has_grandchild');
      if (PARTNER_WORDS.test(l.text) && c.partner !== true) errors.push(`${w}: mentions a partner but when.partner is not true`);
      if (KIDS_WORDS.test(l.text) && !kidsOk) errors.push(`${w}: mentions kids or grandkids but when.kids is not true`);
    }
  });
  // 每種結局都有一定抽得到的句子：壽命到了要有沒條件的句子，破產要有孩子在和不在的兩種
  const plain = lines.filter((l) => l && (!l.when || Object.keys(l.when).length === 0));
  if (!plain.length) errors.push('story.deathLines: needs at least one line with no conditions (壽命到了的通用句子)');
  for (const kids of [true, false]) if (!lines.some((l) => l && l.when && l.when.cause === 'bankrupt' && (l.when.kids === undefined || l.when.kids === kids) && Object.keys(l.when).every((k) => k === 'cause' || k === 'kids'))) {
    errors.push(`story.deathLines: needs a bankrupt line for kids=${kids}`);
  }
}

function validateStory(raw, errors, warnings, events) {
  if (!raw || typeof raw !== 'object') {
    errors.push('story: must be an object');
    return;
  }
  if (!raw.endings || typeof raw.endings !== 'object') errors.push('story.endings must be an object');
  else for (const t of Object.keys(ENDING_NAMES)) {
    const e = raw.endings[t];
    if (!e || !isStr(e.name)) errors.push(`story.endings.${t}.name must be a string`);
    if (e && e.lines !== undefined && !(Array.isArray(e.lines) && e.lines.every(isStr))) errors.push(`story.endings.${t}.lines must be an array of strings`);
  }
  if (!raw.reflections || typeof raw.reflections !== 'object') errors.push('story.reflections must be an object');
  else for (const k of ['moneyOutlived', 'youOutlived', 'even']) if (!isStr(raw.reflections[k])) errors.push(`story.reflections.${k} must be a string`);
  if (!raw.story || typeof raw.story !== 'object') errors.push('story.story must be an object');
  else for (const k of ['biggestMoney', 'bestSpend', 'longestBond', 'missed']) {
    const v = raw.story[k];
    if (v === undefined) warnings.push(`story.story.${k} missing`);
    else if (!(Array.isArray(v) && v.every(isStr))) errors.push(`story.story.${k} must be an array of strings`);
  }
  validateDeathLines(raw.deathLines, errors, events);
}

/** @returns {{ok: boolean, errors: string[], warnings: string[]}} */
export function validateLibrary(raw) {
  const errors = [];
  const warnings = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['library must be {events, gray, codenames, story}'], warnings };
  validateEvents(raw.events, errors, warnings);
  validateGray(raw.gray, errors, warnings);
  validateCodenames(raw.codenames, errors);
  validateStory(raw.story, errors, warnings, raw.events);
  return { ok: errors.length === 0, errors, warnings };
}
