/**
 * Ports (interfaces) that the application layer depends on. Adapters in
 * src/adapters implement them; the use cases never import an adapter.
 *
 * @typedef {Object} MarketYear
 * @property {number} year
 * @property {number} stock      nominal total return
 * @property {number} bond       nominal total return
 * @property {number} cash       nominal return
 * @property {number} inflation  CPI change
 *
 * @typedef {Object} Dataset
 * @property {string} id
 * @property {string} name
 * @property {string} currency
 * @property {number} firstYear
 * @property {number} lastYear
 * @property {MarketYear[]} years
 *
 * @typedef {Object} MarketDataRepository
 * @property {(id: string) => Promise<Dataset>} load
 */
export {};
