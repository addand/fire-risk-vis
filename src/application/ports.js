/**
 * Ports (interfaces) that the application layer depends on. Adapters in
 * src/adapters implement them; the use cases never import an adapter.
 *
 * One market year holds a nominal return (fraction) for every asset of its
 * market (markets.js), in the dataset's currency, plus inflation. Which asset
 * fields exist depends on the dataset:
 *   tw: usStock, twStock, usBond, cash (NTD; US assets already converted, before withholding)
 *   us: stock, bond, cash (USD)
 *
 * @typedef {Object} MarketYear
 * @property {number} year
 * @property {number} inflation      CPI change, December to December
 * @property {number} [usStock]      tw: US stocks in NTD, unhedged
 * @property {number} [twStock]      tw: Taiwan stocks (TAIEX with dividends)
 * @property {number} [usBond]       tw: US 10-year Treasuries in NTD, unhedged
 * @property {number} [cash]         NTD 1-year deposits (tw) or cash (us)
 * @property {number} [stock]        us: S&P composite with dividends
 * @property {number} [bond]         us: 10-year Treasuries
 * @property {number} [fxChange]     tw: change of NTD per USD (December averages)
 * @property {number} [usDivYield]   tw: US dividend yield (dividends ÷ last December's price); withheld 30%
 * @property {number} [usBondYield]  tw: last December's 10-year yield; withheld 30%
 *
 * @typedef {Object} Dataset
 * @property {string} id                  a market id (markets.js)
 * @property {string} name
 * @property {string} currency
 * @property {number} firstYear
 * @property {number} lastYear
 * @property {MarketYear[]} years
 * @property {number} [assumedDividendYield] tw: Taiwan dividend yield used before 2003
 * @property {boolean} [netOfWithholding]    set on derived datasets whose returns are already net of US withholding
 *
 * @typedef {Object} MarketDataRepository
 * @property {(id: string) => Promise<Dataset>} load
 */
export {};
