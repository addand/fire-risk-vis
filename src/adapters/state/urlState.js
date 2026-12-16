/**
 * Adapter: serialise inputs to / from the URL hash so a plan can be shared
 * and the user study can pin each task's conditions, e.g.
 * #spend=40000&stock=80&goal=95
 */
const KEYS = {
  spend: ['spending', Number],
  save: ['savings', Number],
  age: ['retireAge', Number],
  end: ['planEndAge', Number],
  yrs: ['years', Number], // older links: converted to planEndAge in decodeHash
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
  ret: ['returnMode', String],
  fs: ['fwdStockPct', Number],
  fb: ['fwdBondPct', Number],
  fc: ['fwdCashPct', Number],
  pen: ['pensionMonthly', Number],
  penAge: ['pensionClaimAge', Number],
  born: ['birthYear', Number],
  sex: ['sex', String],
  liY: ['liYears', Number],
  liS: ['liSalary', Number],
  liAge: ['liClaimAge', Number],
  np: ['npEnabled', (v) => v === '1'],
  npY: ['npPriorYears', Number],
  lp: ['lpBalance', Number],
  lpAge: ['laborPensionAge', Number],
  lpM: ['lpMode', String],
  xs: ['extraSavePerYear', Number],
  nhi: ['nhiMonthly', Number],
  up: ['upliftEnabled', (v) => v === '1'],
  up1: ['uplift1Age', Number],
  up1p: ['uplift1Pct', Number],
  up2: ['uplift2Age', Number],
  up2p: ['uplift2Pct', Number],
  upg: ['upliftGrowthPct', Number],
  care: ['ltcMonthly', Number],
  careAge: ['ltcAge', Number],
  flex: ['flexEnabled', (v) => v === '1'],
  flexT: ['flexTriggerPct', Number],
  flexC: ['flexCutPct', Number],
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
  if (out.years !== undefined) {
    if (out.planEndAge === undefined) out.planEndAge = (out.retireAge ?? 40) + out.years;
    delete out.years;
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
