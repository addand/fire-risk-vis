import { weightsFromInputs } from './assets.js';
import { TEMPLATES } from './markets.js';
import { FORWARD_PRESETS } from './forwardAssumptions.js';
import { laborInsuranceAnnual } from '../domain/cashflows.js';
import {
  laborInsuranceStatutoryAge,
  laborInsuranceMonthly,
  laborInsuranceLumpSum,
  nationalPensionMonthly,
  laborPensionMonthly,
  projectLaborPension,
  NHI_CLASS6_MONTHLY,
  NP_PREMIUM_MONTHLY,
  LP_ASSUMED_INFLATION,
  LP_DEFAULT_REAL_RETURN_PCT,
} from '../domain/taiwanBenefits.js';
import { lifeExpectancy } from '../domain/lifeTable.js';

/** "This year": ages turn into birth years with it (勞保法定請領年齡). */
export const REF_YEAR = 2026;

/**
 * Inputs as the user sets them (percentages, monthly amounts). The use
 * cases translate them into a domain Plan.
 *
 * DEFAULT_INPUTS is the neutral base (US data, no Taiwan rules) that the
 * acceptance tests pin. The site opens with INITIAL_INPUTS, the Taiwan persona.
 */
export const DEFAULT_INPUTS = Object.freeze({
  datasetId: 'us',
  // 目前年齡：模擬從今天開始。目前年齡 = 退休年齡時沒有存錢期（舊版網站的設定）
  currentAge: 40,
  savings: 1_000_000, // 目前資產：今天可投資的資產
  monthlySave: 0, // 退休前每月存多少（今天的購買力，每年隨物價調整）
  monthlyIncome: 0, // 每月稅後收入：只用來換算存款占收入的比例；0 = 不顯示
  spending: 40_000,
  retireAge: 40,
  planEndAge: 70, // 規劃到幾歲；退休年數 = planEndAge − retireAge
  stockPct: 80, // US data: stock / bond / cash
  bondPct: 20,
  cashPct: 0,
  // Taiwan data (a Taiwan investor, NTD): US stocks and US bonds via 複委託, Taiwan stocks, NTD deposits (cashPct)
  usStockPct: 0,
  twStockPct: 0,
  usBondPct: 0,
  taxPct: 0,
  feePct: 0.3,
  riskProfile: 'balanced',
  target: 0.95,
  checkAge: null, // null = end of retirement
  source: 'historical', // 'historical' | 'mc' (block bootstrap) | 'student' (multivariate Student-t)
  mcPaths: 2000,
  tDf: 5, // Student-t degrees of freedom (source 'student'): lower = fatter tails
  blockLength: 5,
  seed: 20261210,
  display: 'real', // 'real' | 'nominal'
  // return assumption: history as it was, or history re-centred on forward-looking real returns
  returnMode: 'historical', // 'historical' | 'forward'
  fwdStockPct: 5, // US data: stocks; Taiwan data: Taiwan stocks
  fwdBondPct: 2, // US data: bonds; Taiwan data: US bonds in NTD
  fwdCashPct: 0,
  fwdUsStockPct: 4.5, // Taiwan data: US stocks in NTD
  // other retirement income (US: e.g. Social Security; TW: 軍公教退休金、私人年金)
  pensionMonthly: 0,
  pensionClaimAge: 65,
  // Taiwan rules (all off in the neutral base); birth year = REF_YEAR − currentAge
  sex: 'female', // life table: 'female' | 'male'
  liYears: 0, // 勞保年資
  liSalary: 45_800, // 勞保平均月投保薪資（最高 60 個月平均）
  liClaimAge: 65, // 勞保老年年金開始請領年齡
  npEnabled: false, // 提早退休後加保國保
  npPriorYears: 0, // 退休前已有的國保年資
  lpBalance: 0, // 勞退個人專戶目前餘額（已退休無存錢期時則為請領時餘額）
  lpSalary: 0, // 勞退月提繳工資（上限 150,000，雇主固定提繳 6%）
  lpSelfPct: 0, // 勞工自願提繳比例（0–6%，免計入當年度所得稅）
  lpRealReturnPct: LP_DEFAULT_REAL_RETURN_PCT, // 勞退基金預估實質年化報酬（預設 3%）
  laborPensionAge: 60,
  lpMode: 'monthly', // 'monthly' 月領 | 'lump' 一次領（在請領年齡、至少 60 歲才入帳）
  nhiMonthly: 0, // 健保第六類保費（月）
  upliftEnabled: false, // 老年支出加成（醫療＋長照）
  uplift1Age: 65,
  uplift1Pct: 25, // 醫療：相對於基本支出
  uplift2Age: 75,
  uplift2Pct: 45,
  ltcMonthly: 0, // 長照：每月固定金額（今天的購買力），不隨基本支出縮放
  ltcAge: 75,
  upliftGrowthPct: 0, // 加成部分每年額外實質成長（醫療通膨情境）
  flexEnabled: false, // 彈性支出：當年提領率超過門檻的那一年少花（Guyton & Klinger 護欄）
  flexRatePct: 20, // 門檻：提領率比第一年高出幾 %（20 = 第一年提領率的 1.2 倍）
  flexCutPct: 10, // 少花基本支出的百分比
  // 自訂收入與支出：[{ type: 'income'|'expense'|'inflow'|'outflow', name, age, endAge, amount, fixed }]
  // income／expense 是每月金額（今天的購買力），從 age 到 endAge（含）；endAge 空白 = 到規劃結束；inflow／outflow 是 age 那一年的一筆錢
  events: Object.freeze([]),
});

