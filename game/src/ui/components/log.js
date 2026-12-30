// 退休紀錄 timeline: newest year on top and largest, older years smaller.
import { h, clear } from '../shared/dom.js';
import { deltaLine, RARITY_LABELS, LIFESTYLE_LABELS } from '../shared/format.js';
import { effectWords, diceChipText, diceTone } from './dice.js';

function sumDeltas(entries) {
  const out = { wealth: 0, health: 0, happiness: 0 };
  for (const e of entries) for (const k of Object.keys(out)) out[k] += (e.deltas && e.deltas[k]) || 0;
  return out;
}

function entryNode(e) {
  const sev = e.severity || (e.kind === 'gray' ? 'gray' : e.kind);
  const cls = ['log-entry', `kind-${e.kind}`, `sev-${sev}`];
  if (e.severity === 'big') cls.push('big');
  if (e.marker === 'crash') cls.push('crash');
  if (e.rarity === 'rare' || e.rarity === 'legend') cls.push(`rarity-${e.rarity}`);
  const rarity = RARITY_LABELS[e.rarity];
  return h(
    'li',
    { class: cls.join(' '), testid: 'log-entry', 'data-kind': e.kind, 'data-severity': sev, 'data-event-id': e.eventId },
    rarity ? h('span', { class: `rarity-tag rarity-${e.rarity}` }, rarity) : null,
    e.title && e.kind !== 'gray' ? h('strong', { class: 'log-title' }, e.title) : null,
    h('span', { class: 'log-text' }, e.text),
    ...decisionLines(e),
  );
}

/**
 * Render the timeline. `inline` (optional node) is placed in the newest year group (small-event choice).
 */
/** 「這一年花了 62 萬（生活 44 萬）・精打細算的日子」：總支出含房租房貸、醫療、保險、照顧；生活等級只看生活花費。 */
export function spendLine(hist) {
  const total = Math.round(hist.spending);
  const living = Number.isFinite(hist.living) ? Math.round(hist.living) : null;
  const tier = hist.lifestyle ? `・${LIFESTYLE_LABELS[hist.lifestyle]}的日子` : '';
  // 錢不夠的年份：先少花非必要的生活費，連基本開銷都不夠的部分是借來的（記成欠款）
  const borrowed = Math.round(hist.borrowed || 0);
  const lender = hist.lender || '家人';
  if (borrowed > 0) {
    const cutPart = (hist.gap || 0) > 0.5 ? `，生活費先少花 ${Math.round(hist.gap)} 萬` : '';
    return `這一年要 ${Math.round(hist.need)} 萬${cutPart}，還差的 ${borrowed} 萬跟${lender}借，欠款共 ${Math.round(hist.debt || 0)} 萬${tier}`;
  }
  if ((hist.gap || 0) > 0.5 && Number.isFinite(hist.need)) {
    return `這一年只花得起 ${total} 萬，原本要 ${Math.round(hist.need)} 萬，少了 ${Math.round(hist.gap)} 萬${tier}`;
  }
  const detail = living !== null && living !== total ? `（生活 ${living} 萬）` : '';
  return `這一年花了 ${total} 萬${detail}${tier}`;
}

/** 紀錄裡的決定：「叫師傅來修：花 2 萬、幸福 −2」，下面一顆短膠囊「🎲 逃過熱水器又壞（40%）」。 */
function decisionLines(e) {
  if (!e.choice) return e.resultText ? [h('span', { class: 'log-result' }, e.resultText)] : [];
  const split = e.sureText !== undefined;
  const sure = split ? effectWords(e.sureDeltas, e.sureMoney ?? 0) : effectWords(e.deltas, e.money);
  const out = [h('span', { class: 'log-choice' }, `${e.choice.label}${sure ? `：${sure}` : ''}`)];
  const text = split ? e.sureText : e.resultText;
  if (text) out.push(h('span', { class: 'log-result' }, text));
  if (e.dice) {
    const d = e.dice;
    const moved = effectWords(d.deltas, d.money);
    out.push(h('span', { class: `dice-chip tone-${diceTone(d)}`, testid: 'dice-chip' }, `${diceChipText(d)}${moved ? `：${moved}` : ''}`));
    if (d.text) out.push(h('span', { class: 'log-result' }, d.text));
  }
  return out;
}

/**
 * opts.limit：只列最近幾年（其餘收進「看全部」）；opts.expanded、opts.onToggle 控制展開。
 */
export function renderLog(container, state, inline = null, opts = {}) {
  clear(container);
  const groups = new Map();
  for (const e of state.log || []) {
    const key = e.yearIndex ?? -1;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const histByYear = new Map((state.history || []).map((x) => [x.yearIndex, x]));
  const current = (state.history || []).at(-1);
  // 最新的一年即使沒有事件也列出來，至少有「這一年花了多少」
  if (current && !groups.has(current.yearIndex)) groups.set(current.yearIndex, []);
  const allKeys = [...groups.keys()].sort((a, b) => b - a);
  const limit = opts.limit && !opts.expanded ? opts.limit : Infinity;
  const keys = allKeys.slice(0, limit);
  const list = h('ol', { class: 'log-list', reversed: true });
  keys.forEach((k, i) => {
    const entries = groups.get(k);
    const hist = histByYear.get(k);
    const falling = entries.some((e) => e.marker === 'crash') || (hist && typeof hist.realReturn === 'number' && hist.realReturn <= -0.1);
    // 選擇的效果寫在選擇那一行；這裡只加總其他的（灰字、系統事件），同一個數字不寫兩次
    const moved = deltaLine(sumDeltas(entries.filter((e) => e.kind !== 'decision')));
    const age = entries[0]?.age ?? hist?.age;
    const cls = ['log-year', i === 0 ? 'latest' : 'older', i > 6 ? 'faded' : '', falling ? 'falling' : ''].filter(Boolean).join(' ');
    list.append(
      h(
        'li',
        { class: cls, 'data-year-index': k },
        h('span', { class: 'log-age' }, age !== undefined ? `${age} 歲` : ''),
        h(
          'div',
          { class: 'log-body' },
          h('ul', { class: 'log-entries' }, entries.map(entryNode)),
          moved ? h('span', { class: 'log-moved' }, moved) : null,
          hist && Number.isFinite(hist.spending)
            ? h('span', { class: 'log-spend', testid: 'log-spend', 'data-lifestyle': hist.lifestyle || '' }, spendLine(hist))
            : null,
          i === 0 && inline ? inline : null,
        ),
      ),
    );
  });
  if (!keys.length && inline) list.append(h('li', { class: 'log-year latest' }, h('div', { class: 'log-body' }, inline)));
  container.append(list);
  if (opts.limit && allKeys.length > opts.limit) {
    container.append(
      h(
        'button',
        { type: 'button', class: 'log-all', testid: 'btn-log-all', 'aria-expanded': String(!!opts.expanded), on: { click: () => opts.onToggle?.() } },
        opts.expanded ? '收起，只看最近 3 年' : `看全部（還有 ${allKeys.length - opts.limit} 年）`,
      ),
    );
  }
}
