/** 事件文字：依生活等級、依年齡挑版本，填佔位符。 */
import { lifestyleOf } from '../core/finance.js';

/** 依生活等級挑版本：obj[field + 'ByLifestyle'][等級] 有就用它，否則用 obj[field]。 */
export function byLifestyle(obj, field, state) {
  const v = obj && obj[`${field}ByLifestyle`];
  const k = state.lifestyle ?? lifestyleOf(state);
  return v && v[k] !== undefined ? v[k] : obj[field];
}

/** 依年齡挑事件文字：text 可以是字串，或 { "60": …, "75": … }（到了那個年齡起用）。 */
export function textFor(text, age) {
  if (typeof text === 'string') return text;
  const keys = Object.keys(text).map(Number).sort((a, b) => a - b);
  let k = keys[0];
  for (const kk of keys) if (age >= kk) k = kk;
  return text[String(k)];
}

/** 把 {age}、{stockPct} 這類佔位符換成數字；沒給的保留原樣。 */
export function fillTemplate(t, vars) {
  return t.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

/** 家庭樣子：有伴侶且有兒女 partner_kids、僅兒女 kids、僅伴侶 partner、獨居 solo（另一半走了就不算有伴侶）。 */
export function familyKind(state) {
  const partner = !!(state.family && state.family.partner && state.family.partnerAlive !== false);
  const kids = !!(state.family && state.family.kids);
  return partner && kids ? 'partner_kids' : kids ? 'kids' : partner ? 'partner' : 'solo';
}

/** 擲骰結果的文字依家庭挑（Alex 2026-12-30）：先找這個家庭的版本，沒有就用通用 text。
 * 有伴侶且有兒女的家庭沒有專屬版本時，退到「僅兒女」、再退到「僅伴侶」，
 * 因為這兩個版本講到的人都在。 */
export const FAMILY_FALLBACK = { partner_kids: ['partner_kids', 'kids', 'partner'], kids: ['kids'], partner: ['partner'], solo: ['solo'] };
export function diceTextFor(side, state) {
  const v = side && side.textByFamily;
  if (v) for (const k of FAMILY_FALLBACK[familyKind(state)]) if (v[k]) return v[k];
  return side ? side.text : null;
}
