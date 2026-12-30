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
 * 第 pathNo 條用玩家的種子，其他用 hash32(seed,'parallel',i)；全部用 neutral 機器人。
 * @returns {Array<{pathNo, seed, isPlayer, assetsByAge:[{age,assets}], ending:{type,averages,deathAge,moneyOutAge}, firstDecadeReturn}>}
 * assetsByAge 與 state.history 一致：每一年「年底」的資產，age 是那一年的年齡。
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
      assetsByAge: st.history.map((h) => ({ age: h.age, assets: h.assets })),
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
