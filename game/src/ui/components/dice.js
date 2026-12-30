// 結果畫面：確定效果的膠囊標籤、風險檢定（d100 條＋指針）、0.5 秒開獎，紀錄裡的短膠囊。
// Alex 2026-12-30 確認的樣子：先給情緒結果（逃過一劫！），再給規則（風險檢定 40%・熱水器又壞）。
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

/** 好運 good、壞運 bad、普通 even。 */
export function diceTone(dice) {
  return dice.lucky === true ? 'good' : dice.lucky === false ? 'bad' : 'even';
}

/** 機率那一邊（success）是壞事、好事還是說不上。 */
function stakeTone(dice) {
  if (dice.lucky === null || dice.lucky === undefined) return 'even';
  const successGood = dice.success ? dice.lucky : !dice.lucky;
  return successGood ? 'good' : 'bad';
}

/** 運氣好的那一邊，其實還是小扣了一點：寫「還好，只是…」，不要寫逃過一劫配一個 −1（Alex 2026-12-30）。 */
function smallLoss(dice) {
  const d = dice.deltas || {};
  if (Math.round(d.happiness || 0) < 0) return '還好，只是小小不開心';
  if (Math.round(d.health || 0) < 0) return '還好，只是有點累';
  if ((dice.money || 0) <= -0.05) return '還好，只花了一點小錢';
  return '';
}

/** 大字結果：逃過一劫！／好運！／運氣不好…／可惜，沒中。 */
export function diceHeadline(dice) {
  if (dice.lucky === true && smallLoss(dice)) return smallLoss(dice);
  if (dice.lucky === true) return dice.success ? '好運！' : '逃過一劫！';
  if (dice.lucky === false) return dice.success ? '運氣不好…' : '可惜，沒中';
  return dice.success ? '發生了' : '沒發生';
}

/** 標題寫明骰的是什麼：🎲 這一骰：「熱水器又壞」的機率 40%（Alex 2026-12-30：看不出在骰什麼）。 */
export function diceLabel(dice) {
  const pct = Math.round(dice.p * 100);
  if (dice.stake) return `🎲 這一骰：「${dice.stake}」的機率 ${pct}%`;
  const kind = stakeTone(dice) === 'bad' ? '風險檢定' : stakeTone(dice) === 'good' ? '好運檢定' : '機率檢定';
  return `🎲 ${kind} ${pct}%`;
}

/** 紀錄裡的短膠囊：🎲 逃過熱水器又壞（40%）。 */
export function diceChipText(dice) {
  const pct = Math.round(dice.p * 100);
  const stake = dice.stake || '擲骰';
  let head;
  if (dice.success) head = stake;
  else head = stakeTone(dice) === 'bad' ? `逃過${stake}` : `沒中「${stake}」`;
  return `🎲 ${head}（${pct}%）`;
}

/**
 * 風險檢定區塊。key 用來記住已經開過獎；animate=false（測試、最快速度、減少動態）直接顯示結果。
 */
export function diceBlock(dice, { key = '', animate = false, revealMs = REVEAL_MS } = {}) {
  const pct = Math.round(dice.p * 100);
  const tone = diceTone(dice);
  const zone = stakeTone(dice); // success 區（1..pct）的顏色
  const roll = Number.isFinite(dice.roll) ? dice.roll : dice.success ? Math.max(1, Math.round(pct / 2)) : Math.round((pct + 100) / 2);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const play = animate && !reduce && key && !revealed.has(key);
  if (key) revealed.add(key);

  const zoneName = (z, a, b) => `${z === 'bad' ? '危險' : z === 'good' ? '好運' : '發生'} ${a}–${b}`;
  const otherName = (z, a, b) => `${z === 'bad' ? '安全' : z === 'good' ? '沒中' : '不發生'} ${a}–${b}`;
  const pointer = h('span', { class: 'roll-pointer', style: `left: ${play ? 0 : roll - 0.5}%; transition-duration: ${revealMs}ms` }, h('span', { class: 'roll-bubble', testid: 'dice-roll' }, String(roll)));
  const bar = h(
    'div',
    { class: 'roll-bar', role: 'img', 'aria-label': `擲出 ${roll}，${dice.success ? `落在 1 到 ${pct}` : `落在 ${pct + 1} 到 100`}` },
    h('span', { class: `roll-zone zone-${zone}`, style: `width: ${pct}%` }),
    h('span', { class: `roll-zone zone-${zone === 'bad' ? 'good' : zone === 'good' ? 'bad' : 'even'} rest`, style: `width: ${100 - pct}%` }),
    h('span', { class: 'roll-threshold', style: `left: ${pct}%` }),
    pointer,
  );
  const scale = h(
    'div',
    { class: 'roll-scale' },
    h('span', { class: `scale-a zone-text-${zone}` }, zoneName(zone, 1, pct)),
    // 門檻數字靠近兩端時會和範圍文字疊在一起（Alex 2026-12-30：好運 1–2020），範圍文字已經寫了，就不另外標
    pct >= 30 && pct <= 70 ? h('span', { class: 'scale-mid', testid: 'scale-mid', style: `left: ${pct}%` }, String(pct)) : null,
    h('span', { class: `scale-b zone-text-${zone === 'bad' ? 'good' : zone === 'good' ? 'bad' : 'even'}` }, otherName(zone, pct + 1, 100)),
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
