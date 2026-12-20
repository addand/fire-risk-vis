/**
 * Adapter: MarketDataRepository backed by static JSON files under
 * public/data (served by Vite / GitHub Pages).
 * @implements {import('../../application/ports.js').MarketDataRepository}
 */
// tw = a Taiwan investor's menu in NTD (US stocks/bonds unhedged, Taiwan stocks, NTD deposits);
// tw_annual.json (Taiwan stocks/bonds only) is an input of scripts/preprocess_tw_investor.py, not loaded by the site
const FILES = { us: 'us_shiller_annual.json', tw: 'tw_investor_annual.json' };

export function createFetchMarketDataRepository(baseUrl = import.meta.env?.BASE_URL ?? '/', fetchImpl = fetch) {
  const cache = new Map();
  return {
    available: () => Object.keys(FILES),
    async load(id) {
      if (!FILES[id]) throw new Error(`unknown dataset ${id}`);
      if (!cache.has(id)) {
        cache.set(
          id,
          fetchImpl(`${baseUrl}data/${FILES[id]}`)
            .then((r) => {
              if (!r.ok) throw new Error(`無法載入資料 ${FILES[id]}（${r.status}）`);
              return r.json();
            })
            .catch((err) => {
              // forget a failed load, so the next change tries again (e.g. after the network comes back)
              cache.delete(id);
              throw err;
            }),
        );
      }
      return cache.get(id);
    },
  };
}
