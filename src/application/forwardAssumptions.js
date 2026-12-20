/**
 * Forward-looking return assumptions with their sources.
 *
 * The institutions publish nominal USD returns. The site works in real NTD:
 *   real = (1 + nominal USD) / (1 + expected US inflation) − 1
 * and, over the long run, assumes the exchange rate moves with the inflation
 * gap between the two countries (purchasing power parity), so a real USD
 * return is also the real NTD return. Expected US inflation is the market's:
 * the 10-year breakeven inflation rate.
 *
 * Neither institution publishes a Taiwan equity forecast. Taiwan stocks use
 * the common long-run figure for equities instead, about 5% real a year
 * (TW_STOCK_CONSENSUS), the same under every preset.
 * The forecasts are for the next 10–15 years, shorter than a retirement plan.
 */

/**
 * Taiwan stocks: equities in general earn about 5% a year above inflation over
 * the long run. Evidence: Dimson, Marsh & Staunton (UBS Global Investment
 * Returns Yearbook 2026), 1900–2025 in USD: developed markets 8.5% nominal,
 * about 5.4% real after US inflation of 2.9%; US 6.6% real, among the best
 * markets of the century; emerging markets 6.9% nominal, about 3.9% real.
 * Forecasts: J.P. Morgan 2027 global equities 7.5% nominal (about 5.2% real).
 */
export const TW_STOCK_CONSENSUS = Object.freeze({
  real: 5,
  note: '全球股票長期實質報酬約 5%：1900–2025 年已開發市場名目 8.5%（扣美國通膨 2.9% 約實質 5.4%），美國實質 6.6% 是表現最好的市場之一，新興市場名目 6.9%（約實質 3.9%）（Dimson、Marsh、Staunton，UBS Global Investment Returns Yearbook 2026）；J.P. Morgan 2027 全球股票名目 7.5%（約實質 5.2%）',
  url: 'https://www.ubs.com/content/dam/assets/wm/static/cio/documents/giry2026-summary-public.pdf',
});

export const US_BREAKEVEN_INFLATION = Object.freeze({
  value: 2.14,
  label: '美國 10 年期損益兩平通膨率（市場預期的未來 10 年通膨）',
  source: 'FRED T10YIE',
  url: 'https://fred.stlouisfed.org/series/T10YIE',
  asOf: '2026-12-18',
});

/** NTD deposits: 1-year deposit rate minus Taiwan inflation, the same for every source. */
export const NTD_CASH = Object.freeze({
  real: 0,
  note: '一年期定存 1.70%（中央銀行，2025 年底）扣掉 2025 年 CPI 年增率 1.66%（主計總處），約 0%',
});

export const FORWARD_SOURCES = Object.freeze([
  {
    id: 'jpm',
    label: 'J.P. Morgan 2027',
    tone: '偏樂觀',
    asOf: '2026-09-30',
    horizon: '10–15 年',
    url: 'https://am.jpmorgan.com/us/en/asset-management/institutional/about-us/media/press-releases/jp-morgan-releases-2027-long-term-capital-market-assumptions/',
    nominal: { usStock: 7.5, usBond: 4.6 },
    names: { usStock: '美國大型股', usBond: '美國中期公債' },
  },
  {
    id: 'vanguard',
    label: 'Vanguard 2026',
    tone: '偏保守',
    asOf: '2025-12（2025-09-30 的資料）',
    horizon: '10 年',
    url: 'https://corporate.vanguard.com/content/dam/corp/research/pdf/isg_vemo_2026.pdf',
    // U.S. equities 4%–5% (midpoint), high-quality U.S. bonds "around 4%"
    nominal: { usStock: 4.5, usBond: 4.0 },
    names: { usStock: '美國股票（4–5% 取中間）', usBond: '高品質美國債券' },
  },
]);

/** Real return (percent, one decimal) from a nominal USD forecast. */
export function realFromNominal(nominalPct, inflationPct = US_BREAKEVEN_INFLATION.value) {
  return Math.round(((1 + nominalPct / 100) / (1 + inflationPct / 100) - 1) * 1000) / 10;
}

const FIELDS = { usStock: 'fwdUsStockPct', usBond: 'fwdBondPct' };

/** The input patch for one source (Taiwan stocks and NTD deposits are the same under every source). */
export function sourcePatch(src) {
  const out = { fwdStockPct: TW_STOCK_CONSENSUS.real, fwdCashPct: NTD_CASH.real };
  for (const [asset, field] of Object.entries(FIELDS)) out[field] = realFromNominal(src.nominal[asset]);
  return out;
}

/**
 * The presets the panel offers: each institution, and their average (the
 * default), so no single house view decides the answer.
 */
export const FORWARD_PRESETS = Object.freeze([
  (() => {
    const [a, b] = FORWARD_SOURCES.map(sourcePatch);
    const avg = Object.fromEntries(Object.keys(a).map((k) => [k, Math.round(((a[k] + b[k]) / 2) * 10) / 10]));
    return { id: 'avg', label: '兩家平均', tone: '預設', patch: avg };
  })(),
  ...FORWARD_SOURCES.map((s) => ({ id: s.id, label: s.label, tone: s.tone, patch: sourcePatch(s), source: s })),
]);

/** The preset whose numbers the inputs use, or null for the person's own numbers. */
export function matchingPreset(inputs) {
  return FORWARD_PRESETS.find((p) => Object.entries(p.patch).every(([k, v]) => Math.abs((Number(inputs[k]) || 0) - v) < 1e-9)) ?? null;
}

/**
 * One line per source for the notes, e.g.
 * 「J.P. Morgan 2027（2026-09-30，10–15 年）：美國大型股 7.5% → 實質 5.2%；…」, then the Taiwan stock line.
 */
export function sourceLines() {
  return [
    ...FORWARD_SOURCES.map((s) => {
      const parts = Object.keys(FIELDS).map((k) => `${s.names[k]} ${s.nominal[k]}% → 實質 ${realFromNominal(s.nominal[k])}%`);
      return `${s.label}（${s.asOf}，未來 ${s.horizon}，美元名目）：${parts.join('；')}`;
    }),
    `台股：機構沒有公布，用${TW_STOCK_CONSENSUS.note}，取實質 ${TW_STOCK_CONSENSUS.real}%`,
  ];
}
