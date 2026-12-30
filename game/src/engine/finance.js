/** 現金流、勞保、醫療、照顧、財富分數（全部萬元、實質）。 */
import {
  laborInsuranceMonthly,
  laborInsuranceLumpSum,
  laborInsuranceStatutoryAge,
} from '../../../src/domain/taiwanBenefits.js';
import { V, clamp } from './assumptions.js';

/** 勞保：年資 = 退休年齡 − 22；未滿 15 年改領一次金。 */
export function laborInsuranceSetup(inputs) {
  const years = Math.max(0, inputs.retireAge - V.income.workStartAge);
  const birthYear = inputs.currentYear - inputs.age;
  const statutory = laborInsuranceStatutoryAge(birthYear);
  const salary = V.income.insuredSalary;
  const monthly = laborInsuranceMonthly({ salary, years });
  const lumpSum = monthly > 0 ? 0 : laborInsuranceLumpSum({ salary, years }) / 10000;
  return {
    startAge: Math.max(inputs.retireAge, statutory),
    annual: (monthly * 12) / 10000,
    monthly: Math.round(monthly),
    years,
    lumpSum,
  };
}

/** 自付醫療（萬／年）。 */
export function medicalCost(age, health, insurance) {
  let m = V.spending.medicalAt65 * Math.pow(1 + V.spending.medicalGrowth, age - 65);
  if (health < V.spending.lowHealthLine) m *= V.spending.medicalLowHealthMult;
  if (insurance) m *= V.spending.insuranceMult;
  return m;
}

export function careCost(mode, insurance) {
  if (!mode) return 0;
  const c = V.spending.care[mode] || 0;
  return insurance ? c * V.spending.insuranceMult : c;
}

/** 在第 yi 年仍有效的限時效果總和。 */
export function timedSum(state, target, yi) {
  let s = 0;
  for (const t of state.timed) if (t.target === target && t.untilYearIndex >= yi) s += t.amount;
  return s;
}

/** 某一年的支出明細（萬）。loanBalance 可傳入推算用的剩餘貸款。 */
export function spendingFor(state, age, yi, loanBalance = state.loan.balance) {
  const mult = Math.max(0, 1 + timedSum(state, 'annualSpendPct', yi));
  const living = Math.max(0, state.annualSpend * mult);
  // 房貸和保費是固定名目金額：換成今天的錢，每年依抽到的通膨縮水（往前推算時用今年的折算，不假設未來通膨）
  const nf = state.nominalFactor ?? 1;
  const loanNominal = state.loan.annualPayment > 0 ? Math.min(loanBalance, state.loan.annualPayment) : 0;
  const loan = loanNominal * nf;
  const nhi = V.spending.nhiAnnual;
  const premium = (state.inputs.insurancePremium || 0) * nf;
  const medical = medicalCost(age, state.indices.health, state.inputs.insurance) + nhi + premium;
  const care = careCost(state.care, state.inputs.insurance);
  return { living, loan, loanNominal, medical, care, total: living + loan + medical + care };
}

/** 某一年的收入明細（萬）。 */
export function incomeFor(state, age, yi) {
  const labor = age >= state.laborInsurance.startAge ? state.laborInsurance.annual : 0;
  const work = Math.max(0, state.extraIncome + timedSum(state, 'extraIncome', yi));
  return { labor, work, total: labor + work };
}

/**
 * 還能撐的年數（0% 實質報酬，往前逐年推算），從 fromAge / fromYi 那一年開始算。
 * @returns {number} 年數，上限 horizon
 */
export function yearsOfRunway(state, fromAge, fromYi, horizon = V.wealth.horizon) {
  let A = Math.max(0, state.assets);
  let loan = state.loan.balance;
  let years = 0;
  for (let t = 0; t < horizon; t++) {
    const age = fromAge + t;
    const yi = fromYi + t;
    const sp = spendingFor(state, age, yi, loan);
    loan = Math.max(0, loan - sp.loanNominal);
    const net = sp.total - incomeFor(state, age, yi).total;
    if (net <= 0) {
      A -= net;
      years += 1;
      continue;
    }
    if (A >= net) {
      A -= net;
      years += 1;
    } else {
      years += A / net;
      return years;
    }
  }
  return years;
}

/** 財富分數 0–100。 */
export function wealthScore(state, fromAge, fromYi) {
  const y = yearsOfRunway(state, fromAge, fromYi);
  return clamp(y * V.wealth.perYear, 0, 100);
}

export const LIFESTYLES = ['frugal', 'normal', 'comfortable'];
export const LIFESTYLE_LABELS = { frugal: '精打細算', normal: '一般', comfortable: '寬裕' };

/**
 * 生活等級（只影響文字）：今年的生活花費（不含房租、房貸、保險、醫療）÷（每人參考花費 × 人數）。
 * 人數 = 1 + 伴侶（還在的話）。
 */
export function lifestyleRatio(state) {
  const L = V.spending.lifestyle;
  const rent = state.inputs.home === 'rent' ? ((state.inputs.rentMonthly || 0) * 12) / 10000 : 0;
  const mult = Math.max(0, 1 + timedSum(state, 'annualSpendPct', state.yearIndex));
  let living = Math.max(0, state.annualSpend - rent) * mult;
  // 錢用完之後，支出被壓到收入以內，日子也跟著變緊
  if (state.moneyOutAge !== null && state.moneyOutAge !== undefined && state.assets <= 0) {
    const sp = spendingFor(state, state.age, state.yearIndex);
    const inc = incomeFor(state, state.age, state.yearIndex);
    if (sp.total > 0 && inc.total < sp.total) living *= inc.total / sp.total;
  }
  const persons = 1 + (state.family && state.family.partner && state.family.partnerAlive ? 1 : 0);
  return living / (L.perPerson * persons);
}

export function lifestyleOf(state) {
  const L = V.spending.lifestyle;
  const ratio = lifestyleRatio(state);
  if (ratio < L.frugalBelow) return 'frugal';
  if (ratio > L.comfortableAbove) return 'comfortable';
  return 'normal';
}
