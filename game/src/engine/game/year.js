/** 一年怎麼過（runYear）：分成市場與現金流、生活、導演、記錄四段。直接改 g.state。 */
import { V, clampIndex } from '../config/assumptions.js';
import { streamFor } from '../core/streams.js';
import { realReturn, stockReturn } from '../core/market.js';
import { spendingFor, incomeFor, wealthScore, lifestyleOf } from '../core/finance.js';
import { updateHealth, updateHappiness } from '../core/indices.js';
import { applyEffects, makeCtx } from '../rules/effects.js';
import { selectDecision, pickGray, pruneChains, worldOf } from '../rules/director.js';
import { round1, snap, diff } from './util.js';
import { logEntry, revealOf } from './log.js';
import { healthEnds, dependEnds } from './fate.js';
import { mustDepend, debtCap } from '../rules/survival.js';
import { setPending, finish } from './decision.js';

/**
 * 過一年：市場與現金流 → 健康與幸福 → 伴侶 → 到期效果 → 財富 → 導演（可能停在待決定）→ 灰字 → history。
 * 待決定時 age 已經往下一年走，pending 帶著它自己的 yearIndex／age。
 */
export function runYear(g) {
  const { state, market, world } = g;
  if (state.phase === 'over') return;
  if (state.phase === 'decision') throw new Error('pending decision');
  const yi = state.yearIndex;
  const age = state.age;
  const my = market[world.seq[world.preYears + yi]];
  const r = realReturn(my, state.stockShare, state.bondShare, state.cashShare);
  const stock = stockReturn(my);
  const wld = worldOf(stock, my.inflation, r);

  const y = { yi, age, my, r, stock, wld };
  const m = settleMoney(g, y);
  liveYear(g, y);
  directYear(g, y);
  recordYear(g, y, m);
}

