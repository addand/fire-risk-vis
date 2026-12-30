/**
 * Reigns 式圓點提示：由效果自動計算（不寫在 JSON）。也提供效果的「估計影響」給機器人用。
 * 估計：錢以萬計（正 = 錢變多），幸福／健康以點數計；持續效果用 clamp(85 − 年齡, 5, 20) 年估總影響。
 */
import { V, clamp } from '../config/assumptions.js';
import { careCost } from '../core/finance.js';
import { naturalDecay } from '../core/indices.js';

export const CARE_YEARS_ESTIMATE = 5;

export function horizonFor(age) {
  return clamp(85 - age, 5, 20);
}

/** 單一效果的估計影響 {wealth(萬), health, happiness, future}。 */
export function estimateEffect(e, state, age) {
  const out = { wealth: 0, health: 0, happiness: 0, future: false, portfolio: false };
  const H = horizonFor(age);
  switch (e.type) {
    case 'instant':
      if (e.target === 'happiness') out.happiness = e.amount;
      else if (e.target === 'health') out.health = e.amount;
      else if (e.target === 'assets') out.wealth = e.amount;
      else if (e.target === 'assetsPct') out.wealth = e.amount * state.assets;
      break;
    case 'ongoing':
      out.future = true;
      if (e.target === 'annualSpend') out.wealth = -e.amount * H;
      else if (e.target === 'annualSpendPct') out.wealth = -e.amount * state.annualSpend * H;
      else if (e.target === 'extraIncome') out.wealth = e.amount * H;
      break;
    case 'timed':
      out.future = true;
      if (e.target === 'annualSpendPct') out.wealth = -e.amount * state.annualSpend * e.years;
      else if (e.target === 'extraIncome') out.wealth = e.amount * e.years;
      else if (e.target === 'happinessPerYear') out.happiness = e.amount * e.years;
      else if (e.target === 'healthPerYear') out.health = e.amount * e.years;
      else if (e.target === 'healthDecayMult') out.health = -e.amount * naturalDecay(age) * e.years;
      break;
    case 'delayed': {
      for (const inner of e.effects || []) {
        const x = estimateEffect(inner, state, age + e.years);
        out.wealth += x.wealth;
        out.health += x.health;
        out.happiness += x.happiness;
        out.portfolio = out.portfolio || x.portfolio;
      }
      out.future = true;
      break;
    }
    case 'care': {
      out.future = true;
      out.wealth = -careCost(e.mode, state.inputs.insurance) * CARE_YEARS_ESTIMATE;
      const m = V.health.careDecayMult[e.mode] ?? 1;
      out.health = (1 - m) * naturalDecay(age) * CARE_YEARS_ESTIMATE;
      break;
    }
    case 'portfolio':
      out.portfolio = true;
      out.future = true;
      break;
    case 'schedule':
      out.future = true;
      break;
    default:
      break;
  }
  return out;
}

export function estimateEffects(effects, state, age) {
  const tot = { wealth: 0, health: 0, happiness: 0, future: false, portfolio: false, futureBy: { wealth: false, health: false, happiness: false } };
  for (const e of effects || []) {
    const x = estimateEffect(e, state, age);
    tot.wealth += x.wealth;
    tot.health += x.health;
    tot.happiness += x.happiness;
    tot.portfolio = tot.portfolio || x.portfolio;
    tot.future = tot.future || x.future;
    if (x.future) {
      if (x.wealth) tot.futureBy.wealth = true;
      if (x.health) tot.futureBy.health = true;
      if (x.happiness) tot.futureBy.happiness = true;
    }
  }
  return tot;
}

/** 選項的估計：sure（確定）、擲骰好結果（success）、壞結果（fail）與期望值。p 是好結果的機率。 */
export function estimateOption(opt, state, age) {
  const sure = estimateEffects(opt.effects, state, age);
  let success = estimateEffects([], state, age);
  let fail = success;
  let p = 0;
  if (opt.dice) {
    p = opt.dice.p;
    success = estimateEffects(opt.dice.good && opt.dice.good.effects, state, age);
    fail = estimateEffects(opt.dice.bad && opt.dice.bad.effects, state, age);
  }
  const expected = {};
  for (const k of ['wealth', 'health', 'happiness']) expected[k] = sure[k] + p * success[k] + (1 - p) * fail[k];
  return { sure, success, fail, p, expected };
}

function sizeFor(index, mag, state) {
  if (index === 'wealth') {
    if (mag <= Math.max(10, 0.03 * state.annualSpend)) return 1;
    if (mag <= 50) return 2;
    return 3;
  }
  if (mag <= 5) return 1;
  if (mag <= 10) return 2;
  return 3;
}

/**
 * @returns {Array<{index, kind:'sure'|'dice', size:1|2|3, future:boolean}>}
 * 換股比（portfolio）一律是財富的空心大點（dice, 3, future）：結果看下一年真實市場。
 */
export function optionHints(opt, state, age) {
  const est = estimateOption(opt, state, age);
  const hints = [];
  for (const index of ['wealth', 'health', 'happiness']) {
    const sureMag = Math.abs(est.sure[index]);
    const diceMag = Math.max(Math.abs(est.success[index]), Math.abs(est.fail[index]));
    const future = est.sure.futureBy[index] || est.success.futureBy[index] || est.fail.futureBy[index];
    if (sureMag > 1e-9) {
      hints.push({ index, kind: 'sure', size: sizeFor(index, sureMag + diceMag, state), future });
    } else if (diceMag > 1e-9) {
      hints.push({ index, kind: 'dice', size: sizeFor(index, diceMag, state), future });
    } else if (index === 'wealth' && (est.sure.portfolio || est.success.portfolio || est.fail.portfolio)) {
      hints.push({ index, kind: 'dice', size: 3, future: true });
    }
  }
  return hints;
}

/** 選項是否有任何未來效果（持續、限時、延遲、排程、換股比、照顧）。 */
export function optionHasFuture(opt, state, age) {
  const est = estimateOption(opt, state, age);
  return est.sure.future || est.success.future || est.fail.future;
}
