/**
 * 自動玩家。簽名：(state, pending) => optionId（第三個參數 card 可省略，不會用到）。
 * 機器人只看 pending.options[].estimate（引擎算好的效果估計，畫面不要顯示），所以逐步呼叫和 runToEnd 結果一樣。
 */
import { streamFor, randomInt } from '../core/streams.js';

const PORTFOLIO_MAGNITUDE = 5;

function sureMagnitude(est) {
  const s = est.sure;
  let m = Math.abs(s.happiness) + Math.abs(s.health) + Math.abs(s.wealth) / 10;
  if (s.portfolio) m += PORTFOLIO_MAGNITUDE;
  return m;
}

function argBest(items, score, better) {
  let best = 0;
  let bestScore = score(items[0]);
  for (let i = 1; i < items.length; i++) {
    const sc = score(items[i]);
    if (better(sc, bestScore)) {
      best = i;
      bestScore = sc;
    }
  }
  return items[best].id;
}

const EPS = 1e-9;

/** 付得起（沒有被停用）的選項。 */
const usable = (pending) => {
  const ok = pending.options.filter((o) => !o.disabled);
  return ok.length ? ok : pending.options;
};

export const BOTS = {
  /** 隨機：streamFor(seed,'dice',yearIndex*31+7)，yearIndex 用 pending 那一年。 */
  random(state, pending) {
    const yi = pending.yearIndex ?? state.yearIndex;
    const r = streamFor(state.seed, 'dice', yi * 31 + 7);
    const opts = usable(pending);
    return opts[randomInt(r, opts.length)].id;
  },
  /** 中性：確定效果總幅度最小（幸福 + 健康 + 錢/10 萬；換股比算 5），同分選第一個。 */
  neutral(state, pending) {
    return argBest(usable(pending), (o) => sureMagnitude(o.estimate), (a, b) => a < b - EPS);
  },
  /** 省錢：錢的期望值最多（花最少），同分選第一個。 */
  frugal(state, pending) {
    return argBest(usable(pending), (o) => o.estimate.expected.wealth, (a, b) => a > b + EPS);
  },
  /** 享受：幸福確定效果最大（同分看幸福期望值），同分選第一個。 */
  enjoy(state, pending) {
    return argBest(usable(pending), (o) => o.estimate.sure.happiness * 1000 + o.estimate.expected.happiness, (a, b) => a > b + EPS);
  },
};

/** 用機器人把一局跑完，回傳最終狀態（深拷貝）。bot 可以是函式或 BOTS 的名字。 */
export function runToEnd(game, bot) {
  runToEndInternal(game, bot);
  return game.getState();
}

/** 同 runToEnd，但不複製狀態（批次模擬用）。回傳內部狀態，請勿修改。 */
export function runToEndInternal(game, bot) {
  const fn = typeof bot === 'string' ? BOTS[bot] : bot;
  if (typeof fn !== 'function') throw new Error(`runToEnd: unknown bot ${bot}`);
  const lib = game.library;
  for (let guard = 0; guard < 1000; guard++) {
    const s = game._peek();
    if (s.phase === 'over') break;
    if (s.phase === 'decision') {
      let id = fn(s, s.pending, lib.byId[s.pending.eventId]);
      // 機器人（或重播）選到付不起的選項時，改選第一個付得起的
      if (s.pending.options.find((o) => o.id === id)?.disabled) id = usable(s.pending)[0].id;
      game._choose(id);
    } else game._step();
  }
  return game._peek();
}