/** 1. 市場與現金流：收入、支出、錢不夠的缺口、還債、房貸、勞保入帳、換股比的回呼。 */
function settleMoney(g, y) {
  const { state, library } = g;
  const { yi, age, my, r, wld } = y;
  const before = snap(state);
  const startAssets = state.assets;
  // 這一年事件讓存款進出的錢（年底結算的明細用；去年的決定已經記在去年）
  state.yearEventIn = 0;
  state.yearEventOut = 0;
  state.yearLoanIn = 0;
  const shares = { stock: state.stockShare, bond: state.bondShare, cash: state.cashShare };
  const inc = incomeFor(state, age, yi);
  state.lifestyle = lifestyleOf(state);
  const sp = spendingFor(state, age, yi);
  // 上一年選項花費超過存款、從零用錢挪的部分，今年要從生活費裡省下來
  const carried = state.pocketShort || 0;
  state.pocketShort = 0;
  const available = state.assets + inc.total;
  const carriedPaid = Math.min(carried, Math.max(0, available));
  const base = available - sp.total - carriedPaid;
  let moneyOutNow = false;
  let assetsBase;
  // 缺口：今年的支出加上去年欠著的零用錢，存款加收入付不起的部分
  const gap = Math.max(0, -base) + (carried - carriedPaid);
  state.flows.out.other += carriedPaid;
  state.yearMarketGain = 0;
  // 錢不夠不能憑空付（Alex 2026-12-30）：先把非必要的生活費砍到基本生活費，還不夠的部分記成欠款
  let cut = 0;
  let borrowed = 0;
  if (base < 0) {
    const persons = 1 + (state.family.partner && state.family.partnerAlive ? 1 : 0);
    const basicLiving = (V.broke.basicMonthly * 12 * persons) / 10000;
    cut = Math.min(gap, Math.max(0, sp.living - basicLiving));
    borrowed = gap - cut;
    state.assets = 0;
    assetsBase = 0;
    if (state.moneyOutAge === null) {
      state.moneyOutAge = age;
      moneyOutNow = true;
    }
    // 去年欠著的零用錢今年一定付掉（靠少花或借錢）
    state.flows.out.other += carried - carriedPaid;
    if (borrowed > 0) {
      state.familyDebt = (state.familyDebt || 0) + borrowed;
      state.flows.in.borrowed += borrowed;
    }
  } else {
    assetsBase = base;
    // 投資報酬只算在付完支出後還在的錢上；資產是 0 就沒有報酬
    const gain = base * r;
    state.yearMarketGain = gain;
    state.assets = base + gain;
    // 市場損益：淨值為正記在 in.market，為負記在 out.marketLoss（桑基圖兩邊加總相等）
    const net = state.flows.in.market - state.flows.out.marketLoss + gain;
    state.flows.in.market = Math.max(0, net);
    state.flows.out.marketLoss = Math.max(0, -net);
  }
  // 今年錢在付完支出後就用完了：市場漲跌跟你的錢無關，股市大跌、狂潮的決定不會出
  if (!(assetsBase > 0)) wld.portfolio = null;
  const f = state.flows;
  f.in.laborInsurance += inc.labor;
  f.in.work += inc.work;
  f.out.living += sp.living - cut;
  f.out.medical += sp.medical;
  f.out.care += sp.care;
  f.out.loan += sp.loan;
  // 少花的生活費和借來的錢都會壓低幸福；醫療和照顧有付（借來的也算），健康不另外扣
  state.yearNeed = sp.total;
  state.yearBorrowed = borrowed;
  if (gap > 0.05 && sp.total > 0) {
    const b0 = snap(state);
    const cutRatio = Math.min(1, cut / sp.total);
    const debtRatio = Math.min(1, borrowed / sp.total);
    state.indices.happiness = clampIndex(state.indices.happiness - V.broke.happinessAtFullGap * cutRatio - V.broke.debtHappinessAtFull * debtRatio);
    state.yearGap = cut;
    state.yearGapDeltas = diff(b0, snap(state));
  } else {
    state.yearGap = 0;
    state.yearGapDeltas = null;
  }
  // 欠家人的錢：有存款時慢慢還
  let repaid = 0;
  if ((state.familyDebt || 0) > 0 && state.assets > 0) {
    let pay = Math.min(state.familyDebt, state.assets * V.broke.repayShare);
    // 只剩一點點（≤ 500 元）就一次還清，欠款和流向對得起來
    if (state.familyDebt - pay <= 0.05 && state.assets >= state.familyDebt) pay = state.familyDebt;
    state.assets -= pay;
    state.familyDebt -= pay;
    state.flows.out.repaid += pay;
    repaid = pay;
    if (state.familyDebt <= 0.05) {
      state.familyDebt = 0;
      logEntry(state, { kind: 'system', text: state.family.kids ? '跟孩子借的錢還清了。孩子說不用還，你還是還了。' : '跟親友借的錢還清了。你請大家吃了一頓飯。', marker: 'debtPaid' });
    }
  }
  const hadLoan = state.loan.balance > 0;
  state.loan.balance = Math.max(0, state.loan.balance - sp.loanNominal);
  if (hadLoan && state.loan.balance <= 1e-9) {
    state.loan.balance = 0;
    logEntry(state, { kind: 'system', text: `${age} 歲，房貸繳完了。之後每個月少一筆固定支出。`, marker: 'loanDone' });
  }
  state.nominalFactor = state.nominalFactor / (1 + my.inflation);
  if (state.laborInsurance.annual > 0 && age === state.laborInsurance.startAge) {
    logEntry(state, {
      kind: 'system',
      text: `勞保年金第一次入帳：每月約 ${String(state.laborInsurance.monthly).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} 元。`,
      marker: 'labor',
    });
  }
  if (moneyOutNow) {
    logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子；收入不夠的那年，生活費要砍到最低，還得想辦法撐下去。', marker: 'moneyOut' });
  }
  // 換股比的揭曉（Alex 2026-12-30）：去年「明年見真章」的決定，今年用真實報酬開獎，和沒改配置比多了或少了多少
  state.yearReveal = null;
  for (const d of state.delayed) {
    if (d.callback && d.atYearIndex === yi && d.callback.kind === 'portfolio') {
      const rFrom = realReturn(my, d.callback.from.stockShare, d.callback.from.bondShare, d.callback.from.cashShare);
      const rTo = realReturn(my, d.callback.to.stockShare, d.callback.to.bondShare, d.callback.to.cashShare);
      const rv = revealOf(state, library, d, { yi, base: Math.max(0, assetsBase), rFrom, rTo, stock: y.stock });
      if (rv.text) state.yearReveal = rv;
      logEntry(state, { kind: 'system', text: rv.log, eventId: d.sourceId || undefined, marker: rv.text ? 'reveal' : null, ...(rv.text ? { reveal: rv } : {}) });
    }
  }
  state.delayed = state.delayed.filter((d) => !(d.callback && d.atYearIndex <= yi));

  return { before, startAssets, inc, sp, cut, borrowed, carried, repaid, shares, carriedPaid };
}

