// window.__game：測試模式（?test=1）給 agent 和 E2E 用的 API。只透過控制器的函式動作，不自己改畫面。
import { randomSeed, writeSeed } from '../shared/params.js';

/**
 * @param {object} c 控制器開出來的東西：ui 狀態、engine、params、currentYear，
 *   以及 state / stopTimer / newGame / showYear / showEnding / render / choose / onContinue / settleFor。
 */
export function createTestApi(c) {
  const { ui, engine, params, currentYear, state, stopTimer, newGame, showYear, showEnding, render, choose, onContinue, onSettleNext, settleFor } = c;
  const api = {
    ready: true,
    reset(seed, inputs) {
      stopTimer();
      ui.seed = Number.isFinite(Number(seed)) ? Number(seed) : randomSeed();
      writeSeed(ui.seed);
      newGame(inputs ?? (params.entry === 'random' ? engine.randomInputs(ui.seed, currentYear) : { ...engine.DEFAULT_INPUTS, currentYear }));
      showYear(false);
      return state();
    },
    getState() {
      return ui.game ? state() : null;
    },
    nextYear() {
      if (!ui.game) api.reset(ui.seed);
      stopTimer();
      if (ui.phase !== 'year') showYear(false);
      ui.playing = false;
      if (ui.shown?.result) ui.shown = null;
      ui.settle = null;
      const s = ui.game.nextYear();
      ui.shown = s.phase === 'decision' && s.pending ? { pending: s.pending, result: null } : null;
      if (!ui.shown && s.history?.length) ui.lastSettle = settleFor(s.history.at(-1).yearIndex, null);
      if (s.phase === 'over' && !ui.shown) showEnding();
      else render();
      return state();
    },
    choose(optionId) {
      if (!ui.game) throw new Error('no game');
      stopTimer();
      if (ui.phase !== 'year') showYear(false);
      ui.playing = false;
      const s = choose(optionId);
      stopTimer();
      if (s.phase === 'over') {
        ui.shown = null;
        showEnding();
      }
      return state();
    },
    /** 收起決定的結果（等於按「看今年結算 →」），跑完年底結算。 */
    continue() {
      if (!ui.game) throw new Error('no game');
      if (!ui.shown) return state();
      stopTimer();
      ui.playing = false;
      onContinue();
      // 年底結算畫面停著等按：測試 API 直接按「進入下一歲」
      if (ui.settle && ui.settle.wait) onSettleNext();
      stopTimer();
      return state();
    },
    runToEnd(botName = 'neutral') {
      if (!ui.game) api.reset(ui.seed);
      stopTimer();
      const bot = engine.BOTS[botName];
      if (!bot) throw new Error(`unknown bot ${botName}`);
      ui.shown = null;
      engine.runToEnd(ui.game, bot);
      showEnding();
      return state();
    },
    getRecord() {
      return ui.game ? ui.game.getRecord() : null;
    },
  };

  return api;
}
