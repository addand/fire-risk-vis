import { REF_YEAR, INITIAL_INPUTS } from '../../application/inputs.js';

/**
 * Adapter: serialise inputs to / from the URL hash so a plan can be shared
 * and the user study can pin each task's conditions, e.g.
 * #spend=40000&us=60&tw=20&ub=15&cash=5&goal=95
 * The site only offers Taiwan data now; an old `data=us` is ignored.
 */
const KEYS = {
  spend: ['spending', Number],
  save: ['savings', Number],
  cur: ['currentAge', Number],
  ms: ['monthlySave', Number],
  inc: ['monthlyIncome', Number],
  age: ['retireAge', Number],
  end: ['planEndAge', Number],
  yrs: ['years', Number], // older links: converted to planEndAge in decodeHash
  us: ['usStockPct', Number],
  tw: ['twStockPct', Number],
  ub: ['usBondPct', Number],
  cash: ['cashPct', Number],
  tax: ['taxPct', Number],
  fee: ['feePct', Number],
  goal: ['target', (v) => Number(v) / 100],
  risk: ['riskProfile', String],
  check: ['checkAge', Number],
  src: ['source', String],
  df: ['tDf', Number],
  disp: ['display', String],
  ret: ['returnMode', String],
  fs: ['fwdStockPct', Number],
  fus: ['fwdUsStockPct', Number],
  fb: ['fwdBondPct', Number],
  fc: ['fwdCashPct', Number],
  pen: ['pensionMonthly', Number],
  penAge: ['pensionClaimAge', Number],
  sex: ['sex', String],
  liY: ['liYears', Number],
  liS: ['liSalary', Number],
  liAge: ['liClaimAge', Number],
  np: ['npEnabled', (v) => v === '1'],
  npY: ['npPriorYears', Number],
  lp: ['lpBalance', Number],
  lpS: ['lpSalary', Number],
  lpSelf: ['lpSelfPct', Number],
  lpR: ['lpRealReturnPct', Number],
  lpAge: ['laborPensionAge', Number],
  lpM: ['lpMode', String],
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
  flexR: ['flexRatePct', Number],
  flexC: ['flexCutPct', Number],
};

// 自訂收入與支出 travel as one parameter: ev=type|age|endAge|amount|fixed|name~…
const EV_CODES = { income: 'i', expense: 'e', inflow: 'a', outflow: 'o' };
const EV_TYPES = Object.fromEntries(Object.entries(EV_CODES).map(([k, v]) => [v, k]));

export function encodeEvents(events) {
  return (events ?? [])
    .map((e) => [EV_CODES[e.type], e.age, e.endAge ?? '', e.amount, e.fixed ? 1 : 0, String(e.name ?? '').replace(/[|~]/g, '')].join('|'))
    .join('~');
}

export function decodeEvents(text) {
  return String(text)
    .split('~')
    .map((part) => part.split('|'))
    .filter((f) => EV_TYPES[f[0]] && Number.isFinite(Number(f[1])) && Number.isFinite(Number(f[3])))
    .map(([t, age, end, amount, fixed, ...name]) => ({
      type: EV_TYPES[t],
      age: Number(age),
      endAge: end === '' || !Number.isFinite(Number(end)) ? null : Number(end),
      amount: Number(amount),
      fixed: fixed === '1',
      name: name.join('').slice(0, 12),
    }));
}

export function decodeHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const out = {};
  for (const [k, [field, parse]] of Object.entries(KEYS)) {
    if (params.has(k)) {
      const v = parse(params.get(k));
      if (typeof v !== 'number' || Number.isFinite(v)) out[field] = v;
    }
  }
  if (params.has('ev')) out.events = decodeEvents(params.get('ev'));
  // links from before the saving years: `born` gave the birth year, and `save` was the money
  // on the retirement day, so such a link starts at retirement (marked here, resolved by the controller)
  if (out.currentAge === undefined) {
    if (params.has('save')) out.startAtRetirement = true;
    else if (params.has('born') && Number.isFinite(Number(params.get('born')))) out.currentAge = REF_YEAR - Number(params.get('born'));
  }
  // links from before the Taiwan investor's menu: stock/bond meant Taiwan stocks and Taiwan bonds
  // (or the US data). Those assets are gone, so the stock share goes to the default split of
  // US and Taiwan stocks and the bond share to US bonds; cash stays cash.
  if (params.has('stock') || params.has('bond')) {
    const stock = Number(params.get('stock') ?? 0);
    const bond = Number(params.get('bond') ?? 0);
    if (Number.isFinite(stock) && Number.isFinite(bond) && out.usStockPct === undefined && out.twStockPct === undefined) {
      out.usStockPct = Math.round(stock * 0.75 * 10) / 10;
      out.twStockPct = Math.round(stock * 0.25 * 10) / 10;
      if (out.usBondPct === undefined) out.usBondPct = bond;
      // old links left cash out when it was the old default, 0
      if (out.cashPct === undefined) out.cashPct = 0;
    }
  }
  if (out.years !== undefined) {
    if (out.planEndAge === undefined) out.planEndAge = (out.retireAge ?? 40) + out.years;
    delete out.years;
  }
  return out;
}

/** The link for these inputs: only the fields that differ from `defaults` (the landing state). */
export function encodeHash(inputs, defaults = INITIAL_INPUTS) {
  const params = new URLSearchParams();
  for (const [k, [field]] of Object.entries(KEYS)) {
    const v = inputs[field];
    // `cur` always travels with `save`, so the link is not read as an old one (see decodeHash)
    const keep = field === 'currentAge' && inputs.savings !== defaults.savings;
    if ((v === defaults[field] && !keep) || v === null || v === undefined) continue;
    if (field === 'target') params.set(k, String(Math.round(v * 1000) / 10));
    else if (typeof v === 'boolean') params.set(k, v ? '1' : '0');
    else params.set(k, String(v));
  }
  if (inputs.events?.length) params.set('ev', encodeEvents(inputs.events));
  const s = params.toString();
  return s ? `#${s}` : '';
}