/** 2–4. 健康與幸福、伴侶、到期的延遲效果，最後重算財富。 */
function liveYear(g, y) {
  const { state, library } = g;
  const { yi, age } = y;
  // 2–3. 健康與幸福
  updateHealth(state, streamFor(state.seed, 'health', yi), age, yi);
  updateHappiness(state, yi);

  // 伴侶
  if (state.family.partner && state.family.partnerAlive && state.fate.partnerDeathAge !== null && age >= state.fate.partnerDeathAge) {
    state.family.partnerAlive = false;
    state.flags.partner_passed = true;
    if (library.pools.partnerLoss.length) state.flags._partner_loss_pending = true;
    else {
      const b = snap(state);
      state.indices.happiness = clampIndex(state.indices.happiness + V.happiness.partnerLoss);
      logEntry(state, { kind: 'system', text: '這一年，老伴先走了一步。', deltas: diff(b, snap(state)) });
    }
  }

  // 6a. 到期的延遲效果
  const dueEffects = state.delayed.filter((d) => d.effects && d.atYearIndex <= yi);
  if (dueEffects.length) {
    state.delayed = state.delayed.filter((d) => !(d.effects && d.atYearIndex <= yi));
    for (const d of dueEffects) {
      const card = d.sourceId ? library.byId[d.sourceId] || null : null;
      const b = snap(state);
      const ctx = makeCtx(card, yi, age, 1);
      applyEffects(state, d.effects, ctx);
      state.indices.wealth = wealthScore(state, age + 1, yi + 1);
      const text = ctx.notes.length ? ctx.notes.join(' ') : card ? `「${card.title}」的後續。` : '過去的決定有了後續。';
      logEntry(state, {
        kind: 'system',
        text,
        eventId: card ? card.id : undefined,
        deltas: diff(b, snap(state)),
        money: ctx.money ? round1(ctx.money) : undefined,
      });
      if (ctx.moneyOutNow) logEntry(state, { kind: 'system', text: '存款歸零了。接下來靠勞保年金過日子；收入不夠的那年，生活費要砍到最低，還得想辦法撐下去。', marker: 'moneyOut' });
    }
  }

  // 4. 財富重算
  state.indices.wealth = wealthScore(state, age + 1, yi + 1);

}

/** 5–9. 導演：可能停在一個待決定；市場新聞；沒有決定的年份寫一句灰字；過期的限時效果。 */
function directYear(g, y) {
  const { state, library } = g;
  const { yi, my, stock, wld } = y;
  // 求生模式撐不下去：這一年人生先結算，不再出事件（健康和壽命還沒到才算）
  if (state.indices.health > 0.5 && y.age < state.fate.deathAge && mustDepend(state, library)) {
    y.depend = true;
    return;
  }
  // 5–8. 導演
  pruneChains(state, library, yi);
  const erng = streamFor(state.seed, 'event', yi);
  const sel = selectDecision(state, library, yi, wld, erng);
  if (sel) setPending(g, sel, wld);
  const worldDecision = sel && sel.card.trigger === 'world';
  if (!worldDecision && (wld.crash || wld.boom || wld.inflationHigh)) {
    const pct = Math.round(stock * 100);
    // 錢用完以後手上沒有股票，股市的漲跌只是新聞（Alex 2026-12-30 回報）
    // 付完支出就沒有錢可以投資（今年沒有市場損益）
    const broke = wld.portfolio === null;
    // 新聞寫股市的漲跌，也寫你的資產因為市場實際變了多少，兩個數字都是引擎當年用的
    const gain = state.yearMarketGain || 0;
    const mine = Math.abs(gain) < 0.5 ? '你的資產幾乎沒受影響。' : gain < 0 ? `你的資產因為市場少了大約 ${Math.round(-gain).toLocaleString('en-US')} 萬。` : `你的資產因為市場反而多了大約 ${Math.round(gain).toLocaleString('en-US')} 萬。`;
    const text = wld.crash
      ? broke ? `股市跌了 ${-pct}%。你手上已經沒有股票，這次跌的不是你的錢。` : `股市跌了 ${-pct}%。${mine}`
      : wld.boom
        ? broke ? `股市漲了 ${pct}%，連菜市場都在聊股票。你手上已經沒有股票，只能聽聽。` : `股市漲了 ${pct}%，連菜市場都在聊股票。${mine}`
        : `通膨 ${Math.round(my.inflation * 100)}%，便當又漲價了。`;
    logEntry(state, { kind: 'world', text, marker: broke ? undefined : wld.crash ? 'crash' : wld.boom ? 'boom' : undefined });
  }
  // 9. 灰字
  if (!sel) {
    const gray = pickGray(state, library, erng, wld);
    if (gray) {
      const b = snap(state);
      if (gray.delta) {
        if (gray.delta.happiness) state.indices.happiness = clampIndex(state.indices.happiness + gray.delta.happiness);
        if (gray.delta.health) state.indices.health = clampIndex(state.indices.health + gray.delta.health);
      }
      state.grayUsed[gray.id] = (state.grayUsed[gray.id] || 0) + 1;
      logEntry(state, { kind: 'gray', severity: 'gray', text: gray.text, deltas: diff(b, snap(state)), eventId: gray.id });
    }
  }
  // 過期的限時效果
  state.timed = state.timed.filter((t) => t.untilYearIndex > yi);

}

