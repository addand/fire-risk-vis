/** 退休人生模擬器引擎：全部公開 API（SPEC §6）。純函式，不碰 DOM、不讀檔、不用 Date / Math.random。 */
export { ASSUMPTIONS, V, ENDING_NAMES, STAGES, stageOf } from './config/assumptions.js';
export { DEFAULT_INPUTS } from './config/defaults.js';
export { hash32, streamFor } from './core/streams.js';
export { prepareMarket, realReturn, stockReturn, portfolioName } from './core/market.js';
export { laborInsuranceSetup, medicalCost, careCost, wealthScore, yearsOfRunway, lifestyleOf, lifestyleRatio, LIFESTYLES, LIFESTYLE_LABELS } from './core/finance.js';
export { validateLibrary } from './content/schema.js';
export { loadLibrary } from './content/library.js';
export { diceTextFor, familyKind } from './content/text.js';
export { checkConditions, depletedLine, inDeficit } from './rules/director.js';
export { PATHS as LIFELINE_PATHS, pathLock, anyLifelineOpen, debtCap, usesOf as lifelineUses, materialize } from './rules/survival.js';
export { DISEASES } from './game/fate.js';
export { textFor } from './content/text.js';
export { optionHints, estimateOption } from './rules/hints.js';
export { createGame, randomInputs, normalizeInputs, replay, relive, ARCHETYPES, laterEffects, walletCheck, LOCK_TEXT, lockKind } from './game/createGame.js';
export { endingType, computeEnding, deathLineFor, deathLineMatches } from './rules/ending.js';
export { BOTS, runToEnd } from './sim/bots.js';
export { parallelLives, fanBand, whatIf, moneyLasts, firstDecadeReturn, assetLine } from './sim/parallel.js';
export { happinessTarget } from './core/indices.js';
