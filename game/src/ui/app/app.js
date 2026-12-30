// Controller: owns the Game object, the page flow (entry → notice → year → ending), pacing and window.__game.
// Reads numbers only from game.getState() / engine helpers; formatting happens in the page modules.
import { h, clear } from '../shared/dom.js';
import { renderEntry, DEFAULT_INPUTS } from '../pages/entry.js';
import { renderNotice } from '../pages/notice.js';
import { createYearPage } from '../pages/year.js';
import { renderEnding } from '../pages/ending.js';
import { findDecisionEntry } from '../components/decision.js';
import { randomSeed, writeSeed } from '../shared/params.js';
import { ENDING_FALLBACK_NAMES, wan } from '../shared/format.js';
import { settleInfo, settleMs, speedFactor, FLOAT_MS, DICE_MS } from './settle.js';

const YEAR_MS = { 1: 1400, 2: 700, 4: 350 };
const STOP_RARITIES = new Set(['rare', 'legend']);

export function createApp({ root, engine, library, market, raw, params, currentYear, assumptions, baseUrl = '/' }) {
  const names = { ...ENDING_FALLBACK_NAMES };
  for (const [k, v] of Object.entries(raw?.story?.endings || {})) if (v?.name) names[k] = v.name;
  const titles = new Map((raw?.events?.events || []).map((e) => [e.id, e.title]));
  const eventTitle = (id) => titles.get(id) || '';

  const ui = {
    phase: null,
    seed: params.seed ?? randomSeed(),
    inputs: null,
    game: null,
    lives: null,
    livesKey: null,
    band: [],
    yearPage: null,
    timer: null,
    playing: false,
    speed: params.speed,
    shown: null, // { pending, result }
    settle: null, // 結算拍進行中 { info, money, floatMs, ms, startedAt, after }
    lastSettle: null, // 最近一次結算（結算條的內容）
    stopNote: '',
    bot: params.autoplay ? engine.BOTS?.[params.autoplay] : null,
  };
  writeSeed(ui.seed);

  // ---------- helpers ----------
  const state = () => ui.game.getState();
  const isMax = () => ui.speed === 'max';
  const delay = (factor = 1) => (isMax() ? 0 : Math.round((YEAR_MS[ui.speed] || YEAR_MS[1]) * factor));

  function stopTimer() {
    if (ui.timer) clearTimeout(ui.timer);
    ui.timer = null;
  }
  function later(fn, ms) {
    stopTimer();
    ui.timer = setTimeout(() => {
      ui.timer = null;
      fn();
    }, ms);
  }

  function setPhase(phase) {
    stopTimer();
    if (ui.yearPage) ui.yearPage.destroy();
    ui.yearPage = null;
    ui.phase = phase;
    document.body.dataset.phase = phase;
    clear(root);
    try {
      window.scrollTo?.(0, 0);
    } catch {
      /* happy-dom */
    }
  }

  function ensureLives() {
    const key = JSON.stringify([ui.seed, ui.inputs]);
    if (ui.livesKey === key && ui.lives) return;
    ui.lives = engine.parallelLives({ inputs: ui.inputs, seed: ui.seed, library, market, n: 100 });
    ui.band = engine.fanBand(ui.lives);
    ui.livesKey = key;
  }

  function newGame(inputs) {
    ui.inputs = { ...inputs, currentYear: inputs.currentYear ?? currentYear };
    ui.game = engine.createGame({ inputs: ui.inputs, seed: ui.seed, library, market });
    ui.shown = null;
    ui.stopNote = '';
    ensureLives();
  }

  // ---------- pages ----------
  // 封面的 100 條示意線：固定用預設條件和固定種子，永遠不是玩家自己的
  function coverLives() {
    if (!ui.cover) {
      const lives = engine.parallelLives({ inputs: { ...DEFAULT_INPUTS, currentYear }, seed: 2026, library, market, n: 100 });
      ui.cover = { lives, band: engine.fanBand(lives) };
    }
    return ui.cover;
  }

  function showEntry() {
    setPhase('entry');
    renderEntry(root, {
      initial: ui.inputs || DEFAULT_INPUTS,
      currentYear,
      assumptions,
      cover: coverLives(),
      onSubmit: (inputs) => {
        newGame(inputs);
        showNotice();
      },
      onRandom: () => {
        newGame(engine.randomInputs(ui.seed, currentYear));
        showNotice();
      },
    });
  }

  function showNotice() {
    setPhase('notice');
    renderNotice(root, { state: state(), lives: ui.lives, band: ui.band, onStart: () => showYear(true) });
    if (ui.bot) later(() => showYear(true), delay(1.2));
  }

  function showYear(play) {
    setPhase('year');
    ui.playing = !!play;
    ui.yearPage = createYearPage(root, {
      band: ui.band,
      handlers: { onPause, onSpeed, onNext, onChoose: (id) => choose(id), onContinue, onSkip },
    });
    const s = state();
    if (s.phase === 'decision' && s.pending) ui.shown = { pending: s.pending, result: null };
    render();
    if (s.phase === 'over' && !ui.shown) return finish();
    if (ui.shown && ui.bot) return botMove();
    schedule();
  }

  function showEnding() {
    setPhase('ending');
    renderEnding(root, {
      state: state(),
      lives: ui.lives,
      band: ui.band,
      names,
      eventTitle,
      getWhatIf: () => engine.whatIf(ui.game.getRecord(), { library, market }),
      fullAnalysisHref: baseUrl,
      handlers: {
        onRedraw: () => {
          ui.seed = randomSeed();
          writeSeed(ui.seed);
          ui.game = null;
          showEntry();
        },
        onRelive: () => {
          ui.game = engine.relive(ui.game);
          ui.shown = null;
          showYear(!params.test || !!ui.bot);
        },
      },
    });
  }

  const canAnimate = () => !params.test && !ui.bot && !isMax();

  // ---------- 結算拍 ----------
  function settleFor(yi, decisionEntry) {
    const s = state();
    const entry = (s.history || []).find((x) => x.yearIndex === yi) || (s.history || []).at(-1);
    const info = settleInfo(entry, { decision: !!decisionEntry });
    const money = decisionEntry ? decisionEntry.money || 0 : 0;
    return { info, money };
  }

  /**
   * 年底結算：結算條＋數字從年初滾到年底，跑完才進下一年。after(animated) 在結算結束時呼叫。
   * 測試模式、自動玩、最快速度不播動畫，直接結束。
   */
  function startSettle(yi, decisionEntry, after) {
    const st = settleFor(yi, decisionEntry);
    ui.lastSettle = st;
    if (!st.info || !canAnimate()) {
      ui.settle = null;
      render();
      return after(false);
    }
    const f = speedFactor(ui.speed);
    const floatMs = Math.abs(st.money) >= 0.5 ? Math.round(FLOAT_MS * f) : 0;
    const ms = settleMs(st.info, ui.speed);
    const r = Math.round(st.money);
    ui.settle = { ...st, floatMs, ms, startedAt: Date.now(), after, floatText: r ? `${r < 0 ? '−' : '+'}${wan(Math.abs(r))}` : '' };
    render();
    later(endSettle, floatMs + ms);
  }

  function endSettle() {
    const cur = ui.settle;
    if (!cur) return;
    stopTimer();
    ui.settle = null;
    render();
    cur.after(true);
  }

  function onSkip() {
    if (ui.settle) endSettle();
  }

  function render() {
    if (ui.phase !== 'year' || !ui.yearPage) return;
    const s = state();
    ui.yearPage.update(s, {
      beat: ui.shown ? 'event' : ui.settle ? 'settle' : 'normal',
      settle: ui.settle,
      lastSettle: ui.lastSettle,
      diceMs: DICE_MS[ui.speed] ?? DICE_MS[1],
      playing: ui.playing,
      speed: ui.speed,
      shown: ui.shown,
      stopNote: ui.stopNote,
      botControlled: !!ui.bot,
      // 0.5 秒開獎：測試模式、自動玩、最快速度都不播
      animate: !params.test && !ui.bot && !isMax(),
      canNext: !ui.shown || !!ui.shown.result,
    });
  }

  // ---------- pacing ----------
  function schedule(factor = 1) {
    stopTimer();
    if (ui.phase !== 'year' || !ui.playing || ui.shown || ui.settle) return;
    if (isMax()) {
      runFast();
      return;
    }
    later(() => {
      advance();
    }, delay(factor));
  }

  /** 結算跑完之後：有動畫時只再停一下（結算本身已經停了大約一秒）。 */
  const afterYear = (animated) => schedule(animated ? 0.3 : 1);

  /** speed=max: advance synchronously until a decision or the end, then render once. */
  function runFast() {
    let guard = 0;
    while (guard++ < 500) {
      const s = state();
      if (s.phase === 'over') return finish();
      if (s.phase === 'decision') {
        ui.shown = { pending: s.pending, result: null };
        render();
        if (ui.bot) botMove();
        return;
      }
      ui.game.nextYear();
      const h1 = state().history?.at(-1);
      if (h1) ui.lastSettle = settleFor(h1.yearIndex, null);
    }
  }

  function thisYearHasStopper(s) {
    const cur = s.history?.at(-1)?.yearIndex;
    return (s.log || []).some((e) => e.yearIndex === cur && STOP_RARITIES.has(e.rarity) && e.kind !== 'decision');
  }

  function advance() {
    const s0 = state();
    if (s0.phase === 'over') return finish();
    if (s0.phase === 'decision') {
      ui.shown = { pending: s0.pending, result: null };
      render();
      if (ui.bot) botMove();
      return;
    }
    const s = ui.game.nextYear();
    ui.stopNote = '';
    if (s.phase === 'decision' && s.pending) {
      ui.shown = { pending: s.pending, result: null };
      render();
      if (ui.bot) botMove();
      return;
    }
    const yi = s.history?.at(-1)?.yearIndex;
    if (!ui.bot && !isMax() && s.phase !== 'over' && thisYearHasStopper(s)) {
      ui.playing = false;
      ui.stopNote = '遇到稀有的事了，先停一下。按「繼續」往下走。';
    }
    startSettle(yi, null, (animated) => {
      if (state().phase === 'over') return later(finish, delay(animated ? 0.6 : 1.2));
      afterYear(animated);
    });
  }

  function finish() {
    stopTimer();
    showEnding();
  }

  function choose(optionId) {
    const s0 = state();
    const pending = ui.shown?.pending ?? s0.pending;
    if (!pending) throw new Error('no pending decision');
    const s = ui.game.choose(optionId);
    ui.shown = { pending, result: findDecisionEntry(s, pending.eventId) };
    // 稀有、傳說的決定本身已經停下來讓你選了，選完按「繼續」就接著跑，不再另外默默暫停（Alex 2026-12-30：96 歲卡住）
    render();
    if (ui.bot) later(() => onContinue(), delay(1));
    return s;
  }


  function botMove() {
    const act = () => {
      const s = state();
      if (s.phase !== 'decision' || !s.pending) return;
      const id = ui.bot(s, s.pending);
      choose(id);
    };
    if (isMax()) act();
    else later(act, delay(0.8));
  }

  // ---------- handlers ----------
  function onPause() {
    ui.playing = !ui.playing;
    ui.stopNote = '';
    render();
    schedule();
  }
  function onSpeed(s) {
    ui.speed = s;
    ui.playing = true;
    ui.stopNote = '';
    render();
    schedule();
  }
  function onNext() {
    if (ui.shown && !ui.shown.result) return;
    if (ui.settle) {
      stopTimer();
      ui.settle = null;
    }
    if (ui.shown?.result) ui.lastSettle = settleFor(ui.shown.pending.yearIndex, ui.shown.result);
    ui.shown = null;
    if (state().phase === 'over') return finish();
    const wasPlaying = ui.playing;
    stopTimer();
    ui.playing = false; // step exactly one year
    advance();
    if (wasPlaying && ui.phase === 'year' && !ui.shown && !ui.stopNote) {
      ui.playing = true;
      render();
      schedule();
    }
  }
  /** 選完、對話框收起：先飄出事件花費，再跑年底結算，跑完才進下一年。 */
  function onContinue() {
    if (!ui.shown) return;
    const yi = ui.shown.pending?.yearIndex;
    const entry = ui.shown.result;
    ui.shown = null;
    startSettle(yi, entry, (animated) => {
      if (state().phase === 'over') return animated ? later(finish, delay(0.6)) : finish();
      afterYear(animated);
    });
  }

  // ---------- autoplay entry ----------
  function boot() {
    if (ui.bot && !(params.entryExplicit && params.entry === 'form')) {
      const inputs = params.entry === 'random' ? engine.randomInputs(ui.seed, currentYear) : { ...DEFAULT_INPUTS, currentYear };
      newGame(inputs);
      if (isMax()) {
        engine.runToEnd(ui.game, ui.bot);
        return showEnding();
      }
      return showNotice();
    }
    if (params.entry === 'random') {
      newGame(engine.randomInputs(ui.seed, currentYear));
      return showNotice();
    }
    showEntry();
  }

  // ---------- window.__game (test mode) ----------
  const api = {
    ready: true,
    reset(seed, inputs) {
      stopTimer();
      ui.seed = Number.isFinite(Number(seed)) ? Number(seed) : randomSeed();
      writeSeed(ui.seed);
      newGame(inputs ?? (params.entry === 'random' ? engine.randomInputs(ui.seed, currentYear) : { ...DEFAULT_INPUTS, currentYear }));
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

  return { boot, api, ui };
}

export function renderError(root, err) {
  document.body.dataset.phase = 'error';
  clear(root);
  root.append(
    h(
      'section',
      { class: 'page card', testid: 'load-error', role: 'alert' },
      h('h1', {}, '遊戲載入失敗'),
      h('p', {}, '資料或引擎有問題，請重新整理再試一次。'),
      h('pre', { class: 'err-detail' }, String(err?.message || err)),
    ),
  );
}
