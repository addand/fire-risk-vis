/** 決定：導演選中的事件變成待決定（setPending）、照選項套用效果（applyChoice）、一局結束（finish）。
 * 每個函式都拿 g = { state, library, market, world }，直接改 g.state。 */
import { V, clampIndex } from '../config/assumptions.js';
import { streamFor } from '../core/streams.js';
import { wealthScore } from '../core/finance.js';
import { applyEffects, makeCtx } from '../rules/effects.js';
import { optionHints, optionHasFuture } from '../rules/hints.js';
import { worldCats } from '../rules/director.js';
import { textFor, byLifestyle, fillTemplate } from '../content/text.js';
import { computeEnding } from '../rules/ending.js';
import { round1, fmtMoney, snap, diff } from './util.js';
import { logEntry, textVars } from './log.js';
import { healthEnds } from './fate.js';
import { estimateForBots, walletCheck, diceLuck, laterEffects, hasDelayed } from './options.js';
import { materialize, useLifeline } from '../rules/survival.js';

/** 一局結束：算結局、清掉待決定。 */
export function finish(g) {
  const { state, library } = g;
  state.ending = computeEnding(state, library);
  state.phase = 'over';
  state.pending = null;
}


/** 導演選中的事件變成待決定：記冷卻、次數、標記，算好每個選項的提示和錢包。 */
export function setPending(g, sel, wld) {
  const { state } = g;
  const { source } = sel;
  // 救命索：數字依這局的狀態調整，走不了的路帶著原因
  const card = materialize(sel.card, state);
  const yi = state.yearIndex;
  state.seen[card.id] = (state.seen[card.id] || 0) + 1;
  const lifeline = card.tags.includes('lifeline');
  const cd = card.trigger === 'mandatory' && !lifeline ? Math.max(card.cooldown, V.director.mandatoryRepeat) : card.cooldown;
  if (cd > 0) state.cooldowns[card.id] = yi + cd;
  if (sel.chainEntry) state.delayed = state.delayed.filter((d) => d !== sel.chainEntry);
  if (card.rarity === 'legend' || source === 'legend') state.legendUsed = true;
  if (card.tags.includes('money_low')) state.flags._money_low = true;
  if (card.tags.includes('depleted')) state.flags._depleted = true;
  if (card.tags.includes('partner_loss')) delete state.flags._partner_loss_pending;
  state.lastDecisionYearIndex = yi;
  if (card.severity === 'big') state.lastBigYearIndex = yi;
  if (card.npc) {
    const n = state.npcs.find((x) => x.id === card.npc);
    if (n) n.stage += 1;
  }
  let marker = null;
  if (card.rarity === 'legend') marker = 'legend';
  else if (card.trigger === 'world' && wld.crash && worldCats(card).has('crash')) marker = 'crash';
  else if (card.trigger === 'world' && wld.boom && worldCats(card).has('boom')) marker = 'boom';
  // 第二次以後出現：用 textAgain，並標出上次選了什麼（Alex 2026-12-30）
  const prev = [...state.log].reverse().find((l) => l.kind === 'decision' && l.eventId === card.id);
  const last = prev && prev.choice ? { optionId: prev.choice.optionId, label: prev.choice.label.replace(/（上次選的）|（錢不夠，跟.+借）/g, '') } : null;
  const again = !!(last && card.textAgain);
  const wallet = walletCheck(state, card.options);
  state.pending = {
    eventId: card.id,
    severity: card.severity,
    rarity: card.rarity,
    trigger: card.trigger,
    source,
    title: card.title,
    text: fillTemplate(again ? card.textAgain : textFor(byLifestyle(card, 'text', state), state.age), { ...textVars(state, card, wld), lastChoice: last ? last.label : '' }),
    lifestyle: state.lifestyle,
    ...(card.npc ? { npc: card.npc } : {}),
    ...(marker ? { marker } : {}),
    yearIndex: yi,
    age: state.age,
    calendarYear: state.calendarYear,
    // 錢包：存款 + 零用錢（萬）。選項的 need（一次花的 + 每年的 × 年數）超過它就付不起
    wallet: { room: round1(wallet.room) },
    ...(lifeline ? { lifeline: true } : {}),
    options: wallet.map(({ o, cost, perYear, years, need, disabled, borrow, fallback, lender }) => ({
      id: o.id,
      ...(o.path ? { path: o.path } : {}),
      // 走不了的路（健康不夠、沒有兒女、用完了）：停用，畫面顯示原因
      ...(o.lockReason ? { disabled: true, locked: o.lockReason } : {}),
      label: byLifestyle(o, 'label', state) + (last && last.optionId === o.id ? '（上次選的）' : '') + (borrow ? `（錢不夠，跟${lender}借）` : ''),
      cost,
      ...(perYear > 0 ? { perYear: round1(perYear), years, need: round1(need) } : {}),
      ...(disabled ? { disabled: true } : {}),
      ...(fallback && !o.lockReason ? { fallback: true } : {}),
      ...(borrow ? { borrow: true } : {}),
      hints: optionHints(o, state, state.age),
      future: optionHasFuture(o, state, state.age),
      estimate: estimateForBots(o, state, state.age),
    })),
  };
  state.phase = 'decision';
}


