/** 退休紀錄：寫一筆紀錄、事件文字的佔位符、換股比的回呼文字。 */
import { yearsOfRunway } from '../core/finance.js';
import { fmtMoney } from './util.js';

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
  for (const k of ['severity', 'rarity', 'eventId', 'title', 'resultText', 'sureText', 'sureDeltas', 'sureMoney', 'sureLater', 'choice', 'dice', 'marker', 'money']) {
    if (fields[k] !== undefined && fields[k] !== null) e[k] = fields[k];
  }
  state.log.push(e);
  return e;
}


export function callbackText(lib, cb, delta) {
  const t = (lib.story && lib.story.callbacks) || {};
  const n = fmtMoney(delta);
  const reduced = cb.to.stockShare < cb.from.stockShare;
  if (reduced) {
    return delta < 0
      ? (t.missedRebound || '你錯過了反彈：如果沒換，今年資產會多 {n} 萬。').replace('{n}', n)
      : (t.avoidedDrop || '你躲過了下跌：換了之後，今年少虧 {n} 萬。').replace('{n}', n);
  }
  return delta >= 0
    ? (t.boughtRight || '加碼押對了：今年因此多賺 {n} 萬。').replace('{n}', n)
    : (t.boughtWrong || '加碼之後市場不給面子：今年因此少了 {n} 萬。').replace('{n}', n);
}

