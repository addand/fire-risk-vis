/** 選項：機器人用的估計、錢包檢查（付不起就鎖起來，附一句吐槽）、之後才看得到的效果。 */
import { V } from '../config/assumptions.js';
import { incomeFor, careCost } from '../core/finance.js';
import { estimateOption } from '../rules/hints.js';
import { round1 } from './util.js';

const r3 = (x) => Math.round(x * 1000) / 1000 + 0;
/** 給機器人用的估計（畫面不要顯示）：確定效果與期望值，錢為萬。 */
export function estimateForBots(o, state, age) {
  const e = estimateOption(o, state, age);
  return {
    sure: { wealth: r3(e.sure.wealth), health: r3(e.sure.health), happiness: r3(e.sure.happiness), portfolio: e.sure.portfolio },
    expected: { wealth: r3(e.expected.wealth), health: r3(e.expected.health), happiness: r3(e.expected.happiness) },
  };
}

/** 選項確定要花的錢（萬，只看固定金額）。 */
export function optionCost(o) {
  let c = 0;
  for (const e of o.effects || []) if (e.type === 'instant' && e.target === 'assets' && e.amount < 0) c -= e.amount;
  return c;
}

/**
 * 選項之後每年要多付的錢（萬／年）和要看幾年：請看護、住安養中心、開銷變多。
 * 限時效果看它自己的年數；照顧和永久的開銷先看 V.broke.recurringYears 年。
 */
export function recurringCost(o, state) {
  let perYear = 0;
  let years = 0;
  const open = V.broke.recurringYears;
  for (const e of o.effects || []) {
    let add = 0;
    let y = open;
    if (e.type === 'care') add = Math.max(0, careCost(e.mode, state.inputs.insurance) - careCost(state.care, state.inputs.insurance));
    else if (e.type === 'ongoing' && e.target === 'annualSpend' && e.amount > 0) add = e.amount;
    else if (e.type === 'ongoing' && e.target === 'annualSpendPct' && e.amount > 0) add = e.amount * state.annualSpend;
    else if (e.type === 'timed' && e.target === 'annualSpendPct' && e.amount > 0) {
      add = e.amount * state.annualSpend;
      y = e.years;
    }
    if (add > 0) {
      perYear += add;
      years = Math.max(years, y);
    }
  }
  return { perYear, years, total: perYear * years };
}

/** 鎖定提示的模板（Alex 2026-12-30）：投資類、借給親友類、其他花錢的。選項自己有 lockText 就用它的。 */
export const LOCK_TEXT = Object.freeze({
  invest: '餘額不足，連韭菜都沒資格當。',
  lend: '戶頭比你的體脂肪還低，愛莫能助。',
  spend: '錢包已投降，請右轉免費／健保選項。',
});

/** 選項屬於哪一類：之後會拿回錢的是投資或借出（借給孩子、親友算借出），其他算花錢。 */
export function lockKind(o, card) {
  const back = (o.effects || []).concat(o.dice ? [...(o.dice.good.effects || []), ...(o.dice.bad.effects || [])] : []).some((e) => e.type === 'delayed' && (e.effects || []).some((x) => x.type === 'instant' && x.target === 'assets' && x.amount > 0));
  if (!back) return 'spend';
  return /lend|loan/.test(o.id) || (card && (card.tags || []).includes('kids')) ? 'lend' : 'invest';
}

/** 選項的前提（requires）沒達到時的原因：{ assets: 1 } 要有 1 萬以上存款、{ kids: true }、{ partner: true }。 */
export function requiresMissing(o, state) {
  const r = o.requires;
  if (!r) return null;
  if (r.assets !== undefined && state.assets < r.assets) return 'assets';
  if (r.kids && !state.family.kids) return 'kids';
  if (r.partner && !(state.family.partner && state.family.partnerAlive !== false)) return 'partner';
  return null;
}

/**
 * 選項看錢包（路線 A，Alex 2026-12-30）：一次花的錢 + 之後每年要付的錢 × 年數，
 * 超過「存款 + 零用錢（一年收入的 5%）」就付不起：按鈕灰掉、留在畫面上，附一句吐槽。
 * 不會自動改成跟孩子借；錢不夠時的借錢只走求生模式。
 * 花費在 1 萬以內的選項永遠可以選（不夠的部分從明年的生活費裡省），每張卡都至少有一個這樣的出口。
 * 全部都鎖住時（事件庫的測試保證不會發生），花費最少的那個還是可以選，總有路可走。
 */
export function walletCheck(state, options, card = null) {
  const pocket = V.broke.pocketShare * incomeFor(state, state.age, state.yearIndex).total;
  const room = Math.max(0, state.assets) + pocket;
  const rows = options.map((o) => {
    const cost = optionCost(o);
    const rec = recurringCost(o, state);
    const need = cost + rec.total;
    const missing = requiresMissing(o, state);
    const ok = !missing && (need <= V.broke.freeExit + 1e-9 || need <= room + 1e-9);
    return {
      o,
      cost,
      perYear: rec.perYear,
      years: rec.years,
      need,
      disabled: !ok,
      lockText: ok ? null : o.lockText || LOCK_TEXT[lockKind(o, card)],
    };
  });
  if (rows.every((r) => r.disabled || r.o.lockReason)) {
    const open = rows.filter((r) => !r.o.lockReason);
    if (open.length) {
      const cheapest = open.reduce((a, b) => (b.need < a.need ? b : a));
      cheapest.disabled = false;
      cheapest.lockText = null;
      cheapest.fallback = true;
    }
  }
  rows.room = room;
  return rows;
}

/**
 * 確定效果裡「之後幾年才看得到」的部分，算成每年的金額（萬），結果卡寫「每年少花 4 萬，連 3 年」。
 * 只是說明，數字用選的那一刻的年花費估。
 */
export function laterEffects(effects = [], state) {
  const out = [];
  for (const e of effects || []) {
    if (e.type === 'timed' && e.target === 'annualSpendPct') out.push({ kind: 'spend', perYear: round1(e.amount * state.annualSpend), years: e.years });
    else if (e.type === 'timed' && e.target === 'extraIncome') out.push({ kind: 'income', perYear: round1(e.amount), years: e.years });
    else if (e.type === 'ongoing' && e.target === 'annualSpendPct') out.push({ kind: 'spend', perYear: round1(e.amount * state.annualSpend), years: null });
    else if (e.type === 'ongoing' && e.target === 'annualSpend') out.push({ kind: 'spend', perYear: round1(e.amount), years: null });
    else if (e.type === 'ongoing' && e.target === 'extraIncome') out.push({ kind: 'income', perYear: round1(e.amount), years: null });
    else if (e.type === 'timed' && (e.target === 'healthPerYear' || e.target === 'happinessPerYear')) out.push({ kind: e.target === 'healthPerYear' ? 'health' : 'happiness', perYear: e.amount, years: e.years });
    else if (e.type === 'timed' && e.target === 'healthDecayMult') out.push({ kind: 'healthDecay', perYear: e.amount, years: e.years });
    else if (e.type === 'delayed' || e.type === 'schedule') out.push({ kind: 'later', years: e.years || 1 });
    else if (e.type === 'portfolio') out.push({ kind: 'portfolio', stockShare: e.stockShare ?? null });
  }
  return out;
}

export function hasDelayed(effects = []) {
  return (effects || []).some((e) => e.type === 'delayed' || e.type === 'schedule');
}
