import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS } from '../../src/application/inputs.js';
import { runSimulation } from '../../src/application/runSimulation.js';
import { findMaxWithdrawal } from '../../src/application/findMaxWithdrawal.js';
import { presentSummary } from '../../src/adapters/presenters/summaryPresenter.js';

const dataset = JSON.parse(readFileSync(new URL('../../public/data/us_shiller_annual.json', import.meta.url)));
const money = (v) => `$${Math.round(v)}`;

describe('presentSummary', () => {
  it('names the goal and the max feasible spending', () => {
    const report = runSimulation(dataset, DEFAULT_INPUTS);
    const maxW = findMaxWithdrawal(dataset, DEFAULT_INPUTS, 0.95);
    const s = presentSummary({ report, maxWithdrawal: maxW, inputs: DEFAULT_INPUTS, dataset, money });
    const text = s.lines.map((l) => l.map((x) => x.text).join('')).join('\n');
    expect(text).toContain('穩健');
    expect(text).toContain(money(maxW.spending));
    expect(s.caveat).toContain('歷史循環');
  });
});