/** Taiwan persona: NTD, 4% withdrawal rate, current 勞保／國保／勞退／健保 rules. */
export const TAIWAN_OVERRIDES = Object.freeze({
  datasetId: 'tw',
  currentAge: 41, // 1985 年生
  savings: 5_000_000,
  monthlySave: 30_000,
  monthlyIncome: 80_000,
  spending: 1_080_000,
  retireAge: 55,
  planEndAge: 95,
  source: 'mc',
  ...TEMPLATES[0].mix, // 全球市值型：美股 60／台股 20／美債 15／定存 5
  // forward-looking real returns: the average of J.P. Morgan 2027 and Vanguard 2026 (forwardAssumptions.js)
  ...FORWARD_PRESETS[0].patch,
  liYears: 30,
  npEnabled: true,
  lpBalance: 1_200_000,
  lpSalary: 80_000,
  lpSelfPct: 0,
  lpRealReturnPct: LP_DEFAULT_REAL_RETURN_PCT,
  nhiMonthly: NHI_CLASS6_MONTHLY,
  upliftEnabled: true,
  ltcMonthly: 22_000, // 家總調查平均每月約 21,923 元
});

/** The US persona also starts today, with saving years before retiring at 40. */
export const US_PERSONA = Object.freeze({
  currentAge: 30,
  savings: 150_000,
  monthlySave: 2_500,
  monthlyIncome: 7_000,
});

/** Switching back to US data restores the neutral base for every field Taiwan mode changes. */
export const US_OVERRIDES = Object.freeze({
  ...Object.fromEntries(Object.keys(TAIWAN_OVERRIDES).map((k) => [k, DEFAULT_INPUTS[k]])),
  ...US_PERSONA,
});

/** The site's landing state. */
export const INITIAL_INPUTS = Object.freeze({ ...DEFAULT_INPUTS, ...TAIWAN_OVERRIDES });

/** Today's age (never after retirement); older inputs without it start at retirement. */
export function currentAgeOf(inp) {
  const a = inp.currentAge;
  return a === undefined || a === null ? inp.retireAge : Math.min(a, inp.retireAge);
}

/** Years before retirement in which the plan saves. */
export function savingYears(inp) {
  return Math.max(0, inp.retireAge - currentAgeOf(inp));
}

/** Simulated years, from today to the end of the plan (older links may still carry `years`). */
export function horizonYears(inp) {
  if (inp.planEndAge !== undefined && inp.planEndAge !== null) return Math.max(1, inp.planEndAge - currentAgeOf(inp));
  return inp.years + savingYears(inp);
}

/**
 * Taiwan benefits derived from the inputs, for the plan and for display.
 * Amounts are monthly NTD in today's money.
 */
