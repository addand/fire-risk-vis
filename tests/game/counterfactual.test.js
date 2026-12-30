import { describe, it, expect } from 'vitest';
import { getCtx } from './_ctx.js';

// 「如果當初」只換一個決定重跑：市場報酬、壽命、骰子都是開局（依種子和年份）預先決定的，
// 換一個決定不會讓其他年份的世界漂移（Alex 2026-12-30 的建議第 3 點）。
const ctx = await getCtx();
const E = ctx.engine;
const lib = ctx.library;

function rerun(record, target, alt) {
  const byKey = new Map(record.choices.map((c) => [`${c.yearIndex}|${c.eventId}`, c.optionId]));
  const g = E.createGame({ inputs: record.inputs, seed: record.seed, library: lib, market: ctx.market });
  return E.runToEnd(g, (s, p) => {
    if (p.yearIndex === target.yearIndex && p.eventId === target.eventId) return alt;
    const rec = byKey.get(`${p.yearIndex}|${p.eventId}`);
    const ok = (id) => p.options.some((o) => o.id === id && !o.disabled);
    if (rec && ok(rec)) return rec;
    return E.BOTS.neutral(s, p);
  });
}

describe('如果當初：只換一個決定', () => {
  it('每一年的市場年份、生命表壽命、同一年同一個選項的骰子都一樣；換之前的年份完全一樣', () => {
    let compared = 0;
    let diceSame = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const g = E.createGame({ inputs: E.randomInputs(seed, 2026), seed, library: lib, market: ctx.market });
      const a = E.runToEnd(g, 'random');
      const rec = g.getRecord();
      const first = a.decisions[0];
      if (!first) continue;
      const card = lib.byId[first.eventId];
      const alt = card.options.find((o) => o.id !== first.optionId);
      const pend = a.log.find((e) => e.kind === 'decision' && e.yearIndex === first.yearIndex);
      if (!alt || !pend) continue;
      let b;
      try {
        b = rerun(rec, first, alt.id);
      } catch {
        continue; // 換的選項付不起：跳過
      }
      const tag = `seed ${seed}`;
      // 壽命：生命表抽的死亡年齡一樣（健康歸零可能讓人提早走，那是選擇的結果）
      expect(b.fate.tableDeathAge ?? b.fate.deathAge, tag).toBe(a.fate.tableDeathAge ?? a.fate.deathAge);
      // 市場：每一年用的歷史年份一樣
      const n = Math.min(a.history.length, b.history.length);
      for (let k = 0; k < n; k++) expect(b.history[k].marketYear, `${tag} year ${k}`).toBe(a.history[k].marketYear);
      // 換之前的年份：一模一樣
      for (const h of a.history.filter((x) => x.yearIndex < first.yearIndex)) {
        expect(b.history.find((x) => x.yearIndex === h.yearIndex), `${tag} year ${h.yearIndex}`).toEqual(h);
      }
      // 骰子：同一年、同一個事件、同一個選項，擲到的點數一樣
      for (const da of a.decisions) {
        const db = b.decisions.find((x) => x.yearIndex === da.yearIndex && x.eventId === da.eventId && x.optionId === da.optionId);
        if (da.dice && db && db.dice) {
          expect(db.dice.roll, `${tag} ${da.eventId}`).toBe(da.dice.roll);
          diceSame++;
        }
      }
      compared++;
    }
    expect(compared).toBeGreaterThan(200);
    expect(diceSame).toBeGreaterThan(100);
  });
});
