/** 遊戲主體：createGame / nextYear / choose / getRecord / replay / relive。一年怎麼過在 year.js，做決定在 decision.js。 */
import { hash32 } from '../core/streams.js';
import { normalizeInputs } from './inputs.js';
import { buildWorld, initialState } from './world.js';
import { runYear } from './year.js';
import { applyChoice } from './decision.js';
import { deepCopy } from './util.js';

export { normalizeInputs, randomInputs, ARCHETYPES } from './inputs.js';
export { buildWorld } from './world.js';
export { laterEffects, walletCheck, LOCK_TEXT, lockKind } from './options.js';

/**
 * @param {{inputs, seed:number, library, market}} opts
 */
export function createGame({ inputs, seed, library, market }) {
  if (!library || !library.pools) throw new Error('createGame: library must come from loadLibrary()');
  if (!Array.isArray(market) || market.length === 0) throw new Error('createGame: market must come from prepareMarket()');
  const seedN = Math.floor(Number(seed)) >>> 0;
  const inp = normalizeInputs(inputs);
  const world = buildWorld(seedN, inp, library, market);
  const state = initialState(seedN, inp, library, market, world);
  const g = { state, library, market, world };
  const nextYearInternal = () => runYear(g);
  const chooseInternal = (optionId) => applyChoice(g, optionId);

  const game = {
    library,
    market,
    seed: seedN,
    inputs: inp,
    getState: () => deepCopy(state),
    nextYear() {
      nextYearInternal();
      return deepCopy(state);
    },
    choose(optionId) {
      chooseInternal(optionId);
      return deepCopy(state);
    },
    isOver: () => state.phase === 'over',
    getRecord: () => ({
      seed: seedN,
      inputs: { ...inp },
      choices: state.decisions.map((d) => ({ yearIndex: d.yearIndex, eventId: d.eventId, optionId: d.optionId })),
      years: state.history.length,
    }),
    /** 內部：不複製的狀態（機器人與批次模擬用，請勿修改）。 */
    _peek: () => state,
    _step: nextYearInternal,
    _choose: chooseInternal,
    /** 內部：世界的市場年份序列（第 k 個退休年用 market[_world.seq[_world.preYears + k]]）。 */
    _world: world,
  };
  return game;
}

/**
 * 依紀錄重播。紀錄的事件和這局對不上就丟 Error。
 * record.years（選填）：重播到第幾年為止；沒有就一路重播到結局（途中缺選擇會丟錯）。
 */
export function replay(record, { library, market }) {
  const game = createGame({ inputs: record.inputs, seed: record.seed, library, market });
  const choices = record.choices || [];
  let k = 0;
  const target = Number.isInteger(record.years) ? record.years : Infinity;
  for (let guard = 0; guard < 500; guard++) {
    const s = game._peek();
    if (s.phase === 'over') break;
    if (s.phase === 'decision') {
      const c = choices[k];
      if (!c) {
        if (s.history.length >= target) break;
        throw new Error(`replay: record has no choice for year ${s.pending.yearIndex} (event "${s.pending.eventId}")`);
      }
      if (c.yearIndex !== s.pending.yearIndex || c.eventId !== s.pending.eventId) {
        throw new Error(`replay: record expects "${c.eventId}" in year ${c.yearIndex}, game has "${s.pending.eventId}" in year ${s.pending.yearIndex}`);
      }
      game._choose(c.optionId);
      k += 1;
      continue;
    }
    if (s.history.length >= target) break;
    game._step();
  }
  if (k < choices.length) throw new Error(`replay: ${choices.length - k} recorded choices were not used`);
  return game;
}

/** 同種子、同 inputs，新局。 */
export function relive(game) {
  return createGame({ inputs: game.inputs, seed: game.seed, library: game.library, market: game.market });
}

export { hash32 };
