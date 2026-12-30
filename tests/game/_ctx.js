/**
 * 共用的測試載入器：引擎、事件庫、市場資料，以及 game/tools/simulation.js 的不變量工具。
 * 不是測試檔（檔名不是 *.test.js），由各測試 import。
 */
import { loadAll, playGame, runBatch, DEFAULT_INPUTS, seedFor } from '../../game/tools/simulation.js';

let cached;
/** 每個測試檔載入一次。 */
export async function getCtx() {
  if (!cached) cached = await loadAll();
  return cached;
}

export { playGame, runBatch, DEFAULT_INPUTS, seedFor };

/** 一個全部為 0 的合成市場（報酬 0、通膨 0），用來隔離現金流。 */
export function flatMarket(n = 60, { stock = 0, bond = 0, cash = 0, inflation = 0 } = {}) {
  return Array.from({ length: n }, (_, i) => ({
    year: 1950 + i, usStock: stock, twStock: stock, usBond: bond, cash, inflation,
  }));
}

/** 逐步跑一局，回傳每一步之前／之後的狀態（只取 nextYear 的步驟）。 */
export function stepwise(game, bot) {
  const steps = [];
  let state = game.getState();
  let guard = 0;
  while (!game.isOver() && guard++ < 600) {
    if (state.phase === 'decision') {
      const optionId = bot(state, state.pending);
      const before = state;
      state = game.choose(optionId);
      steps.push({ kind: 'choose', before, after: state, optionId });
    } else {
      const before = state;
      state = game.nextYear();
      steps.push({ kind: 'year', before, after: state });
    }
  }
  return { steps, state };
}

/** 失敗訊息用：種子＋選擇紀錄，可以直接重現。 */
export function repro(game) {
  try { return JSON.stringify(game.getRecord()); } catch { return '(no record)'; }
}

export const ALL_FAMILIES = ['single', 'single_kids', 'partner', 'partner_kids'];
export const STAGES = [55, 65, 75, 85];
