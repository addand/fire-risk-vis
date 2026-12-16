/**
 * Life-table survival from Taiwan's 114年 (2025) abridged life table. The
 * table we carry gives l(x) only at a few ages from 60 to 85
 * (data-raw/tw-learn/life_table_114.csv), so:
 * - 60–85: log-linear interpolation of l(x) between table ages (exact at them);
 * - below 60: a Gompertz hazard fitted to 60–85, run backwards;
 * - above 85: a Gompertz tail whose growth rate is solved so that e(65)
 *   equals the official value (男 18.77、女 22.90).
 * Ages below 60 and above 85 are therefore approximations.
 */

/** 內政部 114 年全國簡易生命表, l(x) with l(0) = 100,000; e(65) official. */
export const TW_LIFE_TABLE_114 = Object.freeze({
  ages: [60, 62, 65, 67, 70, 72, 75, 77, 80, 82, 85],
  male: [87379, 85402, 82058, 79547, 75199, 71837, 66065, 61745, 54612, 49474, 41353],
  female: [94262, 93414, 91922, 90728, 88483, 86577, 82938, 79915, 74366, 69917, 62040],
  e65: { male: 18.77, female: 22.9 },
});

const ANCHOR = 60;
const TAIL = 85;
export const MAX_AGE = 120;

/**
 * Least-squares Gompertz fit of cumulative hazard H(x) = −ln(l(x)/l(60)).
 * @returns {{B:number, k:number}}
 */
export function fitGompertz(ages, lx) {
  const l0 = lx[ages.indexOf(ANCHOR)];
  const pts = ages.map((a, i) => ({ t: a - ANCHOR, H: -Math.log(lx[i] / l0) })).filter((p) => p.t > 0);
  let best = null;
  for (let k = 0.04; k <= 0.16; k += 0.0002) {
    let syz = 0;
    let szz = 0;
    for (const p of pts) {
      const z = (Math.exp(k * p.t) - 1) / k;
      syz += p.H * z;
      szz += z * z;
    }
    const B = syz / szz;
    let sse = 0;
    for (const p of pts) sse += (p.H - (B * (Math.exp(k * p.t) - 1)) / k) ** 2;
    if (!best || sse < best.sse) best = { B, k, sse };
  }
  return { B: best.B, k: best.k };
}

/** Cumulative hazard H(x) relative to age 60 for one sex, given a tail growth rate. */
function makeHazard(sex, tailK) {
  const { ages } = TW_LIFE_TABLE_114;
  const lx = TW_LIFE_TABLE_114[sex];
  const H = lx.map((l) => -Math.log(l / lx[0]));
  const { B, k } = fitGompertz(ages, lx);
  const n = ages.length;
  const muTail = (H[n - 1] - H[n - 2]) / (ages[n - 1] - ages[n - 2]);
  return (x) => {
    if (x < ANCHOR) return (B / k) * (Math.exp(k * (x - ANCHOR)) - 1);
    if (x >= TAIL) return H[n - 1] + (muTail / tailK) * (Math.exp(tailK * (x - TAIL)) - 1);
    let i = 0;
    while (ages[i + 1] < x) i++;
    const w = (x - ages[i]) / (ages[i + 1] - ages[i]);
    return H[i] + w * (H[i + 1] - H[i]);
  };
}

function expectancyWith(hazard, age) {
  let e = 0;
  const h0 = hazard(age);
  for (let t = 0; age + t < MAX_AGE; t += 0.05) {
    e += 0.05 * (Math.exp(-(hazard(age + t) - h0)) + Math.exp(-(hazard(age + t + 0.05) - h0))) / 2;
  }
  return e;
}

const HAZARDS = {};
function hazardFor(sex) {
  if (!HAZARDS[sex]) {
    const target = TW_LIFE_TABLE_114.e65[sex];
    let lo = 0.005;
    let hi = 0.6;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (expectancyWith(makeHazard(sex, mid), 65) > target) lo = mid;
      else hi = mid;
    }
    HAZARDS[sex] = makeHazard(sex, (lo + hi) / 2);
  }
  return HAZARDS[sex];
}

/** P(alive at age `to` | alive at age `from`); sex 'male' | 'female' | 'all' (average). */
export function survival(sex, from, to) {
  if (to <= from) return 1;
  if (sex === 'all') return (survival('male', from, to) + survival('female', from, to)) / 2;
  if (to >= MAX_AGE) return 0;
  const H = hazardFor(sex);
  return Math.exp(-(H(to) - H(from)));
}

/** Remaining life expectancy at `age` (years), by numerical integration. */
export function lifeExpectancy(sex, age) {
  let e = 0;
  for (let t = 0; age + t < MAX_AGE; t += 0.05) e += 0.05 * (survival(sex, age, age + t) + survival(sex, age, age + t + 0.05)) / 2;
  return e;
}

/** First whole age at which P(alive | alive at `from`) drops below `p`. */
export function ageWhenSurvivalBelow(sex, from, p = 0.05) {
  for (let a = from; a < MAX_AGE; a++) if (survival(sex, from, a) < p) return a;
  return MAX_AGE;
}
