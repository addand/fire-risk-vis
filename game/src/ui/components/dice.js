// 結果畫面：確定效果的膠囊標籤、風險檢定（d100 條＋指針）、0.5 秒開獎，紀錄裡的短膠囊。
// Alex 2026-12-30：每一骰都分好結果、壞結果兩條路，各有自己的故事；先給結果標題，再給故事和效果。
import { h } from '../shared/dom.js';
import { signed } from '../shared/format.js';

const REVEAL_MS = 500;
const revealed = new Set(); // 已經開過獎的結果，重畫時不再重播

/** 一個效果膠囊：💰 −2 萬、😊 −2、❤ −1。 */
function badge(kind, text) {
  return h('span', { class: `fx-badge fx-${kind}`, testid: 'fx-badge', 'data-kind': kind }, text);
}

/** 依變化做膠囊：錢（萬）、幸福、健康；沒花錢但財富指數動了才顯示財富指數。 */
export function effectBadges(deltas = {}, money = 0) {
  const out = [];
  const m = Math.round((money || 0) * 10) / 10;
  if (Math.abs(m) >= 0.05) out.push(badge(m < 0 ? 'money-down' : 'money-up', `💰 ${m < 0 ? '−' : '+'}${fmt(Math.abs(m))} 萬`));
  else if (Math.round(deltas.wealth || 0) !== 0) out.push(badge(deltas.wealth < 0 ? 'money-down' : 'money-up', `💰 財富 ${signed(deltas.wealth)}`));
  if (Math.round(deltas.happiness || 0) !== 0) out.push(badge(deltas.happiness < 0 ? 'happy-down' : 'happy-up', `😊 ${signed(deltas.happiness)}`));
  if (Math.round(deltas.health || 0) !== 0) out.push(badge(deltas.health < 0 ? 'health-down' : 'health-up', `❤ ${signed(deltas.health)}`));
  return out;
}

/** 「花 2 萬、幸福 −2」，給紀錄用的一行字。 */
export function effectWords(deltas = {}, money = 0) {
  const parts = [];
  const m = Math.round((money || 0) * 10) / 10;
  if (Math.abs(m) >= 0.05) parts.push(m < 0 ? `花 ${fmt(-m)} 萬` : `多了 ${fmt(m)} 萬`);
  else if (Math.round(deltas.wealth || 0) !== 0) parts.push(`財富 ${signed(deltas.wealth)}`);
  if (Math.round(deltas.happiness || 0) !== 0) parts.push(`幸福 ${signed(deltas.happiness)}`);
  if (Math.round(deltas.health || 0) !== 0) parts.push(`健康 ${signed(deltas.health)}`);
  return parts.join('、');
}

function fmt(v) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** 好結果 good、壞結果 bad。 */
export function diceTone(dice) {
  return dice.good ? 'good' : 'bad';
}

/** 大字結果：好結果或壞結果的標題，例如「神清氣爽」「心情很差」（Alex 2026-12-30）。 */
export function diceHeadline(dice) {
  return dice.title || (dice.good ? '好結果' : '壞結果');
}

/** 標題：🎲 這一骰：會往哪邊走（好結果 70%）。 */
export function diceLabel(dice) {
  return `🎲 這一骰：會往哪邊走（好結果 ${Math.round(dice.p * 100)}%）`;
}

/** 紀錄裡的短膠囊：🎲 好結果・神清氣爽（70%）。 */
export function diceChipText(dice) {
  const pct = Math.round(dice.p * 100);
  return `🎲 ${dice.good ? '好結果' : '壞結果'}・${diceHeadline(dice)}（${dice.good ? pct : 100 - pct}%）`;
}

/**
 * 風險檢定區塊。key 用來記住已經開過獎；animate=false（測試、最快速度、減少動態）直接顯示結果。
 */
