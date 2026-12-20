/**
 * Cash-flow rules: retirement income (勞保／國保／勞退, or "other retirement
 * income"), fixed extra costs such as 健保／國保 premiums, and the old-age
 * spending uplift (醫療) and long-term care (長照). Everything is in real (today's) money, i.e.
 * assumed to be indexed to inflation.
 */

/**
 * Taiwan Labor Insurance old-age pension adjustment: claiming before the
 * statutory age reduces the benefit 4% per year (max 5 years / 20%);
 * delaying increases it 4% per year (max 20%).
 * @param {number} monthlyAtStatutoryAge benefit the user would get at the statutory age
 * @param {number} claimAge
 * @param {number} statutoryAge default 65
 * @returns {number} annual benefit
 */
export function laborInsuranceAnnual(monthlyAtStatutoryAge, claimAge, statutoryAge = 65) {
  const diff = Math.max(-5, Math.min(5, claimAge - statutoryAge));
  return monthlyAtStatutoryAge * 12 * (1 + 0.04 * diff);
}

/**
 * One income's amount at an age, in today's money. Most incomes are assumed
 * to follow prices; an income paid as a fixed nominal amount (勞退月領) sets
 * `realDecline`, the assumed inflation that shrinks its purchasing power
 * each year after it starts.
 * @param {{startAge:number, annual:number, endAge?:number, realDecline?:number}} inc
 */
export function incomeAmountAt(inc, age) {
  if (age < inc.startAge || (inc.endAge !== undefined && age >= inc.endAge)) return 0;
  const g = inc.realDecline ?? 0;
  return g ? inc.annual / (1 + g) ** (age - inc.startAge) : inc.annual;
}

/**
 * Income received in a given age.
 * @param {Array<{startAge:number, annual:number, endAge?:number, realDecline?:number}>} incomes
 */
export function incomeAt(incomes, age) {
  let total = 0;
  for (const inc of incomes) total += incomeAmountAt(inc, age);
  return total;
}

/**
 * Old-age spending uplift: from each tier's age the year's spending is raised
 * by that tier's percentage of the base spending (the highest tier reached
 * applies). `growth` adds extra real growth per year since retirement, e.g. a
 * medical-inflation scenario.
 * @param {{spending:number, retireAge:number, uplift?:{tiers:Array<{age:number,pct:number}>, growth?:number}}} plan
 */
export function upliftAt(plan, age) {
  const u = plan.uplift;
  if (!u || !u.tiers?.length) return 0;
  let pct = 0;
  for (const t of u.tiers) if (age >= t.age) pct = t.pct;
  if (pct === 0) return 0;
  return plan.spending * pct * (1 + (u.growth ?? 0)) ** (age - plan.retireAge);
}

/**
 * Long-term care (長照): a fixed amount per year from its start age, in
 * today's money. It does not scale with base spending, because care costs the
 * same whether everyday spending is high or low. It shares the uplift's
 * extra growth (medical-inflation scenario).
 * @param {{retireAge:number, uplift?:{care?:{age:number, annual:number}|null, growth?:number}}} plan
 */
export function careAt(plan, age) {
  const c = plan.uplift?.care;
  if (!c || !(c.annual > 0) || age < c.age) return 0;
  return c.annual * (1 + (plan.uplift.growth ?? 0)) ** (age - plan.retireAge);
}

/**
 * Extra fixed costs (premiums) over an age range.
 * @param {Array<{startAge:number, years:number, annual:number}>} shocks
 */
export function shockAt(shocks, age) {
  let total = 0;
  for (const s of shocks) {
    if (age >= s.startAge && age < s.startAge + s.years) total += s.annual;
  }
  return total;
}

/**
 * Gross amount to withdraw from the portfolio at a given age.
 * net = spending + shocks - income (floored at 0), then grossed up for tax.
 * Before retirement it is negative: the year's saving (plan.contribution) is added.
 */
export function withdrawalAt(plan, age) {
  // saving years (from plan.startAge to retirement): the year's saving goes in, minus any
  // expense of the user's own (e.g. 子女教育) and plus any income that already started
  if (plan.startAge !== undefined && age < plan.retireAge) {
    return shockAt(plan.shocks ?? [], age) - incomeAt(plan.incomes ?? [], age) - (plan.contribution ?? 0);
  }
  const net = plan.spending + upliftAt(plan, age) + careAt(plan, age) + shockAt(plan.shocks ?? [], age) - incomeAt(plan.incomes ?? [], age);
  if (net <= 0) return 0;
  return net / (1 - (plan.taxRate ?? 0));
}

/**
 * The year's cash flows split into parts, for the cash-flow chart (V7).
 * @returns {{spending:number, uplift:number, care:number, costs:number, income:number, withdrawal:number}}
 */
export function cashflowBreakdown(plan, age) {
  return {
    spending: plan.spending,
    uplift: upliftAt(plan, age),
    care: careAt(plan, age),
    costs: shockAt(plan.shocks ?? [], age),
    income: incomeAt(plan.incomes ?? [], age),
    withdrawal: withdrawalAt(plan, age),
  };
}
