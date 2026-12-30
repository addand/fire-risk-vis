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

/**
 * 擲骰說明：「擲骰 40%「熱水器又壞」：沒發生，逃過一劫」。
 * stake 說的是機率那一邊（success）的事；lucky 是擲到的這邊比另一邊好或差。
 */
export function diceTag(dice) {
  if (!dice) return '';
  const pct = Math.round(dice.p * 100);
  const lucky = dice.lucky;
  if (dice.stake) {
    const tone = lucky === true ? (dice.success ? '，運氣不錯' : '，逃過一劫') : lucky === false ? (dice.success ? '，運氣不好' : '，可惜') : '';
    return `擲骰 ${pct}%「${dice.stake}」：${dice.success ? '發生了' : '沒發生'}${tone}`;
  }
  return `擲骰 ${pct}%：${lucky === true ? '運氣不錯' : lucky === false ? '運氣不好' : dice.success ? '發生了' : '沒發生'}`;
}

/** dice-tag 的 class：好運、壞運、普通。 */
export function diceClass(dice) {
  return `dice-tag ${dice.lucky === true ? 'good' : dice.lucky === false ? 'bad' : 'even'} ${dice.success ? 'hit' : 'miss'}`;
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
  poor_happy: '錢少笑聲多',
  rich_quiet: '存摺很厚的安靜日子',
  memories: '把錢換成回憶',
  laughing: '一路笑著撐過來',
  long_road: '走得很遠的路',
  kept_money: '守住了錢，少了點日子',
  impermanence: '人生無常',
  dependent: '靠別人過完下半生',
};
export const ENDING_COLORS = {
  full: '#2b8a3e',
  poor_happy: '#e8590c',
  rich_quiet: '#1971c2',
  memories: '#c2255c',
  laughing: '#e0a800',
  long_road: '#0c8599',
  kept_money: '#6741d9',
  impermanence: '#868e96',
  dependent: '#5c3d2e',
};
