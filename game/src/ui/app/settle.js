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
    // 去年「明年見真章」的決定今年揭曉：停久一點，讓開獎看得到
    reveal: entry.reveal || null,
    dramatic: stock <= DRAMATIC_DOWN || stock >= DRAMATIC_UP || !!entry.reveal,
  };
}

/** 結算拍要停多久（毫秒）。 */
export function settleMs(info, speed) {
  if (!info) return 0;
  return Math.round((info.dramatic ? SETTLE_MS.dramatic : SETTLE_MS.normal) * speedFactor(speed));
}

const pctText = (x) => {
  const p = Math.round((x || 0) * 1000) / 10;
  const v = Math.abs(p) >= 10 ? Math.round(Math.abs(p)) : Math.abs(p);
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${v}%`;
};
const LIFESTYLE_NAMES = { frugal: '精打細算', normal: '一般', comfortable: '寬裕' };

/**
 * 年底結算畫面的資料（Alex 2026-12-30）：每個數字都來自引擎的 history（ledger、returns、shares）。
 * rows 依序是 年初 → 市場賺到 → 生活花費 → 事件花費 → 收入／補助 → 事件進帳 → 借款 → 還家人 → 年底，
 * 0 的列不顯示（年初、市場、生活、收入、年底一定顯示）；年初 + 各列 = 年底，小到不到 0.1 萬的也列出來，才加得起來。
 */
export function settleCardInfo(entry, { decision = null, age = null } = {}) {
  if (!entry || !entry.ledger) return null;
  const L = entry.ledger;
  const base = settleInfo(entry, { decision: !!decision });
  const stock = entry.stockReturn || 0;
  // 市場標籤：今年的股市事件（大跌、狂潮）用事件名字，其他用天氣
  const marketEvent = decision && (decision.marker === 'crash' || decision.marker === 'boom') ? decision.title : null;
  const tag = `${marketEvent || base.label}｜${base.stockText}`;
  const sh = entry.shares || { stock: 0, bond: 0, cash: 0 };
  const rt = entry.returns || {};
  const invest = [
    { key: 'stock', name: '股票', share: sh.stock || 0, ret: rt.stock || 0 },
    { key: 'bond', name: '債券', share: sh.bond || 0, ret: rt.bond || 0 },
    ...((sh.cash || 0) > 0.001 ? [{ key: 'cash', name: '定存', share: sh.cash, ret: rt.cash || 0 }] : []),
  ].map((x) => ({ ...x, shareText: `${Math.round(x.share * 100)}%`, retText: pctText(x.ret), dir: x.ret > 0.0005 ? 'up' : x.ret < -0.0005 ? 'down' : 'flat' }));
  const portfolio = rt.portfolio ?? entry.realReturn ?? 0;
  const eventOut = (L.eventOut || 0) + (L.carried || 0);
  const all = [
    { key: 'market', name: '市場賺到', value: L.market, always: true },
    { key: 'spending', name: '生活花費', value: L.spending, always: true },
    { key: 'events', name: '事件花費', value: eventOut },
    { key: 'income', name: '收入（勞保、打工、補助）', value: L.income, always: true },
    { key: 'eventIn', name: '事件進帳', value: L.eventIn },
    { key: 'borrowed', name: '借來的錢', value: L.borrowed },
    { key: 'repaid', name: '還家人的錢', value: L.repaid },
  ];
  const rows = all.filter((r) => r.always || Math.abs(r.value) >= 1e-6).map((r) => ({ ...r, text: signWanExact(r.value), dir: r.value > 0.05 ? 'up' : r.value < -0.05 ? 'down' : 'flat' }));
  const change = L.end - L.start;
  const spent = -(L.spending || 0) + -eventOut;
  return {
    yearIndex: entry.yearIndex,
    age: entry.age,
    nextAge: age ?? entry.age + 1,
    tag,
    dir: base.dir,
    dramatic: base.dramatic,
    invest,
    portfolio,
    portfolioText: pctText(portfolio),
    inflationText: pctText(entry.inflation || 0),
    start: L.start,
    end: L.end,
    rows,
    change,
    changeText: signWanExact(change),
    debt: entry.debt || 0,
    spent,
    living: -(L.spending || 0),
    eventSpent: -eventOut,
    lifestyle: LIFESTYLE_NAMES[entry.lifestyle] || '',
    reveal: entry.reveal || null,
  };
}

/** ±12 萬（四捨五入到萬；不到 1 萬寫一位小數，0 寫 0 萬）。 */
export function signWanExact(v) {
  const a = Math.abs(v || 0);
  if (a < 1e-6) return '0 萬';
  const s = a < 0.05 ? '不到 0.1 萬' : a >= 10 ? wan(a) : `${Math.round(a * 10) / 10} 萬`;
  return `${v < 0 ? '−' : '+'}${s}`;
}
