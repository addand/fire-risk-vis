/** 載入事件庫：先驗證，再補預設值、建索引和各觸發方式的事件池。 */
import { V } from '../config/assumptions.js';
import { validateLibrary } from './schema.js';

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
      depleted: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'depleted')),
      lifeline: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'lifeline')),
      partnerLoss: events.filter((e) => e.trigger === 'mandatory' && hasTag(e, 'partner_loss')),
    },
  };
  return lib;
}
