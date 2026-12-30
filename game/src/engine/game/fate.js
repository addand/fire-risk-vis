/** 壽命：開局用生命表抽死亡年齡；健康歸零那年提前結束。 */
import { survival } from '#domain/lifeTable.js';
import { V } from '../config/assumptions.js';
import { logEntry } from './log.js';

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
  logEntry(state, { kind: 'system', text: `${age} 歲這一年，身體撐不住了。健康用完的那一年，人生也走到了終點。`, marker: 'healthOut' }, at);
  return true;
}

