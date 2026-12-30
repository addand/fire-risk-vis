/** 壽命：開局用生命表抽死亡年齡；健康歸零那年提前結束。 */
import { survival } from '#domain/lifeTable.js';
import { V } from '../config/assumptions.js';
import { hash32 } from '../core/streams.js';
import { logEntry } from './log.js';

/**
 * 健康歸零的死因（Alex 2026-12-30：隨機配一個重大疾病，輕鬆但直白說是過世，不嘲弄病人）。
 * 依衛福部 114 年十大死因的前六名；權重照排名遞減，不是實際比例。
 */
export const DISEASES = [
  { id: 'cancer', name: '癌症', weight: 6, text: (a) => `${a} 歲這一年，你因為癌症過世了。最後幾個月你把想見的人都約了一輪，行程排得比上班時還滿。` },
  { id: 'heart', name: '心臟病', weight: 5, text: (a) => `${a} 歲這一年，你因為心臟病過世了。這顆心跳了 ${a} 年沒請過一天假，這次換它退休。` },
  { id: 'pneumonia', name: '肺炎', weight: 4, text: (a) => `${a} 歲這一年，一場肺炎讓你過世了。來得很快，走得也很快，沒讓誰守太久。` },
  { id: 'stroke', name: '中風', weight: 3, text: (a) => `${a} 歲這一年，你中風過世了。前一天你還在菜市場跟老闆殺價，殺贏了。` },
  { id: 'diabetes', name: '糖尿病併發症', weight: 2, text: (a) => `${a} 歲這一年，你因為糖尿病的併發症過世了。告別式上，家人擺了一盤你最愛、醫生最不准你吃的鳳梨酥。` },
  { id: 'hypertension', name: '高血壓併發症', weight: 1, text: (a) => `${a} 歲這一年，你因為高血壓的併發症過世了。量了幾十年的血壓，那本小筆記終於可以收起來了。` },
];

/** 這局健康歸零時的死因（只看種子，同一局重跑一樣）。 */
export function diseaseFor(seed) {
  const total = DISEASES.reduce((s, d) => s + d.weight, 0);
  let u = hash32(seed, 'disease') % total;
  for (const d of DISEASES) {
    if (u < d.weight) return d;
    u -= d.weight;
  }
  return DISEASES[0];
}

export /** 從 fromAge 起逐年擲骰（生命表），回傳死亡年齡。 */
function rollDeathAge(rng, fromAge) {
  for (let a = fromAge; a < V.life.maxAge; a++) {
    const q = 1 - survival('all', a, a + 1);
    if (rng() < q) return a;
  }
  return V.life.maxAge;
}

/**
 * 健康歸零那年人生就結束（Alex 2026-12-30）。生命表抽到的死亡年齡照舊，
 * 這裡只會把它提前到今年，並記下原因：health（健康耗盡）或 table（壽命）。
 */
export function healthEnds(state, age, at = state) {
  if (state.indices.health > 0.5 || age >= state.fate.deathAge) return false;
  state.fate.tableDeathAge = state.fate.tableDeathAge ?? state.fate.deathAge;
  state.fate.deathAge = age;
  state.fate.cause = 'health';
  const d = diseaseFor(state.seed);
  state.fate.disease = d.name;
  state.fate.diseaseId = d.id;
  logEntry(state, { kind: 'system', text: `${d.text(age)}健康歸零，人生到這裡結束。`, marker: 'healthOut' }, at);
  return true;
}

/**
 * 求生模式的終點：欠款超過上限、救命索都用完，人生提早結算（不是死亡）。
 * fate.deathAge 記成結算的年齡（遊戲在這年結束），生命表的壽命留在 tableDeathAge。
 */
export function dependEnds(state, age, debt, cap) {
  if (age >= state.fate.deathAge) return false;
  state.fate.tableDeathAge = state.fate.tableDeathAge ?? state.fate.deathAge;
  state.fate.deathAge = age;
  state.fate.cause = 'bankrupt';
  const later = state.fate.tableDeathAge - age;
  const who = state.family.kids ? '孩子和政府' : '親友和政府';
  logEntry(state, {
    kind: 'system',
    text: `${age} 歲這一年，欠款到了 ${Math.round(debt)} 萬（超過 ${Math.round(cap)} 萬的上限），能想的辦法也都試過了。接下來${later > 0 ? `大約 ${later} 年` : '的日子'}，要靠${who}過完。人生在這裡先結算。`,
    marker: 'bankrupt',
  });
  return true;
}

