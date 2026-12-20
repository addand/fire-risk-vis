import { MARKET_IDS } from './markets.js';
import { cleanEvents } from './inputs.js';
import { RISK_PROFILES } from '../domain/riskProfiles.js';
import { assetsFor, PCT_FIELDS } from './assets.js';

/**
 * One place that keeps inputs inside the ranges the model can handle, so a
 * hand-edited link or an odd value typed into the panel never reaches the
 * simulation (a 100% tax rate divides by zero; a plan to age 1,000,000 would
 * freeze the page). Values out of range are clamped; values that are not a
 * number, or not one of the allowed choices, fall back to `fallback`.
 */
const RANGES = {
  currentAge: [18, 80, true],
  savings: [0, 1e11],
  monthlySave: [0, 1e9],
  monthlyIncome: [0, 1e9],
  spending: [0, 1e10],
  retireAge: [20, 80, true],
  ...Object.fromEntries(PCT_FIELDS.map((k) => [k, [0, 100]])),
  taxPct: [0, 40],
  feePct: [0, 2],
  target: [0.5, 1],
  mcPaths: [100, 10000, true],
  blockLength: [1, 20, true],
  tDf: [3, 30, true],
  seed: [0, 2 ** 31 - 1, true],
  fwdStockPct: [-5, 15],
  fwdUsStockPct: [-5, 15],
  fwdBondPct: [-5, 10],
  fwdCashPct: [-5, 10],
  pensionMonthly: [0, 1e9],
  pensionClaimAge: [40, 80, true],
  liYears: [0, 50, true],
  liSalary: [0, 45_800],
  liClaimAge: [55, 75, true],
  npPriorYears: [0, 40, true],
  lpBalance: [0, 1e10],
  lpSalary: [0, 150_000],
  lpSelfPct: [0, 6],
  lpRealReturnPct: [0, 10],
  laborPensionAge: [60, 80, true],
  nhiMonthly: [0, 1e6],
  uplift1Age: [40, 115, true],
  uplift1Pct: [0, 300],
  uplift2Age: [40, 115, true],
  uplift2Pct: [0, 300],
  upliftGrowthPct: [-5, 10],
  ltcMonthly: [0, 1e8],
  ltcAge: [40, 115, true],
  flexRatePct: [0, 100],
  flexCutPct: [1, 50],
};
const CHOICES = {
  datasetId: MARKET_IDS,
  source: ['historical', 'mc', 'student'],
  display: ['real', 'nominal'],
  returnMode: ['historical', 'forward'],
  sex: ['female', 'male'],
  lpMode: ['monthly', 'lump'],
  riskProfile: Object.keys(RISK_PROFILES),
};
const FLAGS = ['npEnabled', 'upliftEnabled', 'flexEnabled'];
const MAX_AGE = 115;
const MAX_EVENT_AMOUNT = 1e10;

function clamp(v, [lo, hi, whole]) {
  const x = Math.min(hi, Math.max(lo, v));
  return whole ? Math.round(x) : x;
}

/** @returns {number|undefined} the value as a finite number, or undefined */
function finite(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function sanitizeInputs(inp, fallback) {
  const out = { ...inp };
  for (const [key, range] of Object.entries(RANGES)) {
    const n = finite(inp[key]);
    out[key] = n === undefined ? fallback[key] : clamp(n, range);
  }
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (!allowed.includes(inp[key])) out[key] = fallback[key];
  }
  for (const key of FLAGS) out[key] = !!inp[key];

  // the asset mix needs something to hold
  const pcts = assetsFor(out.datasetId).map((a) => a.pct);
  if (!(pcts.reduce((s, k) => s + out[k], 0) > 0)) {
    for (const k of pcts) out[k] = fallback[k];
  }
  // today comes before (or on) the retirement day
  if (out.currentAge > out.retireAge) out.currentAge = out.retireAge;
  // at least one year of retirement, at most to 115
  const end = finite(inp.planEndAge) ?? fallback.planEndAge;
  out.planEndAge = Math.round(Math.min(MAX_AGE, Math.max(out.retireAge + 1, end)));
  // 檢查年齡 stays inside the retirement, or empty (= end of the plan)
  const check = finite(inp.checkAge);
  out.checkAge = check === undefined ? null : Math.round(Math.min(out.planEndAge, Math.max(out.retireAge + 1, check)));

  out.events = Object.freeze(
    cleanEvents(inp.events).map((e) => {
      const age = Math.min(MAX_AGE, Math.max(20, e.age));
      return {
        ...e,
        age,
        endAge: e.endAge === null ? null : Math.min(MAX_AGE, Math.max(age, e.endAge)),
        amount: Math.min(MAX_EVENT_AMOUNT, e.amount),
      };
    }),
  );
  return out;
}