export function taiwanBenefits(inp) {
  const birthYear = inp.currentAge === undefined || inp.currentAge === null ? inp.birthYear ?? 1985 : REF_YEAR - inp.currentAge;
  const statutoryAge = laborInsuranceStatutoryAge(birthYear);
  // 最早只能比法定年齡提前 5 年請領（減給 20%），也不會在退休前開始領
  const liClaimAge = Math.max(inp.liClaimAge, inp.retireAge, statutoryAge - 5);
  const liAtStatutory = laborInsuranceMonthly({ salary: inp.liSalary, years: inp.liYears });
  const liMonthly = liAtStatutory > 0 ? laborInsuranceAnnual(liAtStatutory, liClaimAge, statutoryAge) / 12 : 0;
  const liLump = liAtStatutory === 0 && inp.liYears > 0 ? laborInsuranceLumpSum({ salary: inp.liSalary, years: inp.liYears }) : 0;
  const liLumpAge = Math.max(statutoryAge, inp.retireAge);
  const npPremiumFrom = Math.max(inp.retireAge, 25);
  const npPremiumYears = inp.npEnabled ? Math.max(0, 65 - npPremiumFrom) : 0;
  const npYears = npPremiumYears + (inp.npPriorYears ?? 0);
  const npMonthly = nationalPensionMonthly({ years: npYears, hasOtherOldAgeBenefit: liAtStatutory > 0 || liLump > 0 });
  const lpAge = Math.max(inp.laborPensionAge, inp.retireAge, 60);
  const lpYears = Math.round(lifeExpectancy('all', lpAge));
  const curAge = inp.currentAge ?? inp.retireAge;
  const lpProj = projectLaborPension({
    currentBalance: inp.lpBalance ?? 0,
    salary: inp.lpSalary ?? 0,
    selfPct: inp.lpSelfPct ?? 0,
    contributeYears: Math.max(0, inp.retireAge - curAge),
    waitYears: Math.max(0, lpAge - inp.retireAge),
    realReturnPct: inp.lpRealReturnPct ?? LP_DEFAULT_REAL_RETURN_PCT,
  });
  const lpProjectedBalance = lpProj.projectedBalance;
  const lpLump = inp.lpMode === 'lump' ? Math.max(0, lpProjectedBalance) : 0;
  const lpMonthly = lpLump > 0 ? 0 : laborPensionMonthly(lpProjectedBalance, lpYears);
  return {
    statutoryAge, liClaimAge, liAtStatutory, liMonthly, liLump, liLumpAge,
    npYears, npMonthly, npPremiumFrom, npPremiumYears,
    lpAge, lpYears, lpMonthly, lpLump,
    lpProjectedBalance,
    lpEmployerMonthly: lpProj.employerMonthly,
    lpSelfMonthly: lpProj.selfMonthly,
    lpAnnualSelfExempt: lpProj.annualSelfExempt,
    lpContributeYears: lpProj.contributeYears,
  };
}

export const EVENT_TYPES = Object.freeze({
  income: '每月收入',
  expense: '每月支出',
  inflow: '一次收入',
  outflow: '一次支出',
});
export const MAX_EVENTS = 8;

/**
 * The user's own events, cleaned: known type, whole ages, non-negative
 * amounts, a short name. endAge is the last age included; recurring ones
 * without a valid end run to the end of the plan (endAge null).
 */
export function cleanEvents(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_EVENTS).flatMap((e) => {
    if (!e || !EVENT_TYPES[e.type]) return [];
    const age = Math.round(Number(e.age));
    const amount = Math.max(0, Number(e.amount) || 0);
    if (!Number.isFinite(age)) return [];
    const recurring = e.type === 'income' || e.type === 'expense';
    const end = Math.round(Number(e.endAge));
    return [{
      type: e.type,
      name: String(e.name ?? '').replace(/[|~]/g, '').trim().slice(0, 12) || EVENT_TYPES[e.type],
      age,
      endAge: recurring && e.endAge !== null && e.endAge !== '' && Number.isFinite(end) && end >= age ? end : null,
      amount,
      fixed: e.type === 'income' && !!e.fixed,
    }];
  });
}

