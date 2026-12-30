// 配色檢查（Alex 2026-12-30 配色分三層）：一般視覺、紅綠色盲（protan／deutan）下兩色差多少，灰階亮度。
// 色差用 OKLab 距離 ×100；色盲模擬用 Machado、Oliveira、Fernandes（2009）嚴重度 1.0 的矩陣。
// 門檻：一般視覺 ≥ 15 才分得出來；色盲 ≥ 8 是目標，6～8 要有第二種提示（文字、符號、斜紋）。
const s2lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lin = (hex) => [1, 3, 5].map((i) => s2lin(parseInt(hex.slice(i, i + 2), 16) / 255));

const MACHADO = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};

function oklabFromLin([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function simulate(hex, kind) {
  const c = lin(hex);
  const M = MACHADO[kind];
  return M.map((row) => Math.max(0, Math.min(1, row[0] * c[0] + row[1] * c[1] + row[2] * c[2])));
}

/** OKLab 色差 ×100；kind = 'protan' | 'deutan' 時先模擬色盲。 */
export function deltaE(a, b, kind) {
  const p = oklabFromLin(kind ? simulate(a, kind) : lin(a));
  const q = oklabFromLin(kind ? simulate(b, kind) : lin(b));
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** 色盲下比較難分的那一種的色差。 */
export const cvdDeltaE = (a, b) => Math.min(deltaE(a, b, 'protan'), deltaE(a, b, 'deutan'));

/** OKLCH 的亮度 L（0～1）。灰階印出來時，亮度差不多的顏色會變成差不多的灰。 */
export const lightness = (hex) => oklabFromLin(lin(hex))[0];

/** OKLCH 色相（度）。 */
export function hue(hex) {
  const [, a, b] = oklabFromLin(lin(hex));
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

/** WCAG 對比。 */
export function contrast(a, b) {
  const y = (hex) => {
    const [r, g, bl] = lin(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [y(a), y(b)].sort((x, z) => z - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 兩兩比較，回傳最難分的一對。 */
export function worstPair(colors, fn) {
  let worst = { value: Infinity, pair: null };
  for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) {
    const v = fn(colors[i], colors[j]);
    if (v < worst.value) worst = { value: v, pair: [colors[i], colors[j]] };
  }
  return worst;
}
