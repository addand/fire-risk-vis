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

/**
 * Compact money for axis ticks that are `step` apart: enough decimals that
 * neighbouring ticks never print the same label (7.5萬 next to 8萬, not 8萬 twice).
 */
export function compactMoneyForStep(currency, step) {
  const unit = currency === 'TWD' ? 1e4 : 1e3;
  const ratio = step / unit;
  const digits = ratio >= 1 && Number.isInteger(ratio) ? 0 : ratio >= 0.1 ? 1 : 2;
  if (currency === 'TWD') return (v) => `${(v / unit).toLocaleString('zh-TW', { minimumFractionDigits: digits, maximumFractionDigits: digits })}萬`;
  return (v) => `$${(v / unit).toFixed(digits)}k`;
}

export const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;

/** Zero money in words that read naturally in each currency (「0 元」, 「$0」). */
export const zeroMoney = (currency) => (currency === 'TWD' ? '0 元' : '$0');

/** The money unit next to an input field. */
export const moneyUnit = (currency) => (currency === 'TWD' ? '元' : 'US$');