/** Plan pieces for the user's own events; ids are ev0, ev1, … in list order. */
export function eventPieces(inp) {
  const incomes = [];
  const shocks = [];
  const lumps = [];
  cleanEvents(inp.events).forEach((e, i) => {
    const id = `ev${i}`;
    if (!(e.amount > 0)) return;
    if (e.type === 'income') {
      incomes.push({ id, label: e.name, startAge: e.age, ...(e.endAge !== null ? { endAge: e.endAge + 1 } : {}), annual: e.amount * 12, ...(e.fixed ? { realDecline: LP_ASSUMED_INFLATION } : {}) });
    } else if (e.type === 'expense') {
      shocks.push({ id, label: e.name, startAge: e.age, years: e.endAge !== null ? e.endAge - e.age + 1 : 200, annual: e.amount * 12 });
    } else {
      lumps.push({ id, label: e.name, age: e.age, amount: e.type === 'inflow' ? e.amount : -e.amount });
    }
  });
  return { incomes, shocks, lumps };
}

/** @returns {import('../domain/simulate.js').Plan} */
export function planFromInputs(inp) {
  const years = horizonYears(inp);
  const incomes = [];
  const shocks = [];
  const lumps = [];
  if (inp.pensionMonthly > 0) {
    incomes.push({ id: 'other', startAge: inp.pensionClaimAge, annual: inp.pensionMonthly * 12 });
  }
  const tw = taiwanBenefits(inp);
  if (tw.liMonthly > 0) incomes.push({ id: 'li', startAge: tw.liClaimAge, annual: tw.liMonthly * 12 });
  if (tw.liLump > 0) lumps.push({ id: 'li', age: tw.liLumpAge, amount: tw.liLump });
  if (tw.npMonthly > 0) incomes.push({ id: 'np', startAge: 65, annual: tw.npMonthly * 12 });
  // 勞退一次金 is only paid from age 60 (or the chosen later age), not on the retirement day
  if (tw.lpLump > 0) lumps.push({ id: 'lp', age: tw.lpAge, amount: tw.lpLump });
  // 勞退月領是固定的名目金額，不跟物價調整：購買力每年依假設通膨縮水
  if (tw.lpMonthly > 0) incomes.push({ id: 'lp', startAge: tw.lpAge, endAge: tw.lpAge + tw.lpYears, annual: tw.lpMonthly * 12, realDecline: LP_ASSUMED_INFLATION });
  if (inp.nhiMonthly > 0) shocks.push({ id: 'nhi', startAge: inp.retireAge, years: 200, annual: inp.nhiMonthly * 12 });
  if (tw.npPremiumYears > 0) shocks.push({ id: 'npPremium', startAge: tw.npPremiumFrom, years: tw.npPremiumYears, annual: NP_PREMIUM_MONTHLY * 12 });
  const own = eventPieces(inp);
  incomes.push(...own.incomes);
  shocks.push(...own.shocks);
  lumps.push(...own.lumps);
  const uplift = inp.upliftEnabled
    ? {
        tiers: [
          { age: inp.uplift1Age, pct: inp.uplift1Pct / 100 },
          { age: inp.uplift2Age, pct: inp.uplift2Pct / 100 },
        ].sort((a, b) => a.age - b.age),
        care: inp.ltcMonthly > 0 ? { age: inp.ltcAge, annual: inp.ltcMonthly * 12 } : null,
        growth: (inp.upliftGrowthPct ?? 0) / 100,
      }
    : null;
  return {
    savings: inp.savings,
    spending: inp.spending,
    retireAge: inp.retireAge,
    startAge: currentAgeOf(inp),
    contribution: savingYears(inp) > 0 ? Math.max(0, inp.monthlySave ?? 0) * 12 : 0,
    years,
    weights: weightsFromInputs(inp),
    taxRate: inp.taxPct / 100,
    fee: inp.feePct / 100,
    incomes,
    shocks,
    lumps,
    uplift,
    flex: inp.flexEnabled ? { trigger: inp.flexRatePct / 100, cut: inp.flexCutPct / 100 } : null,
  };
}

/** First age at which any retirement income starts, or null. */
export function firstIncomeAge(plan) {
  if (!plan.incomes.length) return null;
  return Math.min(...plan.incomes.map((i) => i.startAge));
}
