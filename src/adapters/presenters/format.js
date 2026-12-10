/** Formatting helpers shared by presenters. */
export function currencyFormatter(currency) {
  const nf = new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  });
  // zh-TW renders TWD as a bare "$"; make the currency explicit
  if (currency === 'TWD') return (v) => `NT${nf.format(Math.round(v))}`;
  return (v) => nf.format(Math.round(v));
}

/** Compact money for axes: 1.2M / 3,000萬 */
export function compactMoney(currency) {
  if (currency === 'TWD') {
    return (v) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}億` : `${Math.round(v / 1e4).toLocaleString('zh-TW')}萬`);
  }
  return (v) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}k`);
}

export const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
