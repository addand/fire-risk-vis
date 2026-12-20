export { DEFAULT_INPUTS, TAIWAN_OVERRIDES, US_OVERRIDES, INITIAL_INPUTS, planFromInputs, taiwanBenefits, horizonYears, savingYears, currentAgeOf, REF_YEAR } from './inputs.js';
export { buildSequences, marketYearsFor, withholdingCost } from './buildSequences.js';
export { OVERSEAS_REPORT_THRESHOLD, BASIC_DEDUCTION } from '../domain/overseasIncome.js';
export { runSimulation, flexComparison } from './runSimulation.js';
export { findMaxWithdrawal } from './findMaxWithdrawal.js';
export { withdrawalCurve, curveRange } from './withdrawalCurve.js';
export { compareScenarios, US_SCENARIOS, TW_SCENARIOS, UPLIFT_SCENARIOS, scenariosFor } from './compareScenarios.js';
export { cashflowTable } from './cashflowTable.js';
export { whatIfs, whatIfPatches, feasibilityGrid, sensitivity, sequenceExperiment, sequenceExperiments, shiftStockReturns, atRetireAge } from './explore.js';
export { sanitizeInputs } from './validateInputs.js';
export { findRequiredSaving, compareForwardSources, compareAllocations, allocationCandidates, savingMilestones, milestoneAges, savingLevers } from './savingsPlan.js';
export { FORWARD_SOURCES, FORWARD_PRESETS, matchingPreset, sourcePatch, sourceLines, realFromNominal, US_BREAKEVEN_INFLATION, NTD_CASH, TW_STOCK_CONSENSUS } from './forwardAssumptions.js';
export { assetsFor, allocationOf, weightsFromInputs, stockKeys, stockShare, forwardTargets, mixText, matchingTemplate, PCT_FIELDS } from './assets.js';
export { MARKETS, MARKET_IDS, marketFor, TEMPLATES } from './markets.js';
export { realCagr, historicalRealReturns } from './historicalReturns.js';
export { RISK_PROFILES, allowedFailuresPer100 } from '../domain/riskProfiles.js';
export {
  LI_MIN_SALARY,
  LI_MAX_SALARY,
  LP_MAX_SALARY,
  LP_EMPLOYER_PCT,
  LP_MAX_SELF_PCT,
  LP_RATE,
  LP_ASSUMED_INFLATION,
  LP_DEFAULT_REAL_RETURN_PCT,
  NP_INSURED_AMOUNT,
  NP_PREMIUM_MONTHLY,
  NHI_CLASS6_MONTHLY,
} from '../domain/taiwanBenefits.js';
export { analysePlan, explorePlan, safely } from './analysePlan.js';
export { applyPatch, inputsFromLink, personaFor } from './inputTransitions.js';
