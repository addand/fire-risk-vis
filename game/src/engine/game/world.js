/** 開局：由種子決定的世界（市場年份、壽命、配角、代號）和第一年的狀態。 */
import { V } from '../config/assumptions.js';
import { streamFor, randomInt, shuffled } from '../core/streams.js';
import { bootstrapIndices, realReturn } from '../core/market.js';
import { laborInsuranceSetup, wealthScore, lifestyleOf } from '../core/finance.js';
import { rollDeathAge } from './fate.js';

export function emptyFlows() {
  return {
    in: { assets: 0, laborInsurance: 0, work: 0, windfall: 0, market: 0, borrowed: 0 },
    out: { living: 0, medical: 0, care: 0, kids: 0, travel: 0, scam: 0, loan: 0, other: 0, repaid: 0, marketLoss: 0, remaining: 0 },
  };
}

/** 開局時一次決定的世界（全部由種子決定，與選擇無關）。 */
export function buildWorld(seed, inputs, library, market) {
  const preYears = inputs.retireAge - inputs.age;
  const need = Math.max(V.market.horizon, preYears + (V.life.maxAge - inputs.retireAge) + 1);
  const seq = bootstrapIndices(streamFor(seed, 'market'), market.length, need);
  const life = streamFor(seed, 'life');
  const deathAge = rollDeathAge(life, inputs.retireAge);
  const partnerDeathAge = rollDeathAge(life, inputs.retireAge);
  const npcRng = streamFor(seed, 'npc');
  const [lo, hi] = V.director.npcCount;
  const count = Math.min(library.npcs.length, lo + randomInt(npcRng, hi - lo + 1));
  const order = shuffled(npcRng, library.npcs.map((n) => n.id));
  const bgRoll = npcRng();
  const picked = order.slice(0, count);
  const npcs = library.npcs
    .filter((n) => picked.includes(n.id))
    .sort((a, b) => picked.indexOf(a.id) - picked.indexOf(b.id))
    .map((n) => {
      const o = { id: n.id, name: n.name, affinity: 0, stage: 0, left: false };
      if (n.backgrounds && n.backgrounds.length) o.background = n.backgrounds[Math.floor(bgRoll * n.backgrounds.length)];
      return o;
    });
  const meta = streamFor(seed, 'meta');
  const adj = library.codenames.adjectives[randomInt(meta, library.codenames.adjectives.length)];
  const ident = library.codenames.identities[randomInt(meta, library.codenames.identities.length)];
  const pathNo = 1 + randomInt(meta, 100);
  return { seq, preYears, deathAge, partnerDeathAge, npcs, codename: `${adj}${ident}`, pathNo };
}

export function initialState(seed, inputs, library, market, world) {
  const p = V.market.portfolios[inputs.portfolio];
  const retireYear = inputs.currentYear + world.preYears;
  let assets = inputs.assets;
  const annualPayment = (inputs.loanMonthly * 12) / 10000;
  let balance = annualPayment > 0 ? inputs.loanBalance : 0;
  for (let t = 0; t < world.preYears; t++) {
    const my = market[world.seq[t]];
    assets *= 1 + realReturn(my, p.stock, p.bond, p.cash);
    balance = Math.max(0, balance - annualPayment);
  }
  assets = Math.max(0, assets);
  const li = laborInsuranceSetup(inputs);
  const flows = emptyFlows();
  flows.in.assets = assets;
  if (li.lumpSum > 0) {
    assets += li.lumpSum;
    flows.in.laborInsurance += li.lumpSum;
  }
  const rent = inputs.home === 'rent' ? (inputs.rentMonthly * 12) / 10000 : 0;
  const partner = inputs.family === 'partner' || inputs.family === 'partner_kids';
  const kids = inputs.family === 'single_kids' || inputs.family === 'partner_kids';
  const state = {
    version: 1,
    seed,
    inputs: { ...inputs },
    codename: world.codename,
    pathNo: world.pathNo,
    noticeNo: `TW-${retireYear}-${String(world.pathNo).padStart(4, '0')}`,
    retireYear,
    age: inputs.retireAge,
    calendarYear: retireYear,
    yearIndex: 0,
    phase: 'running',
    assets,
    startAssets: assets,
    annualSpend: inputs.annualSpend + rent,
    loan: { balance, annualPayment },
    nominalFactor: 1, // 房貸、保費這類固定名目金額換成今天的錢：每年除以 (1 + 抽到的通膨)
    laborInsurance: { startAge: li.startAge, annual: li.annual, monthly: li.monthly, years: li.years, lumpSum: li.lumpSum },
    extraIncome: 0,
    stockShare: p.stock,
    bondShare: p.bond,
    cashShare: p.cash,
    care: null,
    indices: { wealth: 0, health: V.health.start, happiness: V.happiness.start },
    family: { partner, kids, partnerAlive: partner },
    npcs: world.npcs.map((n) => ({ ...n })),
    flags: {},
    cooldowns: {},
    seen: {},
    grayUsed: {},
    enjoyCounts: {},
    timed: [],
    delayed: [],
    pending: null,
    log: [],
    history: [],
    decisions: [],
    legendUsed: false,
    lastDecisionYearIndex: -1,
    lastBigYearIndex: -99,
    moneyOutAge: null,
    fate: { deathAge: world.deathAge, partnerDeathAge: partner ? world.partnerDeathAge : null, cause: 'table' },
    ending: null,
    flows,
  };
  state.flows.out.remaining = assets;
  state.indices.wealth = wealthScore(state, state.age, 0);
  state.lifestyle = lifestyleOf(state); // 生活等級（只影響文字）
  return state;
}

