/**
 * Taiwan social-insurance benefits under current rules (2026). Amounts are
 * monthly NTD in today's money. The site models only the benefit each rule
 * pays; it does not model changes to the rules or the funds' finances.
 *
 * Sources (checked 2026-12):
 * - 勞工保險條例 §58、§58-1：法定請領年齡、年金 A/B 式、提前／延後 ±4%
 * - 勞保投保薪資分級表（2026 / 115 年）：第 1 級 29,500 元、最高上限 45,800 元
 * - 國民年金法 §30：A 式 = 月投保金額 × 年資 × 0.65% + 4,049；B 式 = × 1.3%
 * - 勞工退休金條例 §14、§23、§24：月提繳工資上限 150,000 元、雇主強制提繳 6%、
 *   勞工自願提繳 0–6%（免計入當年度所得稅）；60 歲請領，月退休金依年金生命表、平均餘命與利率計算
 */

export const LI_MIN_SALARY = 29_500;
export const LI_MAX_SALARY = 45_800;
export const LP_MAX_SALARY = 150_000;
export const LP_EMPLOYER_PCT = 6;
export const LP_MAX_SELF_PCT = 6;
export const LP_DEFAULT_REAL_RETURN_PCT = 3;
export const NP_INSURED_AMOUNT = 21_103;
export const NP_A_BASE = 4_049;
export const LI_A_BASE = 3_000;
/** 勞退月退休金試算利率（年）。 */
export const LP_RATE = 0.011473;
/**
 * 勞退月退休金是名目金額，不像勞保年金會在 CPI 累計漲 5% 時調整。本網站以年通膨 2%
 * （央行的物價目標量級）估計它的購買力每年縮水多少。
 */
export const LP_ASSUMED_INFLATION = 0.02;
/** 健保第六類（地區人口）每人每月保費、國保每月保費（2026）。 */
export const NHI_CLASS6_MONTHLY = 826;
export const NP_PREMIUM_MONTHLY = 1_330;

/**
 * 勞保老年年金法定請領年齡：民國 46 年（1957）以前出生 60 歲，之後每晚一年出生
 * 加 1 歲，51 年（1962）以後出生 65 歲。
 */
export function laborInsuranceStatutoryAge(birthYear) {
  return Math.min(65, Math.max(60, 60 + (birthYear - 1957)));
}

/**
 * 勞保老年年金（月，法定請領年齡時）：A 式 = 平均月投保薪資 × 年資 × 0.775% + 3,000，
 * B 式 = 平均月投保薪資 × 年資 × 1.55%，取高者。年資未滿 15 年不能領年金，回傳 0。
 */
export function laborInsuranceMonthly({ salary, years }) {
  if (years < 15) return 0;
  const s = Math.min(salary, LI_MAX_SALARY);
  return Math.max(s * years * 0.00775 + LI_A_BASE, s * years * 0.0155);
}

/**
 * 勞保老年一次金（年資未滿 15 年）：每滿 1 年給 1 個月，超過 15 年的部分每年 2 個月，
 * 最多 45 個月。
 */
export function laborInsuranceLumpSum({ salary, years }) {
  const s = Math.min(salary, LI_MAX_SALARY);
  const months = Math.min(45, Math.min(years, 15) + 2 * Math.max(0, years - 15));
  return s * months;
}

/**
 * 國民年金老年年金（月，65 歲起）。領有勞保等社會保險老年給付者只能用 B 式。
 */
export function nationalPensionMonthly({ years, hasOtherOldAgeBenefit }) {
  if (years <= 0) return 0;
  const b = NP_INSURED_AMOUNT * years * 0.013;
  if (hasOtherOldAgeBenefit) return b;
  return Math.max(NP_INSURED_AMOUNT * years * 0.0065 + NP_A_BASE, b);
}

/**
 * 勞退月退休金：把帳戶餘額依平均餘命與利率攤成年金（年初給付的近似）。
 * @returns {number} monthly amount
 */
export function laborPensionMonthly(balance, remainingYears, rate = LP_RATE) {
  if (balance <= 0 || remainingYears <= 0) return 0;
  const n = remainingYears;
  const factor = rate === 0 ? n : (1 - (1 + rate) ** -n) / rate;
  return balance / factor / 12;
}

/**
 * 勞退新制專戶餘額推估（以今天購買力計）：
 * 在職期間（contributeYears）每年投入（雇主強制 6% ＋ 勞工自願提繳 0–6%），
 * 提繳工資上限 150,000 元；退休後至請領年齡（waitYears，如 55 歲退、60 歲領）
 * 專戶持續依預估實質年化報酬複利。若已退休（contributeYears === 0），直接沿用輸入餘額。
 */
export function projectLaborPension({
  currentBalance = 0,
  salary = 0,
  selfPct = 0,
  contributeYears = 0,
  waitYears = 0,
  realReturnPct = LP_DEFAULT_REAL_RETURN_PCT,
} = {}) {
  const cappedSalary = Math.min(Math.max(0, salary), LP_MAX_SALARY);
  const clampedSelf = Math.min(Math.max(0, selfPct), LP_MAX_SELF_PCT);
  const employerMonthly = cappedSalary * (LP_EMPLOYER_PCT / 100);
  const selfMonthly = cappedSalary * (clampedSelf / 100);
  const totalMonthly = employerMonthly + selfMonthly;
  const annualSelfExempt = selfMonthly * 12;
  const workYrs = Math.max(0, Math.floor(contributeYears));
  const gapYrs = Math.max(0, Math.floor(waitYears));
  let bal = Math.max(0, currentBalance);

  if (workYrs <= 0) {
    return {
      projectedBalance: bal,
      cappedSalary,
      employerMonthly,
      selfMonthly,
      totalMonthly,
      annualSelfExempt,
      contributeYears: 0,
      waitYears: 0,
    };
  }

  const r = realReturnPct / 100;
  const annualContrib = totalMonthly * 12;
  for (let i = 0; i < workYrs; i++) {
    bal = (bal + annualContrib) * (1 + r);
  }
  for (let i = 0; i < gapYrs; i++) {
    bal = bal * (1 + r);
  }
  return {
    projectedBalance: bal,
    cappedSalary,
    employerMonthly,
    selfMonthly,
    totalMonthly,
    annualSelfExempt,
    contributeYears: workYrs,
    waitYears: gapYrs,
  };
}
