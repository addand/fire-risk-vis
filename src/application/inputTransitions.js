import { INITIAL_INPUTS, TAIWAN_OVERRIDES, US_OVERRIDES } from './inputs.js';
import { sanitizeInputs } from './validateInputs.js';
import { RISK_PROFILES } from '../domain/riskProfiles.js';

/**
 * How the inputs change: from a shared link, and on every edit. The rules
 * that are not plain "set this field" live here, so the controller only
 * stores the result:
 *  - choosing a risk profile sets its target;
 *  - switching the dataset starts from that dataset's persona;
 *  - an old link (`save` without `cur`) meant the money on the retirement day;
 *  - every value is clamped to its range (sanitizeInputs).
 */

const PERSONAS = Object.freeze({ tw: TAIWAN_OVERRIDES, us: US_OVERRIDES });

/** The persona fields to apply when switching to a dataset. */
export function personaFor(datasetId) {
  return PERSONAS[datasetId] ?? US_OVERRIDES;
}

/**
 * A link from before the saving years (`save` without `cur`) meant the money on the
 * retirement day: such a plan starts at retirement and saves nothing.
 */
function resolveOldLink(patch, merged) {
  if (!patch.startAtRetirement) return merged;
  const out = { ...merged, currentAge: merged.retireAge, monthlySave: 0 };
  delete out.startAtRetirement;
  return out;
}

/**
 * The inputs a page opens with, from what a link carries (decodeHash).
 * A link that names the other dataset starts from that dataset's persona
 * (e.g. #data=us must not carry the Taiwan persona's 勞保, 國保 and 健保).
 */
export function inputsFromLink(fromLink = {}) {
  const switched = fromLink.datasetId && fromLink.datasetId !== INITIAL_INPUTS.datasetId;
  const base = switched ? { ...INITIAL_INPUTS, ...personaFor(fromLink.datasetId) } : INITIAL_INPUTS;
  return sanitizeInputs(resolveOldLink(fromLink, { ...base, ...fromLink }), base);
}

/** The inputs after one edit. Invalid values fall back to the current ones. */
export function applyPatch(inputs, patch) {
  const next = { ...inputs, ...patch };
  if (patch.riskProfile && RISK_PROFILES[patch.riskProfile]) next.target = RISK_PROFILES[patch.riskProfile].target;
  if (patch.datasetId && patch.datasetId !== inputs.datasetId) Object.assign(next, personaFor(patch.datasetId), patch);
  return sanitizeInputs(resolveOldLink(patch, next), inputs);
}
