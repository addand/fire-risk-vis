/** 退休紀錄：寫一筆紀錄、事件文字的佔位符、換股比決定的揭曉。 */
import { yearsOfRunway } from '../core/finance.js';
import { fmtMoney } from './util.js';
import { fillTemplate, diceTextFor } from '../content/text.js';

/** 事件文字可用的佔位符：{age} {year} {stockPct} {inflationPct} {npc} {marketWan} {portfolioPct} {assets} {runway}。 */
export function runwayText(y) {
  if (y < 1) return '不到 1';
  return String(Math.round(y));
}

export function textVars(state, card, wld) {
  const n = card.npc ? state.npcs.find((x) => x.id === card.npc) : null;
  return {
    age: state.age,
    year: state.calendarYear,
    stockPct: wld ? Math.round(Math.abs(wld.stock) * 100) : undefined,
    // 你的資產今年因為市場變了多少（萬、%），和紀錄、資產線用同一個數字
    marketWan: state.yearMarketGain !== undefined ? Math.round(Math.abs(state.yearMarketGain)).toLocaleString('en-US') : undefined,
    portfolioPct: wld && wld.portfolio !== null ? Math.round(Math.abs(wld.portfolio) * 100) : undefined,
    inflationPct: wld ? Math.round(wld.inflation * 1000) / 10 : undefined,
    npc: n ? n.name : undefined,
    // 跟錢有關的事件寫出真的數字：存款幾萬、照現在花法還能撐幾年（和財富指數同一套算法）
    assets: Math.round(Math.max(0, state.assets)).toLocaleString('en-US'),
    runway: runwayText(yearsOfRunway(state, state.age + 1, state.yearIndex + 1)),
  };
}

export function logEntry(state, fields, at = state) {
  const e = {
    yearIndex: at.yearIndex,
    age: at.age,
    calendarYear: at.calendarYear,
    kind: fields.kind,
    text: fields.text,
    deltas: fields.deltas || { wealth: 0, health: 0, happiness: 0 },
  };
  for (const k of ['severity', 'rarity', 'eventId', 'title', 'resultText', 'sureText', 'sureDeltas', 'sureMoney', 'sureLater', 'choice', 'dice', 'marker', 'money', 'reveal']) {
    if (fields[k] !== undefined && fields[k] !== null) e[k] = fields[k];
  }
  state.log.push(e);
  return e;
}


/** 揭曉的好壞門檻（萬）：和沒改配置比，多賺或少賠（差額 ≥ 0）就是賭對了，少賺或多賠就是賭輸了。 */
export const REVEAL_GOOD_AT = 0;

/**
 * 換股比的揭曉（Alex 2026-12-30）：去年「明年見真章」的決定，今年年底結算時開獎。
 * delta = (照新配置的報酬 − 照原本配置的報酬) × 付完支出後還在市場上的錢，和引擎今年的市場損益用的是同一筆錢。
 * 文案在選項的 reveal.good／reveal.bad，{age} 是做決定那年的年紀、{pct} 是今年股市漲跌、{n} 是差多少萬。
 */
export function revealOf(state, lib, d, { yi, base, rFrom, rTo, stock }) {
  const cb = d.callback;
  const card = lib.byId[d.sourceId];
  const opt = card && card.options.find((o) => o.id === cb.optionId);
  const delta = (rTo - rFrom) * base;
  const good = delta >= REVEAL_GOOD_AT;
  const pct = Math.round(stock * 100);
  const pctText = `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
  const abs = Math.abs(delta);
  const nText = abs < 1 ? '不到 1' : fmtMoney(abs);
  const age = cb.age ?? null;
  if (!(base > 0.05) || !opt || !opt.reveal) {
    return { good: null, text: null, log: `${age ?? '去年'} 歲調整的投資組合沒等到揭曉：今年付完開銷，已經沒有錢留在市場上。` };
  }
  const side = good ? opt.reveal.good : opt.reveal.bad;
  const text = fillTemplate(diceTextFor(side, state), { age, pct: pctText, n: nText });
  return {
    yearIndex: yi,
    eventId: d.sourceId,
    optionId: cb.optionId,
    age,
    good,
    title: side.title,
    text,
    stockReturn: stock,
    pct,
    pctText,
    base,
    rFrom,
    rTo,
    delta,
    nText,
    from: cb.from,
    to: cb.to,
    log: `${side.title}：${text}`,
  };
}

