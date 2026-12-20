import { cashflowBreakdown, incomeAmountAt, shockAt } from '../domain/cashflows.js';
import { cutNeedsByYear, needsByYear, FLEX_LAST_YEARS, startAgeOf, retireIndex } from '../domain/simulate.js';
import { planFromInputs } from './inputs.js';

/**
 * Use case (V7): what each year of retirement needs and what income covers,
 * in today's money. Per-source income lines let the chart stack them.
 * `costs` are premiums (健保／國保); `extra` is the user's own monthly
 * expenses; `lumps` are one-off amounts (negative = a one-off expense).
 * With flexible spending on, `cutWithdrawal` is the withdrawal in a year on
 * reduced spending (null in the last 15 years, when the rule is off).
 */
export function cashflowTable(inputs) {
  const plan = planFromInputs(inputs);
  const own = (plan.shocks ?? []).filter((s) => String(s.id).startsWith('ev'));
  const cutNeeds = plan.flex ? cutNeedsByYear(plan, needsByYear(plan)) : null;
  const rows = [];
  // retirement years only: the saving years have no withdrawals to show
  for (let t = retireIndex(plan); t < plan.years; t++) {
    const age = startAgeOf(plan) + t;
    const b = cashflowBreakdown(plan, age);
    const extra = shockAt(own, age);
    const bySource = {};
    for (const inc of plan.incomes) {
      bySource[inc.id] = incomeAmountAt(inc, age);
    }
    const here = (plan.lumps ?? []).filter((l) => l.age === age);
    const lump = here.reduce((s, l) => s + l.amount, 0);
    rows.push({
      age,
      ...b,
      costs: b.costs - extra,
      extra,
      bySource,
      lump,
      lumpIds: here.map((l) => l.id ?? 'other'),
      lumps: here.map((l) => ({ id: l.id ?? 'other', label: l.label ?? null, amount: l.amount })),
      cutWithdrawal: cutNeeds && t < plan.years - FLEX_LAST_YEARS ? cutNeeds[t] : null,
    });
  }
  return { rows, sources: plan.incomes.map((i) => i.id), labels: Object.fromEntries(plan.incomes.filter((i) => i.label).map((i) => [i.id, i.label])) };
}
