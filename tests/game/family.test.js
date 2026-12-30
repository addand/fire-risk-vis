import { describe, it, expect } from 'vitest';
import { getCtx, DEFAULT_INPUTS } from './_ctx.js';

// Alex 2026-12-30：有另一半就該常常有伴侶事件，有兒女就該有兒女事件；另一半走了以後不再假設還在。
const ctx = await getCtx();
const E = ctx.engine;
const start = (inputs, seed) => E.createGame({ inputs: { ...DEFAULT_INPUTS, ...inputs }, seed, library: ctx.library, market: ctx.market });
const cards = Object.fromEntries(ctx.raw.events.events.map((e) => [e.id, e]));
const lines = Object.fromEntries(ctx.raw.gray.lines.map((l) => [l.id, l]));
const needsAlive = (c) => !!c && c.partnerAlive === true;
const isPartner = (item) => !!item && ((item.tags || []).includes('partner') || item.conditions?.partner === true || item.conditions?.partnerAlive === true);
const isKids = (item) => !!item && ((item.tags || []).includes('kids') || item.conditions?.kids === true);

function play(inputs, n = 150) {
  const out = [];
  for (let seed = 1; seed <= n; seed++) out.push(E.runToEnd(start(inputs, seed), 'neutral'));
  return out;
}
const itemOf = (e) => (e.kind === 'decision' ? cards[e.eventId] : e.kind === 'gray' ? lines[e.eventId] : null);

describe('家庭狀態塑造人生', () => {
  const families = play({ partner: true, kids: true });
  const singles = play({ partner: false, kids: false });

  it('單身沒兒女：不會出現伴侶或兒女的事件和灰字', () => {
    for (const s of singles) {
      for (const e of s.log) {
        const it = itemOf(e);
        expect(isPartner(it) && it.conditions?.partner !== false, `${e.eventId}`).toBe(false);
        expect(isKids(it) && it.conditions?.kids !== false, `${e.eventId}`).toBe(false);
      }
    }
  });

  it('另一半走了以後，需要另一半在的事件和灰字不再出現', () => {
    for (const s of families) {
      const lossAge = s.log.find((e) => e.eventId === 'partner_loss')?.age;
      if (lossAge === undefined) continue;
      for (const e of s.log) {
        const it = itemOf(e);
        if (e.age > lossAge && it) expect(needsAlive(it.conditions), `${e.eventId} at ${e.age} (loss ${lossAge})`).toBe(false);
      }
    }
  });

  it('有伴侶：另一半在的每 30 年至少 5 次伴侶事件或灰字；有兒女：每 30 年至少 4 次兒女事件或灰字', () => {
    let partnerItems = 0;
    let aliveYears = 0;
    let kidItems = 0;
    let years = 0;
    for (const s of families) {
      const lossAge = s.log.find((e) => e.eventId === 'partner_loss')?.age ?? Infinity;
      years += s.history.length;
      aliveYears += s.history.filter((h) => h.age < lossAge).length;
      for (const e of s.log) {
        const it = itemOf(e);
        if (isPartner(it) && e.age < lossAge) partnerItems++;
        if (isKids(it)) kidItems++;
      }
    }
    expect((partnerItems / aliveYears) * 30).toBeGreaterThanOrEqual(5);
    expect((kidItems / years) * 30).toBeGreaterThanOrEqual(4);
  });
});
