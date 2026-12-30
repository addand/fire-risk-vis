// Render the engine's ASSUMPTIONS object (Chinese descriptions) without knowing its exact shape.
import { h } from '../shared/dom.js';

const TEXT_KEYS = ['zh', 'text', 'desc', 'description', 'explain', 'summary'];
const GROUP_NAMES = {
  market: '市場與報酬', income: '收入與勞保', spending: '開銷、健保、醫療與照顧', preRetire: '退休前', health: '健康',
  happiness: '幸福', wealth: '財富', life: '壽命', director: '事件怎麼出現',
};
const LABEL_KEYS = ['label', 'name', 'title'];

function pick(obj, keys) {
  for (const k of keys) if (typeof obj[k] === 'string') return obj[k];
  return null;
}

function fmtValue(v) {
  if (typeof v === 'number') return String(Math.round(v * 10000) / 10000);
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) return v.join('、');
  return null;
}

function item(key, v, depth) {
  if (v === null || v === undefined || typeof v === 'function') return null;
  const simple = fmtValue(v);
  if (simple !== null) return h('li', {}, /^[a-zA-Z_]\w*$/.test(key) && typeof v === 'string' ? v : `${key}：${simple}`);
  if (typeof v === 'object') {
    const label = pick(v, LABEL_KEYS);
    const text = pick(v, TEXT_KEYS);
    const note = typeof v.note === 'string' && v.note ? v.note : null;
    if ('label' in v || 'value' in v) {
      if (!label && !text) return null; // e.g. a value-only companion constant
      return h('li', {}, label || '', text ? `：${text}` : null, note ? h('span', { class: 'quiet' }, `（${note}）`) : null);
    }
    if (depth > 2) return null;
    const children = Object.entries(v).map(([k, x]) => item(k, x, depth + 1)).filter(Boolean);
    if (!children.length) return null;
    return h('li', { class: 'assume-group' }, h('strong', {}, GROUP_NAMES[key] || key), h('ul', {}, children));
  }
  return null;
}

export function assumptionsList(ASSUMPTIONS) {
  if (!ASSUMPTIONS || typeof ASSUMPTIONS !== 'object') {
    return h('p', { class: 'quiet' }, '假設說明載入中。');
  }
  const entries = Array.isArray(ASSUMPTIONS) ? ASSUMPTIONS.map((x, i) => [String(i), x]) : Object.entries(ASSUMPTIONS);
  return h('ul', { class: 'assumptions-list' }, entries.map(([k, v]) => item(k, v, 0)).filter(Boolean));
}