/**
 * 存款怎麼變的：年初 + 市場 + 收入 + 借款 − 生活花費 − 去年事件的尾款 − 還家人 + 事件進帳 − 事件花費 = 年底。
 * 錢不夠那年，生活費只算真的花掉的（砍掉的部分不算），缺的用借款補上，所以一樣加得起來。
 * 之後的決定（applyChoice）會把它的花費和進帳補進同一年。
 */
export function ledgerOf(state, m) {
  return {
    start: m.startAssets,
    market: state.yearMarketGain || 0,
    income: m.inc.total,
    borrowed: m.borrowed + (state.yearLoanIn || 0),
    spending: -(m.sp.total - m.cut),
    carried: -m.carried,
    repaid: -m.repaid,
    eventIn: state.yearEventIn || 0,
    eventOut: -(state.yearEventOut || 0),
    end: state.assets,
  };
}

/** 10. 記下這一年（history），健康歸零或壽命到了就結束，不然進下一年。 */
function recordYear(g, y, m) {
  const { state } = g;
  const { yi, age, my, r, stock } = y;
  // 10. history
  const after = snap(state);
  state.history.push({
    yearIndex: yi,
    age,
    calendarYear: state.calendarYear,
    assets: state.assets,
    wealth: after.wealth,
    health: after.health,
    happiness: after.happiness,
    // 年初的數字：事件拍顯示這些，結算拍從這裡滾到年底（Alex 2026-12-30）
    start: { assets: m.startAssets, wealth: m.before.wealth, health: m.before.health, happiness: m.before.happiness },
    realReturn: r,
    stockReturn: stock,
    inflation: my.inflation,
    marketYear: my.year,
    income: m.inc.total,
    spending: m.sp.total - m.cut,
    marketGain: state.yearMarketGain || 0,
    need: state.yearNeed ?? m.sp.total,
    gap: state.yearGap || 0,
    gapDeltas: state.yearGapDeltas || null,
    carriedPaid: m.carriedPaid,
    repaid: m.repaid,
    living: m.sp.living - m.cut,
    borrowed: m.borrowed,
    debt: state.familyDebt || 0,
    lender: state.family.kids ? '孩子' : '親友',
    // 淨資產 = 存款 − 欠款，資產線可以跌到 0 以下（Alex 2026-12-30）
    net: state.assets - (state.familyDebt || 0),
    lifestyle: state.lifestyle,
    deltas: diff(m.before, after),
    // 年底結算畫面（Alex 2026-12-30）：今年的股債比例、各自的實質報酬，和存款怎麼變的明細
    shares: m.shares,
    returns: { stock: realReturn(my, 1, 0, 0), bond: realReturn(my, 0, 1, 0), cash: realReturn(my, 0, 0, 1), portfolio: r },
    ledger: ledgerOf(state, m),
    ...(state.yearReveal ? { reveal: state.yearReveal } : {}),
  });
  state.flows.out.remaining = state.assets;
  healthEnds(state, age);
  // 求生模式撐不下去：欠款超過上限、救命索都用完（導演那一段已經判斷過，這一年沒有事件）
  if (y.depend) dependEnds(state, age, state.familyDebt, debtCap(state));
  if (age >= state.fate.deathAge) {
    if (state.phase !== 'decision') finish(g);
    return; // 死亡那年不再往下一年走（有待決定就等選完再結算）
  }
  // 然後 age+1、calendarYear+1、yearIndex+1（待決定的 pending 帶著它自己的 yearIndex / age）
  state.age += 1;
  state.yearIndex += 1;
  state.calendarYear += 1;
}