export function diceBlock(dice, { key = '', animate = false, revealMs = REVEAL_MS } = {}) {
  const pct = Math.round(dice.p * 100);
  const tone = diceTone(dice);
  // 1..pct 是好結果，pct+1..100 是壞結果
  const roll = Number.isFinite(dice.roll) ? dice.roll : dice.good ? Math.max(1, Math.round(pct / 2)) : Math.round((pct + 100) / 2);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const play = animate && !reduce && key && !revealed.has(key);
  if (key) revealed.add(key);

  const pointer = h('span', { class: 'roll-pointer', style: `left: ${play ? 0 : roll - 0.5}%; transition-duration: ${revealMs}ms` }, h('span', { class: 'roll-bubble', testid: 'dice-roll' }, String(roll)));
  const bar = h(
    'div',
    { class: 'roll-bar', role: 'img', 'aria-label': `擲出 ${roll}，${dice.good ? `落在好結果 1 到 ${pct}` : `落在壞結果 ${pct + 1} 到 100`}` },
    h('span', { class: 'roll-zone zone-good', style: `width: ${pct}%` }),
    h('span', { class: 'roll-zone zone-bad rest', style: `width: ${100 - pct}%` }),
    h('span', { class: 'roll-threshold', style: `left: ${pct}%` }),
    pointer,
  );
  const scale = h(
    'div',
    { class: 'roll-scale' },
    h('span', { class: 'scale-a zone-text-good' }, `好結果 1–${pct}`),
    // 門檻數字靠近兩端時會和範圍文字疊在一起（Alex 2026-12-30：好運 1–2020），範圍文字已經寫了，就不另外標
    pct >= 30 && pct <= 70 ? h('span', { class: 'scale-mid', testid: 'scale-mid', style: `left: ${pct}%` }, String(pct)) : null,
    h('span', { class: 'scale-b zone-text-bad' }, `壞結果 ${pct + 1}–100`),
  );
  const words = [dice.text, ...(dice.notes || [])].filter(Boolean).join(' ');
  const after = h(
    'div',
    { class: 'roll-after' },
    h('p', { class: 'roll-headline', testid: 'dice-headline' }, diceHeadline(dice)),
    words ? h('p', { class: 'roll-words' }, words) : null,
    h('div', { class: 'fx-row', testid: 'dice-effect' }, ...(effectBadges(dice.deltas, dice.money).length ? effectBadges(dice.deltas, dice.money) : [h('span', { class: 'fx-none' }, dice.later ? '幾年後才會看到' : '這次沒有影響')])),
  );
  const block = h(
    'section',
    { class: `roll-block tone-${tone}${play ? ' rolling' : ' done'}`, testid: 'dice-block', 'data-tone': tone, 'data-roll': String(roll) },
    h('p', { class: 'roll-label', testid: 'dice-tag' }, diceLabel(dice)),
    after,
    bar,
    scale,
  );
  if (play) {
    // 下一幀把指針滑到擲出的點；0.5 秒後停下、閃一下、跳出結果
    requestAnimationFrame(() => requestAnimationFrame(() => (pointer.style.left = `${roll - 0.5}%`)));
    setTimeout(() => {
      block.classList.remove('rolling');
      block.classList.add('done', 'flash');
    }, revealMs);
  }
  return block;
}

/** 揭曉條的刻度：和沒改配置比，差到付完支出後資產的 10% 就到底（至少 1 萬）。 */
export function revealPos(reveal) {
  const scale = Math.max(1, 0.1 * (reveal.base || 0));
  const x = Math.max(-1, Math.min(1, (reveal.delta || 0) / scale));
  return 50 + x * 45;
}

/** 揭曉的金額：+12 萬／−8 萬（和沒改配置比）。 */
export function revealMoneyText(reveal) {
  return `${reveal.delta >= 0 ? '+' : '−'}${reveal.nText} 萬`;
}

/**
 * 「明年見真章」的揭曉（Alex 2026-12-30）：去年換股比的決定，今年年底結算時開獎。
 * 長得跟擲骰一樣：先跳結果標題（賭對了！／賭輸了），再給故事和差多少；條的左邊是賭輸、右邊是賭對，指針從中間滑到這一年的差額。
 */
export function revealBlock(reveal, { key = '', animate = false, revealMs = REVEAL_MS } = {}) {
  const tone = reveal.good ? 'good' : 'bad';
  const pos = revealPos(reveal);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const play = animate && !reduce && key && !revealed.has(key);
  if (key) revealed.add(key);
  const money = revealMoneyText(reveal);
  const pointer = h('span', { class: 'roll-pointer', style: `left: ${play ? 50 : pos}%; transition-duration: ${revealMs}ms` }, h('span', { class: 'roll-bubble', testid: 'reveal-roll' }, money));
  const bar = h(
    'div',
    { class: 'roll-bar', role: 'img', 'aria-label': `和沒改配置比${reveal.delta >= 0 ? '多了' : '少了'} ${reveal.nText} 萬` },
    h('span', { class: 'roll-zone zone-bad', style: 'width: 50%' }),
    h('span', { class: 'roll-zone zone-good rest', style: 'width: 50%' }),
    h('span', { class: 'roll-threshold', style: 'left: 50%' }),
    pointer,
  );
  const scale = h('div', { class: 'roll-scale' }, h('span', { class: 'scale-a zone-text-bad' }, '賭輸了（少了）'), h('span', { class: 'scale-b zone-text-good' }, '（多了）賭對了'));
  const block = h(
    'section',
    { class: `roll-block reveal-block tone-${tone}${play ? ' rolling' : ' done'}`, testid: 'reveal-block', 'data-tone': tone },
    h('p', { class: 'roll-label', testid: 'reveal-tag' }, `📈 揭曉：你 ${reveal.age} 歲的決定（今年股市 ${reveal.pctText}）`),
    h(
      'div',
      { class: 'roll-after' },
      h('p', { class: 'roll-headline', testid: 'reveal-headline' }, reveal.title),
      h('p', { class: 'roll-words', testid: 'reveal-words' }, reveal.text),
      h('div', { class: 'fx-row' }, h('span', { class: `fx-badge fx-${reveal.delta >= 0 ? 'money-up' : 'money-down'}`, testid: 'reveal-money' }, `💰 ${money}（跟沒改配置比）`)),
    ),
    bar,
    scale,
  );
  if (play) {
    requestAnimationFrame(() => requestAnimationFrame(() => (pointer.style.left = `${pos}%`)));
    setTimeout(() => {
      block.classList.remove('rolling');
      block.classList.add('done', 'flash');
    }, revealMs);
  }
  return block;
}
