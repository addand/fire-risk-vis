/** 起始條件：檢查表單 inputs、隨機抽一個人生（典型人物）。 */
import { V } from '../config/assumptions.js';
import { streamFor, randomInt } from '../core/streams.js';
import { FAMILY, PORTFOLIOS } from '../content/library.js';

/**
 * 檢查並整理 inputs；不合法就丟 Error。表單（第 1 頁 v4）：
 * - 我的退休：retireAge、assets（可投資資產，萬，不含自住房）、annualSpend（預計年花費，萬，家庭支出，不含房貸、保險，跟著通膨）
 * - 我的生活：home（own 自有房 | rent 租屋 | family 和家人同住，免租）；
 *   自有房還在繳房貸：mortgageMonthly（元／月）、mortgageYears（還剩幾年）；已繳清就兩個都 0；
 *   租屋：rentMonthly（元／月，跟著通膨）；partner、kids（有／沒有）；insurancePremium（醫療或長照保險每年繳，萬；0 = 沒有）
 * - 我的投資方式：portfolio
 * 房貸和保費是固定的名目金額，在今天的錢裡每年依抽到的通膨縮水。
 * 推導欄位（引擎內部用）：age = retireAge、family（4 種）、insurance、loanMonthly、loanBalance（名目，萬）。
 * family（4 種）有給的話優先於 partner／kids。
 */
export function normalizeInputs(inp) {
  if (!inp || typeof inp !== 'object') throw new Error('inputs required');
  const errs = [];
  const num = (k, lo, hi, dflt) => {
    if ((inp[k] === undefined || inp[k] === null) && dflt !== undefined) return dflt;
    const v = Number(inp[k]);
    if (!Number.isFinite(v)) errs.push(`${k} must be a number`);
    else if (v < lo || v > hi) errs.push(`${k} must be within ${lo}..${hi}`);
    return v;
  };
  const retireAge = Math.round(num('retireAge', 40, 80));
  const home = inp.home;
  const rentMonthly = home === 'rent' ? num('rentMonthly', 0, 1e6, V.spending.defaultRentMonthly) : 0;
  const mortgageMonthly = home === 'own' ? num('mortgageMonthly', 0, 1e7, 0) : 0;
  const mortgageYears = mortgageMonthly > 0 ? Math.round(num('mortgageYears', 1, 50)) : 0;
  let partner = inp.partner;
  let kids = inp.kids;
  if (FAMILY.includes(inp.family)) {
    partner = inp.family === 'partner' || inp.family === 'partner_kids';
    kids = inp.family === 'single_kids' || inp.family === 'partner_kids';
  }
  partner = !!partner;
  kids = !!kids;
  const insurancePremium = num('insurancePremium', 0, 1e4, 0);
  const out = {
    retireAge,
    assets: num('assets', 0, 1e7),
    annualSpend: num('annualSpend', 0, 1e5),
    home,
    mortgageMonthly,
    mortgageYears,
    rentMonthly,
    partner,
    kids,
    insurancePremium,
    portfolio: inp.portfolio === undefined ? 'balanced' : inp.portfolio,
    currentYear: inp.currentYear === undefined ? 2026 : Math.round(num('currentYear', 1900, 3000)),
    ...(typeof inp.archetypeName === 'string' ? { archetype: String(inp.archetype || ''), archetypeName: inp.archetypeName } : {}),
    // 推導欄位
    age: retireAge,
    family: partner ? (kids ? 'partner_kids' : 'partner') : kids ? 'single_kids' : 'single',
    insurance: insurancePremium > 0,
    loanMonthly: mortgageMonthly,
    loanBalance: (mortgageMonthly * 12 * mortgageYears) / 10000,
  };
  if (!['own', 'rent', 'family'].includes(out.home)) errs.push('home must be own|rent|family');
  if (!PORTFOLIOS.includes(out.portfolio)) errs.push(`portfolio must be ${PORTFOLIOS.join('|')}`);
  if (errs.length) throw new Error(`invalid inputs: ${errs.join('; ')}`);
  return out;
}

