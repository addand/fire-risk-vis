// 年底結算拍：一年分成「事件拍 → 結算拍 → 下一年」（Alex 2026-12-30 確認）。
// 這裡只把引擎的 history 換成要顯示的字，數字都從引擎來。
import { wan } from '../shared/format.js';

/** 劇烈的年份停久一點：股市跌 15% 以上或漲 20% 以上。 */
export const DRAMATIC_DOWN = -0.15;
export const DRAMATIC_UP = 0.2;
/** 1× 的時間（毫秒），2×、4× 照比例縮短。 */
export const SETTLE_MS = { normal: 1000, dramatic: 2000 };
export const FLOAT_MS = 300;
export const DICE_MS = { 1: 500, 2: 150, 4: 150 };

const SPEED_FACTOR = { 1: 1, 2: 0.5, 4: 0.25 };
export const speedFactor = (speed) => SPEED_FACTOR[speed] ?? 1;

/** 市場的短標籤。紅漲綠跌照台股（Alex 2026-12-30）。 */
export function marketLabel(stock) {
  if (stock <= -0.2) return '⛈ 股災來襲';
  if (stock <= -0.05) return '🌧 市場轉弱';
  if (stock < 0.05) return '☁ 市場平平';
  if (stock < 0.2) return '🌤 穩健成長';
  return '☀ 股市大漲';
}

const signWan = (v) => {
  const r = Math.round(v);
  if (r === 0) return '0 萬';
  return `${r < 0 ? '−' : '+'}${wan(Math.abs(r))}`;
};

/**
 * 某一年的結算。total = 年底 − 年初；market = 當年市場損益；life = 其他（生活費、收入、事件花費、還債）。
 * life + market = total，一定加得起來。
 */
export function settleInfo(entry, { decision = false } = {}) {
  if (!entry) return null;
  const start = entry.start ? entry.start.assets : entry.assets;
  const total = entry.assets - start;
  const market = entry.marketGain || 0;
  const life = total - market;
  const stock = entry.stockReturn || 0;
  const pct = Math.round(stock * 100);
  // 付完支出就沒有錢可以投資：市場損益是 0
  const noStock = Math.abs(market) < 1e-9 && Math.abs(stock) > 0.005;
  const dir = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
  return {
    yearIndex: entry.yearIndex,
    age: entry.age,
    label: noStock ? '💸 手上沒有股票' : marketLabel(stock),
    dir,
    arrow: dir === 'up' ? '↗' : dir === 'down' ? '↘' : '→',
    stockText: `股市 ${dir === 'up' ? '↗' : dir === 'down' ? '↘' : '→'} ${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`,
    start,
    end: entry.assets,
    total,
    market,
    life,
    lifeName: decision ? '事件與生活' : '生活',
    totalText: signWan(total),
    marketText: signWan(market),
    lifeText: signWan(life),
    dramatic: stock <= DRAMATIC_DOWN || stock >= DRAMATIC_UP,
  };
}

/** 結算拍要停多久（毫秒）。 */
export function settleMs(info, speed) {
  if (!info) return 0;
  return Math.round((info.dramatic ? SETTLE_MS.dramatic : SETTLE_MS.normal) * speedFactor(speed));
}
