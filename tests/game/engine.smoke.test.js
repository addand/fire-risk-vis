/**
 * 引擎組自己的冒煙測試：用一個內建的迷你事件庫（不讀 game/data），確認引擎本身在事件庫改動時也能獨立驗證。
 * 正式測試在同目錄的其他檔案（測試組）。
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import * as E from '../../game/src/engine/index.js';

const marketJson = JSON.parse(fs.readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url), 'utf8'));
const market = E.prepareMarket(marketJson);

const opt = (id, effects, extra = {}) => ({ id, label: id, effects, ...extra });
const H = (n) => ({ type: 'instant', target: 'happiness', amount: n });
const M = (n) => ({ type: 'instant', target: 'assets', amount: n });
function miniLibrary() {
  const ev = (id, severity, trigger, options, extra = {}) => ({ id, title: id, text: id, severity, rarity: 'common', trigger, options, ...extra });
  return {
    events: {
      version: 1,
      npcs: ['ahming', 'auntie', 'chen_breakfast', 'xiaochen', 'meiling', 'pet'].map((id) => ({ id, name: id, ...(id === 'ahming' ? { backgrounds: ['capable', 'eager', 'broke'] } : {}) })),
      events: [
        ev('a', 'small', 'random', [opt('x', [H(3)]), opt('y', [M(-5), H(4)])]),
        ev('b', 'small', 'random', [opt('x', [{ type: 'instant', target: 'health', amount: 1 }]), opt('y', [{ type: 'timed', target: 'happinessPerYear', amount: 1, years: 3 }])]),
        ev('c', 'medium', 'random', [opt('x', [M(-30), H(8)]), opt('y', [{ type: 'ongoing', target: 'annualSpend', amount: -2 }, H(-3)]), opt('z', [H(1)], { dice: { p: 0.5, good: { title: '運氣好', text: '好。', effects: [H(5)] }, bad: { title: '運氣差', text: '壞。', effects: [H(-5)] } } })]),
        ev('npc1', 'small', 'random', [opt('x', [{ type: 'npc', npc: 'auntie', affinity: 1 }, { type: 'schedule', event: 'npc2', years: 2 }]), opt('y', [{ type: 'npc', npc: 'auntie', affinity: -2 }])], { npc: 'auntie', once: true, chainStart: true }),
        ev('npc2', 'small', 'chain', [opt('x', [H(2)]), opt('y', [{ type: 'delayed', years: 1, effects: [H(2)] }])], { npc: 'auntie', once: true }),
        ev('crash', 'big', 'world', [opt('x', [{ type: 'timed', target: 'annualSpendPct', amount: -0.1, years: 3 }]), opt('y', [H(10)]), opt('z', [{ type: 'portfolio', stockShare: 0.3, callback: true }], { reveal: { good: { title: '躲過了', text: '{age} 歲 {pct} {n}' }, bad: { title: '錯過了', text: '{age} 歲 {pct} {n}' } } })], { tags: ['crash', 'market'], conditions: { world: { stockBelow: -0.2 } } }),
        ev('care', 'big', 'mandatory', ['aide', 'facility', 'family'].map((m) => opt(m, [{ type: 'care', mode: m }])), { tags: ['care'] }),
        ev('low', 'big', 'mandatory', [opt('x', [{ type: 'ongoing', target: 'annualSpendPct', amount: -0.25 }]), opt('y', [{ type: 'ongoing', target: 'extraIncome', amount: 20 }]), opt('z', [H(-5)])], { tags: ['money_low'] }),
        ev('leg', 'small', 'random', [opt('x', [M(100)]), opt('y', [H(5)])], { rarity: 'legend', once: true }),
      ],
    },
    gray: { version: 1, lines: [55, 65, 75, 85].map((s, i) => ({ id: `g${i}`, text: `gray ${s}`, stages: [s] })) },
    codenames: { adjectives: ['愛逛全聯的'], identities: ['平行你'] },
    story: {
      endings: Object.fromEntries(Object.entries(E.ENDING_NAMES).map(([k, name]) => [k, { name, lines: [] }])),
      reflections: { moneyOutlived: '錢多活 {n} 年', youOutlived: '你多活 {n} 年', even: '差不多' },
      story: { biggestMoney: ['{age} 歲，你{choice}。'], bestSpend: [], longestBond: ['{npc}'], missed: [] },
      deathLines: [{ id: 'g', when: {}, text: '{age} 歲那年，你走了。' }, { id: 'h', when: { cause: 'health' }, text: '{age} 歲那年，你病了。' }, { id: 'bk', when: { cause: 'bankrupt', kids: true }, text: '{age} 歲。' }, { id: 'bs', when: { cause: 'bankrupt', kids: false }, text: '{age} 歲。' }],
    },
  };
}

const inputs = { retireAge: 60, assets: 800, home: 'rent', loanBalance: 0, annualSpend: 54, insurancePremium: 0, family: 'single', portfolio: 'balanced', currentYear: 2026 };

describe('engine smoke (mini library)', () => {
  const library = E.loadLibrary(miniLibrary());

  it('validateLibrary collects every error', () => {
    const raw = miniLibrary();
    raw.events.events[0].options.push(opt('z', []));
    raw.events.events[1].options[0].effects.push({ type: 'schedule', event: 'missing' });
    raw.events.events.push({ ...raw.events.events[0], id: 'a' });
    const v = E.validateLibrary(raw);
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThanOrEqual(3);
    expect(() => E.loadLibrary(raw)).toThrow(/problems/);
  });

  it('300 games per bot: indices in range, money finite, flows balance, replay deep-equal', () => {
    for (const bot of Object.keys(E.BOTS)) {
      for (let i = 0; i < 300; i++) {
        const seed = i * 7919 + 1;
        const inp = i % 2 ? E.randomInputs(seed) : inputs;
        const g = E.createGame({ inputs: inp, seed, library, market });
        const s = E.runToEnd(g, bot);
        expect(s.phase).toBe('over');
        for (const h of s.history) {
          for (const k of ['wealth', 'health', 'happiness']) expect(h[k] >= 0 && h[k] <= 100).toBe(true);
          expect(Number.isFinite(h.assets) && h.assets >= 0).toBe(true);
        }
        const fin = Object.values(s.flows.in).reduce((a, b) => a + b, 0);
        const fout = Object.values(s.flows.out).reduce((a, b) => a + b, 0);
        expect(Math.abs(fin - fout)).toBeLessThan(1e-6 * Math.max(1, fin));
        if (i % 50 === 0) expect(E.replay(g.getRecord(), { library, market }).getState()).toEqual(s);
      }
    }
  });

  it('changing choices keeps the world (fate, npcs, market years)', () => {
    const a = E.runToEnd(E.createGame({ inputs, seed: 5, library, market }), 'neutral');
    const b = E.runToEnd(E.createGame({ inputs, seed: 5, library, market }), 'enjoy');
    expect(b.fate).toEqual(a.fate);
    expect(b.npcs.map((n) => n.id)).toEqual(a.npcs.map((n) => n.id));
    expect(b.history.map((h) => h.marketYear)).toEqual(a.history.map((h) => h.marketYear));
  });

  it('parallelLives(100) under 1s and includes the player path', () => {
    const t0 = performance.now();
    const lives = E.parallelLives({ inputs, seed: 7, library, market });
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(lives).toHaveLength(100);
    const me = lives.filter((l) => l.isPlayer);
    expect(me).toHaveLength(1);
    expect(me[0].pathNo).toBe(E.createGame({ inputs, seed: 7, library, market }).getState().pathNo);
    expect(E.fanBand(lives)[0].p10).toBeLessThanOrEqual(E.fanBand(lives)[0].p90);
  });

  it('whatIf returns alternatives for the biggest-swing medium/big decision', () => {
    const g = E.createGame({ inputs, seed: 11, library, market });
    E.runToEnd(g, 'random');
    const w = E.whatIf(g.getRecord(), { library, market });
    if (w.decision) expect(w.alternatives.length).toBe(2);
    expect(w.swing).toBeGreaterThanOrEqual(0);
  });
});
