/** 100 個平行的你、區間帶、如果當初。 */
import { createGame, replay, buildWorld, normalizeInputs } from '../game/createGame.js';
import { BOTS, runToEndInternal } from './bots.js';
import { hash32 } from '../core/streams.js';
import { realReturn } from '../core/market.js';
import { V } from '../config/assumptions.js';
import { annualized } from '#domain/portfolio.js';

/** 退休頭 10 年（開局組合）的年化實質報酬。 */
export function firstDecadeReturn(game) {
  const w = game._world;
  const p = V.market.portfolios[game.inputs.portfolio];
  const rs = [];
  for (let k = 0; k < 10; k++) rs.push(realReturn(game.market[w.seq[w.preYears + k]], p.stock, p.bond, p.cash));
  return annualized(rs);
}

/**
 * 資產線的點：第一個點是退休那年年初（t = 0），之後每一年年底一個點，畫在下一個年齡上。
 * 值是淨資產（存款 − 欠款），錢不夠借錢時會跌到 0 以下。點數 = 年數 + 1。
 */
export function assetLine(history = []) {
  if (!history.length) return [];
  const h0 = history[0];
  const pts = [{ age: h0.age, assets: h0.start ? h0.start.assets : h0.assets }];
  for (const h of history) pts.push({ age: h.age + 1, assets: h.net ?? h.assets });
  return pts;
}

/**
 * 第 pathNo 條用玩家的種子，其他用 hash32(seed,'parallel',i)；全部用 neutral 機器人。
 * @returns {Array<{pathNo, seed, isPlayer, assetsByAge:[{age,assets}], ending:{type,averages,deathAge,moneyOutAge}, firstDecadeReturn}>}
 * assetsByAge 是 assetLine(state.history)：年初一個點加上每年年底一個點（淨資產，可以是負的）。
 */
export function parallelLives({ inputs, seed, library, market, n = 100 }) {
  const seedN = Math.floor(Number(seed)) >>> 0;
  const inp = normalizeInputs(inputs);
  const playerPath = buildWorld(seedN, inp, library, market).pathNo;
  const playerIdx = Math.min(playerPath, n);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const s = i === playerIdx ? seedN : hash32(seedN, 'parallel', i);
    const game = createGame({ inputs: inp, seed: s, library, market });
    const st = runToEndInternal(game, BOTS.neutral);
    out.push({
      pathNo: i,
      seed: s,
      isPlayer: i === playerIdx,
      assetsByAge: assetLine(st.history),
      ending: {
        type: st.ending.type,
        averages: { ...st.ending.averages },
        deathAge: st.ending.deathAge,
        moneyOutAge: st.ending.moneyOutAge,
      },
      firstDecadeReturn: firstDecadeReturn(game),
    });
  }
  return out;
}

function quantile(sorted, q) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** 每個年齡、還活著的平行人生的資產分位數。 */
export function fanBand(lives) {
  const byAge = new Map();
  for (const l of lives) for (const p of l.assetsByAge) {
    if (!byAge.has(p.age)) byAge.set(p.age, []);
    byAge.get(p.age).push(p.assets);
  }
  return [...byAge.keys()]
    .sort((a, b) => a - b)
    .map((age) => {
      const v = byAge.get(age).sort((a, b) => a - b);
      return { age, n: v.length, p10: quantile(v, 0.1), p25: quantile(v, 0.25), p50: quantile(v, 0.5), p75: quantile(v, 0.75), p90: quantile(v, 0.9) };
    });
}

function summarize(st) {
  return { ending: st.ending.type, averages: { ...st.ending.averages }, deathAge: st.ending.deathAge, moneyOutAge: st.ending.moneyOutAge };
}

function swingOf(a, b) {
  return Math.abs(a.wealth - b.wealth) + Math.abs(a.health - b.health) + Math.abs(a.happiness - b.happiness);
}

