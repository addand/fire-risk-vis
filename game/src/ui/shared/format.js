// Formatting only. No game math here.

const nf0 = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });

/** 萬 amount → "1,840 萬" (rounded). */
export function wan(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${nf0.format(Math.round(v))} 萬`;
}

/** 元 amount → "40,000 元". */
export function yuan(v) {
  return `${nf0.format(Math.round(v || 0))} 元`;
}

/** 萬／年 → 每月元 "約 21,000 元／月". */
export function wanPerYearAsMonthly(v) {
  return `約 ${nf0.format(Math.round(((v || 0) * 10000) / 12 / 100) * 100)} 元／月`;
}

export function int(v) {
  return Math.round(v ?? 0);
}

export function pct(v, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${(v * 100).toFixed(digits)}%`;
}

export function signed(v) {
  const r = Math.round(v);
  if (r > 0) return `+${r}`;
  if (r < 0) return `−${Math.abs(r)}`;
  return '0';
}

export const INDEX_NAMES = { wealth: '財富', health: '健康', happiness: '幸福' };
export const INDEX_KEYS = ['wealth', 'health', 'happiness'];

/** "幸福 +3、健康 −1" from a deltas object; empty string if nothing moved. */
export function deltaLine(deltas) {
  if (!deltas) return '';
  return INDEX_KEYS.filter((k) => Math.round(deltas[k] || 0) !== 0)
    .map((k) => `${INDEX_NAMES[k]} ${signed(deltas[k])}`)
    .join('、');
}

/** 擲骰說明：「擲骰：好結果（70%）・神清氣爽」。 */
export function diceTag(dice) {
  if (!dice) return '';
  const pct = Math.round(dice.p * 100);
  const name = dice.good ? '好結果' : '壞結果';
  return `擲骰：${name}（${dice.good ? pct : 100 - pct}%）${dice.title ? `・${dice.title}` : ''}`;
}

/** dice-tag 的 class：好結果、壞結果。 */
export function diceClass(dice) {
  return `dice-tag ${dice.good ? 'good' : 'bad'}`;
}

/** 擲骰那一邊造成的變化，給「擲骰結果：…」那一行。 */
export function diceEffectLine(dice) {
  const moved = deltaLine(dice.deltas);
  const money = dice.moneyText || '';
  if (moved || money) return [moved, money].filter(Boolean).join(' ');
  return dice.later ? '幾年後才會看到' : '這次沒有影響';
}

export const LIFESTYLE_LABELS = { frugal: '精打細算', normal: '一般', comfortable: '寬裕' };
export const HOME_LABELS = { own: '自有房', rent: '租屋', family: '和家人同住' };
export const FAMILY_LABELS = {
  single: '單身，沒有兒女',
  single_kids: '單身，有兒女',
  partner: '有伴侶，沒有兒女',
  partner_kids: '有伴侶，也有兒女',
};
export const PORTFOLIO_LABELS = {
  conservative: '保守（股 30／債 70）',
  balanced: '平衡（股 60／債 40）',
  aggressive: '積極（股 90／債 10）',
};
export const SEVERITY_LABELS = { small: '小事件', medium: '中事件', big: '大事件' };
export const RARITY_LABELS = { common: '', uncommon: '不常見', rare: '稀有', legend: '傳說' };

export const ENDING_TYPES = ['full', 'poor_happy', 'rich_quiet', 'memories', 'laughing', 'long_road', 'kept_money', 'impermanence', 'dependent'];
export const ENDING_FALLBACK_NAMES = {
  full: '圓滿的一生',
  poor_happy: '錢不多，但健康又開心',
  rich_quiet: '錢夠身體好，就是不開心',
  memories: '錢夠又開心，身體先投降',
  laughing: '錢少身體差，還是笑著過',
  long_road: '身體硬朗，但錢少不開心',
  kept_money: '守住了錢，賠上身體和心情',
  impermanence: '錢、身體、心情都沒撐住',
  dependent: '錢先用完，靠別人過下半生',
};
