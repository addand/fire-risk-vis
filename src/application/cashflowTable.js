import { cashflowBreakdown } from '../domain/cashflows.js';
import { planFromInputs } from './inputs.js';

/**
 * Use case (V7): what each year of retirement needs and what income covers,
 * in today's money. Per-source income lines let the chart stack them.
 */
export function cashflowTable(inputs) {
  const plan = planFromInputs(inputs);
  const rows = [];
  for (let t = 0; t < plan.years; t++) {
    const age = plan.retireAge + t;
    const b = cashflowBreakdown(plan, age);
    const bySource = {};
    for (const inc of plan.incomes) {
      bySource[inc.id] = age >= inc.startAge && (inc.endAge === undefined || age < inc.endAge) ? inc.annual : 0;
    }
    const here = (plan.lumps ?? []).filter((l) => l.age === age);
    const lump = here.reduce((s, l) => s + l.amount, 0);
    rows.push({ age, ...b, bySource, lump, lumpIds: here.map((l) => l.id ?? 'other') });
  }
  return { rows, sources: plan.incomes.map((i) => i.id) };
}
