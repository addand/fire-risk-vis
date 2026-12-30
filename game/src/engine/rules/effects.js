/** 套用事件效果（SPEC §7 的 Effect）。全部就地修改 state。 */
import { V, clampIndex } from '../config/assumptions.js';

/** 依事件標籤決定負金額歸到金流的哪一類。 */
export function moneyCategory(card) {
  const t = card ? card.tags : [];
  if (t.includes('scam')) return 'scam';
  if (t.includes('kids')) return 'kids';
  if (t.includes('travel')) return 'travel';
  if (t.includes('care')) return 'care';
  if (t.includes('health') || t.includes('medical')) return 'medical';
  return 'other';
}

/**
 * @typedef {Object} EffectCtx
 * @property {object} card     來源事件卡（可為 null）
 * @property {number} yi       今年 yearIndex
 * @property {number} age
 * @property {number} enjoyFactor 幸福正效果乘數（享受遞減）
 * @property {string[]} notes  text 效果與系統句
 * @property {number} money    這次淨金額變化（萬）
 * @property {boolean} happyGain 是否有幸福正效果
 * @property {string|null} marker
 */
export function makeCtx(card, yi, age, enjoyFactor = 1) {
  return { card, yi, age, enjoyFactor, notes: [], money: 0, happyGain: false, marker: null, pocket: 0 };
}

export function changeAssets(state, amount, ctx) {
  if (!Number.isFinite(amount) || amount === 0) return;
  if (amount > 0) {
    state.assets += amount;
    state.flows.in.windfall += amount;
    ctx.money += amount;
    return;
  }
  const paid = Math.min(state.assets, -amount);
  state.assets -= paid;
  state.flows.out[moneyCategory(ctx.card)] += paid;
  ctx.money -= paid;
  // 存款不夠付的部分不會憑空消失：從之後的生活費裡省（記進明年的缺口）
  const rest = -amount - paid;
  if (rest > 1e-9) {
    // 明年從生活費裡省；真的付出去那年才記在流向裡（錢不夠時的借錢只走求生模式）
    state.pocketShort = (state.pocketShort || 0) + rest;
    ctx.pocket += rest;
    ctx.money -= rest;
  }
  if (state.assets <= 1e-9) {
    state.assets = 0;
    if (state.moneyOutAge === null) {
      state.moneyOutAge = ctx.age;
      ctx.moneyOutNow = true;
    }
  }
}

export function setShares(state, e) {
  const s = Math.min(1, Math.max(0, e.stockShare));
  let b;
  let c;
  if (e.bondShare !== undefined || e.cashShare !== undefined) {
    b = e.bondShare ?? Math.max(0, 1 - s - (e.cashShare ?? 0));
    c = e.cashShare ?? Math.max(0, 1 - s - b);
  } else {
    const delta = s - state.stockShare;
    b = state.bondShare;
    c = state.cashShare;
    if (delta < 0) c += -delta; // 賣掉的股票換成定存
    else {
      const fromCash = Math.min(c, delta);
      c -= fromCash;
      b = Math.max(0, b - (delta - fromCash));
    }
  }
  const tot = s + b + c;
  state.stockShare = s / tot;
  state.bondShare = b / tot;
  state.cashShare = c / tot;
}

function applyOne(state, e, ctx) {
  const sourceId = ctx.card ? ctx.card.id : null;
  switch (e.type) {
    case 'instant': {
      if (e.target === 'happiness') {
        let amt = e.amount;
        if (amt > 0) {
          amt *= ctx.enjoyFactor;
          ctx.happyGain = true;
        }
        state.indices.happiness = clampIndex(state.indices.happiness + amt);
      } else if (e.target === 'health') {
        state.indices.health = clampIndex(state.indices.health + e.amount);
      } else if (e.target === 'assets') {
        changeAssets(state, e.amount, ctx);
      } else if (e.target === 'assetsPct') {
        changeAssets(state, state.assets * e.amount, ctx);
      }
      break;
    }
    case 'ongoing':
      if (e.target === 'annualSpend') state.annualSpend = Math.max(V.spending.minAnnualSpend, state.annualSpend + e.amount);
      else if (e.target === 'annualSpendPct') state.annualSpend = Math.max(V.spending.minAnnualSpend, state.annualSpend * (1 + e.amount));
      else if (e.target === 'extraIncome') state.extraIncome = Math.max(0, state.extraIncome + e.amount);
      break;
    case 'timed':
      state.timed.push({ target: e.target, amount: e.amount, untilYearIndex: ctx.yi + e.years, sourceId });
      break;
    case 'delayed':
      state.delayed.push({ atYearIndex: ctx.yi + e.years, effects: e.effects, sourceId });
      break;
    case 'schedule':
      state.delayed.push({ atYearIndex: ctx.yi + (e.years || 1), eventId: e.event, sourceId });
      break;
    case 'flag':
      state.flags[e.flag] = e.value === undefined ? true : e.value;
      if (e.flag === 'partner_passed' && state.family.partner) state.family.partnerAlive = false;
      break;
    case 'npc': {
      const n = state.npcs.find((x) => x.id === e.npc);
      if (!n || n.left) break;
      n.affinity = Math.max(-2, Math.min(2, n.affinity + e.affinity));
      if (n.affinity <= -2) {
        n.left = true;
        ctx.notes.push(`${n.name}漸漸淡出了你的生活。`);
      }
      break;
    }
    case 'npcLeave': {
      const n = state.npcs.find((x) => x.id === e.npc);
      if (n) n.left = true;
      break;
    }
    case 'portfolio': {
      const from = { stockShare: state.stockShare, bondShare: state.bondShare, cashShare: state.cashShare };
      setShares(state, e);
      if (e.callback) {
        state.delayed.push({
          atYearIndex: ctx.yi + 1,
          // 明年年底結算時揭曉（Alex 2026-12-30）：記下是哪個選項、幾歲決定的
          callback: { kind: 'portfolio', from, to: { stockShare: state.stockShare, bondShare: state.bondShare, cashShare: state.cashShare }, optionId: ctx.optionId || null, age: ctx.age },
          sourceId,
        });
      }
      break;
    }
    case 'care':
      state.care = e.mode;
      ctx.marker = 'care';
      break;
    case 'text':
      ctx.notes.push(e.text);
      break;
    case 'loan': {
      // 求生模式跟孩子借的錢：進存款，同時記成欠款（桑基圖左邊的「借來的錢」）
      const amt = Math.max(0, e.amount || 0);
      if (amt <= 0) break;
      state.assets += amt;
      state.familyDebt = (state.familyDebt || 0) + amt;
      state.flows.in.borrowed = (state.flows.in.borrowed || 0) + amt;
      ctx.money += amt;
      ctx.notes.push(`跟孩子借了 ${Math.round(amt * 10) / 10} 萬，記成欠款。`);
      break;
    }
    default:
      break;
  }
}

export function applyEffects(state, effects, ctx) {
  if (!Array.isArray(effects)) return;
  for (const e of effects) {
    // 年底結算畫面的明細（Alex 2026-12-30）：事件讓存款多了或少了多少；借來的錢另外記
    const a0 = state.assets;
    applyOne(state, e, ctx);
    const d = state.assets - a0;
    if (Math.abs(d) < 1e-12) continue;
    if (e && e.type === 'loan') state.yearLoanIn = (state.yearLoanIn || 0) + d;
    else if (d > 0) state.yearEventIn = (state.yearEventIn || 0) + d;
    else state.yearEventOut = (state.yearEventOut || 0) - d;
  }
}
