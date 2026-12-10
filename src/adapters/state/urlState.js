/**
 * Adapter: serialise inputs to / from the URL hash so a plan can be shared
 * and the user study can pin each task's conditions, e.g.
 * #spend=40000&stock=80&goal=95
 */
const KEYS = {
  spend: ['spending', Number],
  save: ['savings', Number],
  age: ['retireAge', Number],
  yrs: ['years', Number],
  stock: ['stockPct', Number],
  bond: ['bondPct', Number],
  cash: ['cashPct', Number],
  tax: ['taxPct', Number],
  fee: ['feePct', Number],
  goal: ['target', (v) => Number(v) / 100],
  risk: ['riskProfile', String],
  check: ['checkAge', Number],
  src: ['source', String],
  data: ['datasetId', String],
  disp: ['display', String],
  pen: ['pensionMonthly', Number],
  penAge: ['pensionClaimAge', Number],
  lp: ['laborPensionMonthly', Number],
  lpAge: ['laborPensionAge', Number],
  ltc: ['ltcEnabled', (v) => v === '1'],
  ltcAge: ['ltcStartAge', Number],
  ltcYrs: ['ltcYears', Number],
  ltcCost: ['ltcMonthly', Number],
};

export function decodeHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const out = {};
  for (const [k, [field, parse]] of Object.entries(KEYS)) {
    if (params.has(k)) {
      const v = parse(params.get(k));
      if (typeof v !== 'number' || Number.isFinite(v)) out[field] = v;
    }
  }
  return out;
}

export function encodeHash(inputs, defaults) {
  const params = new URLSearchParams();
  for (const [k, [field]] of Object.entries(KEYS)) {
    const v = inputs[field];
    if (v === defaults[field] || v === null || v === undefined) continue;
    if (field === 'target') params.set(k, String(Math.round(v * 1000) / 10));
    else if (typeof v === 'boolean') params.set(k, v ? '1' : '0');
    else params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `#${s}` : '';
}
