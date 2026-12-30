/** 選項：機器人用的估計、錢包檢查（付不起就停用或借錢）、擲骰好壞、之後才看得到的效果。 */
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

/**
 * 選項看錢包：一次花的錢 + 之後每年要付的錢 × 年數，超過「存款 + 零用錢（一年收入的 5%）」就付不起。
 * 一次花的錢有兒女可以跟孩子借；每年都要付的（看護、安養中心）不能用借的，付不起就不能選。
 * 全部都付不起時，總花費最少的那個可以選（一次的部分跟親友借），總有路可走。
 */
export function walletCheck(state, options) {
  const pocket = V.broke.pocketShare * incomeFor(state, state.age, state.yearIndex).total;
  const room = Math.max(0, state.assets) + pocket;
  const lender = state.family.kids ? '孩子' : '親友';
  const rows = options.map((o) => {
    const cost = optionCost(o);
    const rec = recurringCost(o, state);
    const need = cost + rec.total;
    const ok = need <= 0.05 || need <= room + 1e-9;
    const recurringShort = !ok && rec.total > 0;
    return {
      o,
      cost,
      perYear: rec.perYear,
      years: rec.years,
      need,
      disabled: !ok && (recurringShort || !state.family.kids),
      borrow: !ok && !recurringShort && state.family.kids,
      lender,
    };
  });
  if (rows.every((r) => r.disabled)) {
    const cheapest = rows.reduce((a, b) => (b.need < a.need ? b : a));
    cheapest.disabled = false;
    cheapest.borrow = cheapest.cost > room + 1e-9;
    cheapest.fallback = true;
  }
  rows.room = room;
  return rows;
}

/** 一邊擲骰效果的粗略分數：幸福、健康點數；財富 1 萬 = 0.5 點；比例 1% = 1 點；延後效果照算。 */
export function sideScore(effects = []) {
  let v = 0;
  for (const e of effects || []) {
    if (e.type === 'delayed' || e.type === 'schedule') v += sideScore(e.effects);
    else if (e.type === 'npc') v += 3 * (e.affinity || 0);
    else if (e.target === 'happiness' || e.target === 'health') v += (e.amount || 0) * (e.years || 1);
    else if (e.target === 'assets') v += 0.5 * (e.amount || 0) * (e.years || 1);
    else if (e.target === 'assetsPct') v += 100 * (e.amount || 0);
  }
  return v;
}
/** 擲到的這一邊比另一邊好（true）、差（false），差不多就是 null。 */
export function diceLuck(dice, success) {
  const a = sideScore(dice.success?.effects);
  const b = sideScore(dice.fail?.effects);
  if (Math.abs(a - b) < 0.5) return null;
  return success ? a > b : b > a;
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
