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
