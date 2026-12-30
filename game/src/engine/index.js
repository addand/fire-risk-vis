/** 退休人生模擬器引擎：全部公開 API（SPEC §6）。純函式，不碰 DOM、不讀檔、不用 Date / Math.random。 */
export { ASSUMPTIONS, V, ENDING_NAMES, STAGES, stageOf } from './assumptions.js';
export { hash32, streamFor } from './streams.js';
export { prepareMarket, realReturn, stockReturn, portfolioName } from './market.js';
export { laborInsuranceSetup, medicalCost, careCost, wealthScore, yearsOfRunway, lifestyleOf, lifestyleRatio, LIFESTYLES, LIFESTYLE_LABELS } from './finance.js';
export { validateLibrary, loadLibrary } from './library.js';
export { checkConditions, textFor } from './director.js';
export { optionHints, estimateOption } from './hints.js';
export { createGame, randomInputs, normalizeInputs, replay, relive, ARCHETYPES, diceLuck, laterEffects } from './game.js';
export { endingType, computeEnding } from './ending.js';
export { BOTS, runToEnd } from './bots.js';
export { parallelLives, fanBand, whatIf, firstDecadeReturn } from './parallel.js';
export { happinessTarget } from './indices.js';