/** 照選項套用確定效果和擲骰，記一筆決定，把結果補進當年的 history。 */
export function applyChoice(g, optionId) {
  const { state, library } = g;
  if (state.phase !== 'decision' || !state.pending) throw new Error('no pending decision');
  const card = materialize(library.byId[state.pending.eventId], state);
  const opt = card.options.find((o) => o.id === optionId);
  if (!opt) throw new Error(`unknown option "${optionId}" for event "${card.id}"`);
  const p = state.pending;
  const pOpt = (p.options || []).find((o) => o.id === optionId);
  if (pOpt && pOpt.disabled) throw new Error(`option "${optionId}" for event "${card.id}" is not affordable`);
  const yi = p.yearIndex;
  const age = p.age;
  const at = { yearIndex: yi, age, calendarYear: p.calendarYear };
  const b = snap(state);
  const enjoyFactor = card.enjoyTag ? Math.pow(V.happiness.enjoyDecay, state.enjoyCounts[card.enjoyTag] || 0) : 1;
  const ctx = makeCtx(card, yi, age, enjoyFactor);
  ctx.borrow = !!(pOpt && pOpt.borrow);
  applyEffects(state, opt.effects, ctx);
  if (ctx.borrowed > 0.05) {
    state.indices.happiness = clampIndex(state.indices.happiness + V.broke.borrowHappiness);
    ctx.notes.push(`錢不夠，跟${state.family.kids ? '孩子' : '親友'}借了 ${fmtMoney(-ctx.borrowed)} 萬。`);
  } else if (ctx.pocket > 0.05) {
    ctx.notes.push(`存款不夠，其中 ${fmtMoney(-ctx.pocket)} 萬要從明年的生活費裡省下來。`);
  }
  // 確定效果和擲骰效果分開記，畫面才能分兩行講清楚（Alex 2026-12-30：看不懂擲骰有沒有作用）
  const sureMoney = ctx.money;
  const sureNotes = ctx.notes.length;
  const sureLater = laterEffects(opt.effects, state);
  const mid = { ...snap(state), wealth: wealthScore(state, age + 1, yi + 1) };
  let dice = null;
  if (opt.dice) {
    const u = streamFor(state.seed, 'dice', yi)();
    const success = u < opt.dice.p;
    const roll = Math.min(100, Math.floor(u * 100) + 1); // d100：1..p×100 是 success 那一邊
    const side = success ? opt.dice.success : opt.dice.fail;
    if (side) applyEffects(state, side.effects, ctx);
    dice = {
      p: opt.dice.p,
      success,
      roll,
      stake: opt.dice.stake || null,
      lucky: diceLuck(opt.dice, success),
      text: side?.text || null,
      later: hasDelayed(side?.effects),
    };
  }
  if (card.enjoyTag && ctx.happyGain) state.enjoyCounts[card.enjoyTag] = (state.enjoyCounts[card.enjoyTag] || 0) + 1;
  if (opt.path) useLifeline(state, opt.path);
  state.indices.wealth = wealthScore(state, age + 1, yi + 1);
  const end = snap(state);
  const deltas = diff(b, end);
  // 和孩子的關係：孩子的事件選得開心 +1、不開心 −1（求生模式跟孩子借錢時用）
  if (card.tags.includes('kids') && Math.abs(deltas.happiness) > 0.5) state.kidsBond = Math.max(-2, Math.min(2, (state.kidsBond || 0) + Math.sign(deltas.happiness)));
  const sureDeltas = diff(b, mid);
  const moneyText = (m) => (m < -0.05 ? `（花了 ${fmtMoney(m)} 萬）` : m > 0.05 ? `（多了 ${fmtMoney(m)} 萬）` : '');
  const sureWords = [byLifestyle(opt, 'resultText', state), ...ctx.notes.slice(0, sureNotes)].filter(Boolean);
  const sureParts = [...sureWords, moneyText(sureMoney)].filter(Boolean);
  if (dice) {
    dice.deltas = diff(mid, end);
    dice.money = round1(ctx.money - sureMoney);
    dice.notes = ctx.notes.slice(sureNotes);
    dice.moneyText = moneyText(ctx.money - sureMoney);
  }
  const parts = dice ? [...sureParts.filter((x) => x !== moneyText(sureMoney)), dice.text, ...dice.notes, moneyText(ctx.money)].filter(Boolean) : sureParts;
  logEntry(state, {
    kind: 'decision',
    severity: p.severity,
    rarity: p.rarity,
    eventId: p.eventId,
    title: p.title,
    text: p.text,
    resultText: parts.join(' '),
    sureText: sureWords.join(' '),
    sureMoney: round1(sureMoney),
    sureDeltas,
    sureLater,
    choice: { optionId: opt.id, label: byLifestyle(opt, 'label', state) },
    dice,
    deltas,
    marker: ctx.marker || p.marker || null,
    money: round1(ctx.money),
  }, at);
  if (ctx.moneyOutNow) logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子；收入不夠的那年，生活費要砍到最低，還得想辦法撐下去。', marker: 'moneyOut' }, at);
  state.decisions.push({ yearIndex: yi, age, eventId: p.eventId, optionId: opt.id, severity: p.severity, dice });
  const last = state.history[state.history.length - 1];
  if (last && last.yearIndex === yi) {
    const now = snap(state);
    last.assets = state.assets;
    last.wealth = now.wealth;
    last.health = now.health;
    last.happiness = now.happiness;
    last.deltas = {
      wealth: last.deltas.wealth + deltas.wealth,
      health: last.deltas.health + deltas.health,
      happiness: last.deltas.happiness + deltas.happiness,
    };
  }
  state.flows.out.remaining = state.assets;
  state.pending = null;
  state.phase = 'running';
  healthEnds(state, age, at);
  if (age >= state.fate.deathAge) finish(g);
}

