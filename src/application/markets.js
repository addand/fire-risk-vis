/**
 * Markets: everything that differs between the datasets the site can run on,
 * in one place. Code that needs "what does this market have" asks
 * `marketFor(id)` instead of testing the dataset id itself.
 *
 * Taiwan ('tw') is a Taiwan investor's menu in NTD: US stocks and US bonds held
 * unhedged through 複委託 (US-listed ETFs, 30% dividend withholding), Taiwan
 * stocks, and NTD time deposits, with Taiwan's 勞保／國保／勞退／健保 rules and
 * life table. The UI only offers Taiwan.
 * The US dataset ('us') keeps the original site's stock/bond/cash (USD); it
 * anchors the tests on the 4% rule literature.
 *
 * This module imports nothing from the rest of the application, so every
 * other module can depend on it.
 */

/** Stress-test scenarios (V5). Anchored on historical events, not invented numbers. */
export const US_SCENARIOS = Object.freeze([
  { id: 'normal', label: '一般', scenario: { kind: 'normal' } },
  { id: 'crash1929', label: '股災：1929–31 重演', scenario: { kind: 'replay', fromYear: 1929, length: 3 } },
  { id: 'stag1973', label: '停滯性通膨：1973–74 重演', scenario: { kind: 'replay', fromYear: 1973, length: 2 } },
  { id: 'crash2000', label: '網路泡沫：2000–02 重演', scenario: { kind: 'replay', fromYear: 2000, length: 3 } },
  { id: 'crash2008', label: '金融海嘯：2008 重演', scenario: { kind: 'replay', fromYear: 2008, length: 1 } },
  { id: 'both2022', label: '股債雙殺：2022 重演', scenario: { kind: 'replay', fromYear: 2022, length: 1 } },
  { id: 'late2008', label: '75 歲遇到 2008 金融海嘯', scenario: { kind: 'replay', fromYear: 2008, length: 1, atAge: 75 } },
  { id: 'boom', label: '暴漲：歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：股票波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

/** Taiwan stress scenarios anchored on Taiwan's own market history. */
export const TW_SCENARIOS = Object.freeze([
  { id: 'normal', label: '一般', scenario: { kind: 'normal' } },
  { id: 'crash1990', label: '股市泡沫破裂：1990 重演', scenario: { kind: 'replay', fromYear: 1990, length: 1 } },
  { id: 'crash2000', label: '網路泡沫：2000 重演', scenario: { kind: 'replay', fromYear: 2000, length: 1 } },
  { id: 'crash2008', label: '金融海嘯：2008 重演', scenario: { kind: 'replay', fromYear: 2008, length: 1 } },
  { id: 'both2022', label: '股債雙殺：2022 重演', scenario: { kind: 'replay', fromYear: 2022, length: 1 } },
  // a Taiwan investor's own risk: from Dec 1985 to Dec 1987 NTD per USD fell from 39.85 to 28.91
  // (−27.5%), so US assets lost that much in NTD on top of their own return. Only the currency
  // move is applied: replaying the whole of 1986–87 would also replay Taiwan's stock boom.
  { id: 'ntd1986', label: '新台幣大升值：1986–87 匯率', scenario: { kind: 'currency', change: -0.275, length: 2 } },
  { id: 'late2008', label: '75 歲遇到 2008 金融海嘯', scenario: { kind: 'replay', fromYear: 2008, length: 1, atAge: 75 } },
  { id: 'boom', label: '暴漲：你的組合歷史最佳 3 年', scenario: { kind: 'best', length: 3 } },
  { id: 'highvol', label: '高波動：美股與台股波動 ×1.5', scenario: { kind: 'volatility', factor: 1.5 } },
]);

/**
 * Ready-made Taiwan mixes (V11 compares them; the panel offers them as
 * one-click starting points). The shares are illustrations, not advice.
 */
export const TEMPLATES = Object.freeze([
  { id: 'global', label: '全球市值型', note: '美股為主、台股為輔，約 8 成股票', mix: { usStockPct: 60, twStockPct: 20, usBondPct: 15, cashPct: 5 } },
  { id: 'twFocus', label: '台股為主', note: '熟悉的本地市場，但集中在少數權值股', mix: { usStockPct: 15, twStockPct: 60, usBondPct: 20, cashPct: 5 } },
  { id: 'us6040', label: '美股美債 60/40', note: '經典股債配置，全部在美國', mix: { usStockPct: 60, twStockPct: 0, usBondPct: 40, cashPct: 0 } },
  { id: 'income', label: '保守收息', note: '一半在美債、一成定存', mix: { usStockPct: 20, twStockPct: 20, usBondPct: 50, cashPct: 10 } },
]);

/**
 * @typedef {Object} Asset
 * @property {string} key    field of a market year holding its nominal return
 * @property {string} pct    input field with its share (percent)
 * @property {string} fwd    input field with its forward-looking real return (percent)
 * @property {'stock'|'bond'|'cash'} kind
 * @property {string} label
 * @property {string} short
 *
 * @typedef {Object} Market
 * @property {string} id
 * @property {'TWD'|'USD'} currency
 * @property {Asset[]} assets
 * @property {Record<string,string>} withheldYields  asset → its income-yield field; US withholding applies to that income
 * @property {string[]} foreignKeys   assets held in USD (their return carries the exchange rate)
 * @property {object[]} templates     ready-made mixes
 * @property {object[]} scenarios     V5 market stress scenarios
 * @property {boolean} taiwanRules    勞保／國保／勞退／健保 and the Taiwan life table apply
 * @property {boolean} forwardSources forward presets come from published forecasts (forwardAssumptions.js)
 * @property {object} steps           round amounts in this currency for answers and one-click variants
 */

/** @type {Record<string, Market>} */
export const MARKETS = Object.freeze({
  tw: Object.freeze({
    id: 'tw',
    currency: 'TWD',
    assets: Object.freeze([
      { key: 'usStock', pct: 'usStockPct', fwd: 'fwdUsStockPct', kind: 'stock', label: '美股', short: '美股' },
      { key: 'twStock', pct: 'twStockPct', fwd: 'fwdStockPct', kind: 'stock', label: '台股', short: '台股' },
      { key: 'usBond', pct: 'usBondPct', fwd: 'fwdBondPct', kind: 'bond', label: '美債', short: '美債' },
      { key: 'cash', pct: 'cashPct', fwd: 'fwdCashPct', kind: 'cash', label: '台幣定存', short: '定存' },
    ]),
    withheldYields: Object.freeze({ usStock: 'usDivYield', usBond: 'usBondYield' }),
    foreignKeys: Object.freeze(['usStock', 'usBond']),
    templates: TEMPLATES,
    scenarios: TW_SCENARIOS,
    taiwanRules: true,
    forwardSources: true,
    // NT$10,000 less / NT$30,000 more: about the same share of a typical budget as $300 / $1,000
    steps: Object.freeze({ saving: 100, balance: 10_000, less: 10_000, more: 30_000, save: 10_000, lessText: '1 萬', moreText: '3 萬', saveText: '1 萬' }),
  }),
  us: Object.freeze({
    id: 'us',
    currency: 'USD',
    assets: Object.freeze([
      { key: 'stock', pct: 'stockPct', fwd: 'fwdStockPct', kind: 'stock', label: '股票', short: '股' },
      { key: 'bond', pct: 'bondPct', fwd: 'fwdBondPct', kind: 'bond', label: '債券', short: '債' },
      { key: 'cash', pct: 'cashPct', fwd: 'fwdCashPct', kind: 'cash', label: '現金', short: '現金' },
    ]),
    withheldYields: Object.freeze({}),
    foreignKeys: Object.freeze([]),
    templates: Object.freeze([]),
    scenarios: US_SCENARIOS,
    taiwanRules: false,
    forwardSources: false,
    steps: Object.freeze({ saving: 10, balance: 1_000, less: 300, more: 1_000, save: 300, lessText: '$300', moreText: '$1,000', saveText: '$300' }),
  }),
});

export const MARKET_IDS = Object.freeze(Object.keys(MARKETS));

/** The market for a dataset id (or a dataset / inputs object); unknown ids get the US market. */
export function marketFor(idOrObject) {
  const id = typeof idOrObject === 'string' ? idOrObject : idOrObject?.datasetId ?? idOrObject?.id;
  return MARKETS[id] ?? MARKETS.us;
}
