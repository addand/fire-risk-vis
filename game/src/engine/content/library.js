/**
 * 事件庫驗證與載入（events / gray / codenames / story）。
 * validateLibrary 收集「所有」問題：errors 會讓 loadLibrary 丟錯；warnings 是設計準則，不擋載入。
 */
import { V, STAGES, ENDING_NAMES } from '../config/assumptions.js';

export const SEVERITIES = ['small', 'medium', 'big'];
export const RARITIES = ['common', 'uncommon', 'rare', 'legend'];
export const TRIGGERS = ['random', 'threshold', 'world', 'chain', 'mandatory'];
export const SOURCES = ['history', 'official', 'calibrated', 'assumption', 'narrative', 'scenario'];
export const CARE_MODES = ['aide', 'facility', 'family'];
export const BACKGROUNDS = ['capable', 'eager', 'broke'];
export const GRAY_KINDS = ['humor', 'time', 'callback', 'quiet'];
export const FAMILY = ['single', 'single_kids', 'partner', 'partner_kids'];
export const PORTFOLIOS = ['conservative', 'balanced', 'aggressive'];
export const WORLD_TAGS = ['crash', 'boom', 'inflation'];
export const MARKET_TAGS = ['crash', 'boom', 'inflation', 'market'];

const EFFECT_TARGETS = {
  instant: ['happiness', 'health', 'assets', 'assetsPct'],
  ongoing: ['annualSpend', 'extraIncome', 'annualSpendPct'],
  timed: ['annualSpendPct', 'extraIncome', 'happinessPerYear', 'healthPerYear', 'healthDecayMult'],
};
const COND_KEYS = new Set([
  'minAge', 'maxAge', 'home', 'kids', 'partner', 'partnerAlive', 'portfolio', 'insurance', 'min', 'max',
  'flags', 'notFlags', 'npcAffinity', 'npcBackground', 'world', 'moneyOut', 'care', 'lifestyle',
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
  for (const k of ['kids', 'partner', 'partnerAlive', 'insurance', 'moneyOut']) {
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

/** 一個選項所有效果（確定、擲骰成功、擲骰失敗）。 */
export function allOptionEffects(opt) {
  const out = [];
  walkEffects(opt.effects, (e) => out.push(e));
  if (opt.dice) {
    walkEffects(opt.dice.success && opt.dice.success.effects, (e) => out.push(e));
    walkEffects(opt.dice.fail && opt.dice.fail.effects, (e) => out.push(e));
  }
  return out;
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
    const want = ev.severity === 'small' ? 2 : 3;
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
      validateByLifestyle(o.labelByLifestyle, `${ow}.labelByLifestyle`, errors, (t, ww) => { if (!isStr(t)) errors.push(`${ww}: must be a string`); });
      validateByLifestyle(o.resultTextByLifestyle, `${ow}.resultTextByLifestyle`, errors, (t, ww) => { if (!isStr(t)) errors.push(`${ww}: must be a string`); });
      if (o.effects !== undefined && !Array.isArray(o.effects)) errors.push(`${ow}: effects must be an array`);
      (o.effects || []).forEach((e, k) => validateEffect(e, `${ow} effects[${k}]`, errors, ctx));
      if (o.dice !== undefined) {
        const d = o.dice;
        if (!d || typeof d !== 'object') errors.push(`${ow}: dice must be an object`);
        else {
          if (!isNum(d.p) || d.p < 0 || d.p > 1) errors.push(`${ow}: dice.p must be within 0..1`);
          if (!isStr(d.stake) || !d.stake.trim()) errors.push(`${ow}: dice.stake must say what is rolled for (the success side), e.g. 熱水器又壞`);
          for (const side of ['success', 'fail']) {
            const s = d[side];
            if (s === undefined) continue;
            if (!s || typeof s !== 'object') errors.push(`${ow}: dice.${side} must be an object`);
            else {
              if (s.text !== undefined && !isStr(s.text)) errors.push(`${ow}: dice.${side}.text must be a string`);
              if (s.effects !== undefined && !Array.isArray(s.effects)) errors.push(`${ow}: dice.${side}.effects must be an array`);
              (s.effects || []).forEach((e, k) => validateEffect(e, `${ow} dice.${side}.effects[${k}]`, errors, ctx));
            }
          }
          if (!d.success && !d.fail) errors.push(`${ow}: dice needs success or fail`);
          cats.add('dice');
        }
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

function validateStory(raw, errors, warnings) {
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
}

/** @returns {{ok: boolean, errors: string[], warnings: string[]}} */
export function validateLibrary(raw) {
  const errors = [];
  const warnings = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['library must be {events, gray, codenames, story}'], warnings };
  validateEvents(raw.events, errors, warnings);
  validateGray(raw.gray, errors, warnings);
  validateCodenames(raw.codenames, errors);
  validateStory(raw.story, errors, warnings);
  return { ok: errors.length === 0, errors, warnings };
}

function hasTag(card, tag) {
  return card.tags.includes(tag);
}

/** 驗證並整理；有錯就丟 Error（訊息列出所有問題）。 */
export function loadLibrary(raw) {
  const res = validateLibrary(raw);
  if (!res.ok) {
    const err = new Error(`Invalid game library (${res.errors.length} problems):\n- ${res.errors.join('\n- ')}`);
    err.errors = res.errors;
    throw err;
  }
  const events = raw.events.events.map((e) => ({
    ...e,
    tags: e.tags ? e.tags.slice() : [],
    conditions: e.conditions || {},
    weight: e.weight === undefined ? 1 : e.weight,
    cooldown: e.cooldown === undefined ? (e.trigger === 'random' ? V.director.randomCooldown : 0) : e.cooldown,
    // 選擇題預設一局只出一次；寫了 repeat 的卡（年年會有的小事）最多出 repeat 次
    once: e.once === true || (e.repeat === undefined && ['random', 'world', 'threshold'].includes(e.trigger)),
    maxRepeat: e.repeat === undefined ? 0 : e.repeat,
  }));
  const byId = Object.fromEntries(events.map((e) => [e.id, e]));
  const lib = {
    npcs: raw.events.npcs.map((n) => ({ ...n })),
    events,
    byId,
    gray: raw.gray.lines.map((l) => ({ ...l, conditions: l.conditions || null, kind: l.kind || 'quiet' })),
    codenames: raw.codenames,
    story: raw.story,
    warnings: res.warnings,
    pools: {
      random: events.filter((e) => e.trigger === 'random' && e.rarity !== 'legend'),
      legend: events.filter((e) => e.trigger === 'random' && e.rarity === 'legend'),
      world: events.filter((e) => e.trigger === 'world'),
      threshold: events.filter((e) => e.trigger === 'threshold'),
      care: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'care')),
      moneyLow: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'money_low')),
      partnerLoss: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'partner_loss')),
    },
  };
  return lib;
}
