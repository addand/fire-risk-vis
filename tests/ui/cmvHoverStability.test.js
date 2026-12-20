import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHighlight } from '../../src/ui/highlight.js';
import { createCmvBar } from '../../src/ui/cmvBar.js';

describe('CMV hover stability', () => {
  it('deduplicates repeated highlight.set calls for the same path', () => {
    const hl = createHighlight();
    const calls = [];
    hl.on((id) => calls.push(id));

    hl.set(null);
    hl.set(12);
    hl.set(12);
    hl.set(15);
    hl.set(null);
    hl.set(null);

    expect(calls).toEqual([12, 15, null]);
  });

  it('updates CMV status and title consistently when hovering and clearing', () => {
    const hl = createHighlight();
    const classes = new Set();
    const bar = { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
    const status = { textContent: '', title: '' };
    const clear = { hidden: true, addEventListener: () => {} };

    const cmv = createCmvBar({ bar, status, clear }, hl);
    cmv.update({ fan: { paths: [{ id: 0, ruinAge: 62 }] } });
    expect(clear.hidden).toBe(true);
    expect(classes.has('has-selection')).toBe(false);
    expect(status.title).toBe(status.textContent);

    hl.set(0);
    expect(clear.hidden).toBe(false);
    expect(classes.has('has-selection')).toBe(true);
    expect(status.textContent).toContain('路徑 #1');
    expect(status.title).toBe(status.textContent);

    hl.set(null);
    expect(clear.hidden).toBe(true);
    expect(classes.has('has-selection')).toBe(false);
  });

  it('locks .cmv-bar to single-line layout with reserved clear-button space so hover cannot shift charts', () => {
    const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.cmv-status\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.cmv-clear\[hidden\]\s*\{[^}]*visibility:\s*hidden/);
  });
});
