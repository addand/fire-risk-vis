/**
 * Cash-flow rules: retirement income (勞保/勞退, or "other retirement income")
 * and long-term-care (長照) shocks. Everything is in real (today's) money,
 * i.e. assumed to be indexed to inflation.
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
 * Income received in a given age.
 * @param {Array<{startAge:number, annual:number, endAge?:number}>} incomes
 */
export function incomeAt(incomes, age) {
  let total = 0;
  for (const inc of incomes) {
    if (age >= inc.startAge && (inc.endAge === undefined || age < inc.endAge)) total += inc.annual;
  }
  return total;
}

/**
 * Extra spending from shocks such as long-term care.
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
 */
export function withdrawalAt(plan, age) {
  const net = plan.spending + shockAt(plan.shocks ?? [], age) - incomeAt(plan.incomes ?? [], age);
  if (net <= 0) return 0;
  return net / (1 - (plan.taxRate ?? 0));
}

/** Years (relative to retirement) of a shock that fall outside the simulated horizon. */
export function shockYearsOutsideHorizon(plan, shock) {
  const end = plan.retireAge + plan.years;
  const shockEnd = shock.startAge + shock.years;
  return Math.max(0, shockEnd - Math.max(end, shock.startAge));
}
