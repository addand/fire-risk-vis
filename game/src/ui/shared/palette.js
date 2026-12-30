// 圖表用的分類色（Alex 2026-12-30 配色分三層）。CSS 的 :root 有同樣的值（--you、--cat-1…--cat-4、--cat-other），
// tests/game/palette.test.js 會比對兩邊，改一邊就要改另一邊。
import { ENDING_TYPES } from './format.js';

/** 焦點色：只給「你」。 */
export const YOU_COLOR = '#e03131';
/**
 * 結局分類色：你的結局用第 1 色（深藍），其餘依人數多寡用第 2～4 色（橘、粉紅、黃）。
 * 四色兩兩都過色盲檢查，而且刻意避開財富（金）、健康（藍綠）、幸福（紫）和焦點紅，
 * 免得玩家以為某種結局和某個指標有關（Alex 2026-12-30）。
 */
export const CATEGORY_COLORS = ['#1f3f7a', '#fd7e14', '#f783ac', '#ffd43b'];
/** 沒上色的結局都歸「其他」。 */
export const OTHER_COLOR = '#dee2e6';

/**
 * 100 個平行的你：只讓你的結局和其他人最多的 3 種結局有顏色，其餘歸成灰色「其他」。
 * 9 種結局沒有好壞順序，所以不用漸層；人眼一次分得清的顏色有限，所以最多 4 色＋灰。
 * @param {string[]} types 每個平行的你的結局（含你自己）
 * @param {string} myType 你的結局
 */
export function endingPalette(types, myType) {
  const counts = Object.fromEntries(ENDING_TYPES.map((t) => [t, 0]));
  for (const t of types) if (t in counts) counts[t]++;
  const others = ENDING_TYPES.filter((t) => t !== myType && counts[t] > 0).sort((a, b) => counts[b] - counts[a] || ENDING_TYPES.indexOf(a) - ENDING_TYPES.indexOf(b));
  const colored = [myType, ...others.slice(0, CATEGORY_COLORS.length - 1)];
  const colorMap = new Map(colored.map((t, i) => [t, CATEGORY_COLORS[i]]));
  const rest = ENDING_TYPES.filter((t) => counts[t] > 0 && !colorMap.has(t));
  return {
    counts,
    colored,
    rest,
    otherCount: rest.reduce((s, t) => s + counts[t], 0),
    colorOf: (t) => colorMap.get(t) || OTHER_COLOR,
  };
}
