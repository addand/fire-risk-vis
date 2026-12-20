import { INITIAL_INPUTS } from '../src/application/inputs.js';

/**
 * The Taiwan persona as it was before the saving years: retiring today at 55
 * with NT$30,000,000 and NT$1,200,000 a year. Tests that pin numbers of the
 * retirement-only model use it, so those numbers keep checking the same model.
 */
export const RETIRE_TODAY_TW = Object.freeze({
  ...INITIAL_INPUTS,
  currentAge: 55,
  savings: 30_000_000,
  monthlySave: 0,
  spending: 1_200_000,
  lpBalance: 3_000_000,
  lpSalary: 0,
  lpSelfPct: 0,
});
