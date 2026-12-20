import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { methodNotesVM } from '../../src/adapters/presenters/methodNotes.js';
import { FORWARD_PRESETS, TW_STOCK_CONSENSUS, withholdingCost } from '../../src/application/index.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));

describe('method notes (方法與來源)', () => {
  const notes = methodNotesVM(tw);
  const all = JSON.stringify(notes);

  it('has the eight plain-language sections and the sources', () => {
    expect(notes.sections.map((s) => s.id)).toEqual(['baskets', 'fx', 'withholding', 'forward', 'twStock', 'paths', 'tax', 'taiwanBenefits']);
    expect(notes.refs.every((r) => r.url.startsWith('https://'))).toBe(true);
    expect(all).toContain('Dimson');
    expect(all).toContain('150,000');
    expect(all).toContain('45,800');
  });
  it('reads its numbers from the model, so the notes cannot drift from it', () => {
    const fwd = notes.sections.find((s) => s.id === 'forward');
    expect(fwd.table.rows).toHaveLength(FORWARD_PRESETS.length);
    expect(fwd.table.rows[0][1]).toBe(`${FORWARD_PRESETS[0].patch.fwdUsStockPct}%`);
    expect(notes.sections.find((s) => s.id === 'twStock').title).toContain(`${TW_STOCK_CONSENSUS.real}%`);
    const wh = withholdingCost(tw);
    expect(wh.byAsset.usStock).toBeGreaterThan(0.005);
    expect(wh.byAsset.usBond).toBeGreaterThan(wh.byAsset.usStock);
    expect(notes.intro).toContain(`${tw.firstYear}–${tw.lastYear}`);
  });
  it('is plain text, no markup', () => {
    expect(all).not.toMatch(/<[a-z/]/i);
  });
});