/** 換掉第 target 個決定的選項重跑；之後同年同事件照紀錄選，否則 neutral。 */
function rerun(record, target, altOptionId, library, market) {
  const game = createGame({ inputs: record.inputs, seed: record.seed, library, market });
  const map = new Map(record.choices.map((c) => [`${c.yearIndex}|${c.eventId}`, c.optionId]));
  const bot = (s, pending, card) => {
    if (pending.yearIndex === target.yearIndex && pending.eventId === target.eventId) return altOptionId;
    const key = `${pending.yearIndex}|${pending.eventId}`;
    const rec = map.get(key);
    if (rec && pending.options.some((o) => o.id === rec)) return rec;
    return BOTS.neutral(s, pending, card);
  };
  return runToEndInternal(game, bot);
}

/**
 * 如果當初：對每個中大型決定換成其他選項重跑，回傳擺動最大的那一個。
 * @returns {{decision, original, alternatives:[{optionId,label,ending,averages,deathAge,moneyOutAge}], swing}}
 */
export function whatIf(record, { library, market }) {
  const base = replay(record, { library, market });
  const baseState = runToEndInternal(base, BOTS.neutral);
  const original = summarize(baseState);
  let best = { decision: null, original, alternatives: [], swing: 0 };
  const logByYear = new Map(baseState.log.filter((l) => l.kind === 'decision').map((l) => [`${l.yearIndex}|${l.eventId}`, l]));
  for (const d of baseState.decisions) {
    if (d.severity !== 'medium' && d.severity !== 'big') continue;
    const card = library.byId[d.eventId];
    if (!card) continue;
    const alternatives = [];
    let swing = 0;
    const recFull = { ...record, choices: baseState.decisions.map((x) => ({ yearIndex: x.yearIndex, eventId: x.eventId, optionId: x.optionId })) };
    for (const o of card.options) {
      if (o.id === d.optionId) continue;
      const st = rerun(recFull, d, o.id, library, market);
      const sum = summarize(st);
      alternatives.push({ optionId: o.id, label: o.label, ...sum });
      swing = Math.max(swing, swingOf(sum.averages, original.averages));
    }
    if (best.decision === null || swing > best.swing) {
      const l = logByYear.get(`${d.yearIndex}|${d.eventId}`);
      best = {
        decision: {
          yearIndex: d.yearIndex,
          age: d.age,
          eventId: d.eventId,
          title: card.title,
          severity: d.severity,
          optionId: d.optionId,
          label: l && l.choice ? l.choice.label : (card.options.find((x) => x.id === d.optionId) || {}).label,
        },
        original: { optionId: d.optionId, ...original },
        alternatives,
        swing,
      };
    }
  }
  return best;
}

/**
 * 錢能撐到幾歲（結局頁的教育段）：同一個種子（市場、壽命、骰子都一樣）重跑三次——
 * 照你的條件、每年少花 10%、晚兩年退休。遇到同一年的同一件事照你原本的選擇，其他用中性選法。
 * 晚兩年退休假設這兩年收支打平、資產不變（遊戲不知道你上班時存多少）。
 * @returns {{mine, spendLess, retireLater}} 每個都是 { moneyOutAge, endAge, cause }
 */
export function moneyLasts(record, { library, market, spendCut = 0.1, laterYears = 2 } = {}) {
  const map = new Map(record.choices.map((c) => [`${c.yearIndex}|${c.eventId}`, c.optionId]));
  const run = (inputs) => {
    const game = createGame({ inputs, seed: record.seed, library, market });
    const bot = (s, pending, card) => {
      const rec = map.get(`${pending.yearIndex}|${pending.eventId}`);
      if (rec && pending.options.some((o) => o.id === rec && !o.disabled)) return rec;
      return BOTS.neutral(s, pending, card);
    };
    const st = runToEndInternal(game, bot);
    return { moneyOutAge: st.moneyOutAge, endAge: st.fate.deathAge, cause: st.fate.cause || 'table' };
  };
  const base = { ...record.inputs };
  const later = Math.min(80, base.retireAge + laterYears);
  return {
    mine: run(base),
    spendLess: { ...run({ ...base, annualSpend: Math.round(base.annualSpend * (1 - spendCut) * 10) / 10 }), cut: spendCut },
    retireLater: { ...run({ ...base, retireAge: later }), years: later - base.retireAge },
  };
}