/** 「幫我抽一個人生」的幾種典型人物（每個欄位在範圍內小幅隨機）。 */
export const ARCHETYPES = Object.freeze([
  { id: 'engineer', name: '提早退休的工程師', retireAge: [50, 55], assets: [1800, 3200], annualSpend: [50, 72], home: { own: 0.8, rent: 0.2 }, mortgage: [0.6, 25000, 45000, 8, 15], rent: [20000, 30000], partner: 0.75, kids: 0.6, premium: [0.8, 2, 5], portfolio: { aggressive: 0.6, balanced: 0.4 } },
  { id: 'office', name: '平凡上班族', retireAge: [60, 65], assets: [600, 1200], annualSpend: [36, 54], home: { own: 0.7, family: 0.1, rent: 0.2 }, mortgage: [0.4, 15000, 28000, 3, 10], rent: [12000, 20000], partner: 0.7, kids: 0.7, premium: [0.6, 1, 4], portfolio: { balanced: 0.6, conservative: 0.3, aggressive: 0.1 } },
  { id: 'freelancer', name: '租屋的自由工作者', retireAge: [58, 65], assets: [300, 800], annualSpend: [30, 45], home: { rent: 0.85, family: 0.15 }, mortgage: [0, 0, 0, 0, 0], rent: [12000, 22000], partner: 0.35, kids: 0.2, premium: [0.4, 1, 3], portfolio: { balanced: 0.5, aggressive: 0.3, conservative: 0.2 } },
  { id: 'worker', name: '退休金有限的勞工', retireAge: [62, 65], assets: [150, 450], annualSpend: [28, 40], home: { own: 0.5, family: 0.3, rent: 0.2 }, mortgage: [0.3, 10000, 18000, 2, 8], rent: [9000, 15000], partner: 0.6, kids: 0.7, premium: [0.3, 1, 2], portfolio: { conservative: 0.6, balanced: 0.4 } },
  { id: 'wealthy', name: '資產充裕的退休族', retireAge: [58, 63], assets: [3000, 6000], annualSpend: [72, 120], home: { own: 1 }, mortgage: [0.1, 30000, 50000, 2, 6], rent: [30000, 40000], partner: 0.85, kids: 0.8, premium: [0.9, 3, 8], portfolio: { balanced: 0.5, conservative: 0.3, aggressive: 0.2 } },
]);

function pickWeighted(r, table) {
  const entries = Object.entries(table);
  let u = r() * entries.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of entries) {
    u -= w;
    if (u <= 0) return k;
  }
  return entries[entries.length - 1][0];
}

/** 「幫我抽一個人生」：先抽一種典型人物，再在它的範圍內小幅隨機（今年退休）。 */
export function randomInputs(seed, currentYear = 2026) {
  const r = streamFor(seed, 'inputs');
  const arch = ARCHETYPES[randomInt(r, ARCHETYPES.length)];
  const between = ([lo, hi], step = 1) => lo + step * randomInt(r, Math.floor((hi - lo) / step) + 1);
  const retireAge = between(arch.retireAge);
  const assets = between(arch.assets, 10);
  const annualSpend = between(arch.annualSpend);
  const home = pickWeighted(r, arch.home);
  const [pMort, mLo, mHi, yLo, yHi] = arch.mortgage;
  const paying = home === 'own' && r() < pMort;
  const mortgageMonthly = paying ? between([mLo, mHi], 1000) : 0;
  const mortgageYears = paying ? between([yLo, yHi]) : 0;
  const rentMonthly = home === 'rent' ? between(arch.rent, 1000) : 0;
  const partner = r() < arch.partner;
  const kids = r() < arch.kids;
  const [pIns, iLo, iHi] = arch.premium;
  const insurancePremium = r() < pIns ? between([iLo * 2, iHi * 2]) / 2 : 0;
  const portfolio = pickWeighted(r, arch.portfolio);
  return { archetype: arch.id, archetypeName: arch.name, retireAge, assets, annualSpend, home, mortgageMonthly, mortgageYears, rentMonthly, partner, kids, insurancePremium, portfolio, currentYear };
}

