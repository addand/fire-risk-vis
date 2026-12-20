import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_INPUTS } from '../../src/application/inputs.js';
import { runSimulation } from '../../src/application/runSimulation.js';
import { findMaxWithdrawal } from '../../src/application/findMaxWithdrawal.js';
import { presentSummary, naturalFrequencySentence } from '../../src/adapters/presenters/summaryPresenter.js';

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

describe('naturalFrequencySentence', () => {
  it('with failures (historical)', () => {
    const report = runSimulation(dataset, DEFAULT_INPUTS);
    expect(naturalFrequencySentence(report, DEFAULT_INPUTS)).toBe('模擬了 126 種歷史時期，其中 4 種（3.2%）半路就把錢花光，最早 64 歲、大多在 66 歲左右用完。');
  });
  it('without failures', () => {
    const inp = { ...DEFAULT_INPUTS, spending: 20000 };
    const report = runSimulation(dataset, inp);
    expect(naturalFrequencySentence(report, inp)).toBe('模擬了 126 種歷史時期，全部都順利撐完退休後的 30 年，完全沒斷糧。');
  });
  it('Monte Carlo uses 市場劇本 and thousands separators', () => {
    const inp = { ...DEFAULT_INPUTS, source: 'mc' };
    const s = naturalFrequencySentence(runSimulation(dataset, inp), inp);
    expect(s).toMatch(/^模擬了 2,000 種市場劇本，其中 [\d,]+ 種/);
  });
});

describe('presentSummary order (deck v3: goal-first opening)', () => {
  it('puts the max feasible spending line first, then the current-setting frequency line', () => {
    const report = runSimulation(dataset, DEFAULT_INPUTS);
    const maxW = findMaxWithdrawal(dataset, DEFAULT_INPUTS, 0.95);
    const s = presentSummary({ report, maxWithdrawal: maxW, inputs: DEFAULT_INPUTS, dataset, money });
    const [first, second, third] = s.lines.map((l) => l.map((x) => x.text).join(''));
    expect(first).toBe(`想達成穩健（95% 把握），退休後每年最多可花 ${money(maxW.spending)}（約占總存款的 ${(maxW.rate * 100).toFixed(2)}%）。`);
    // no premiums or income in the neutral base, so the first-year withdrawal equals base spending
    expect(second).toBe(`退休第一年要花掉存款的 4.00%（每年 ${money(40000)} ÷ 退休存款）。`);
    expect(third).toBe(`模擬了 126 種歷史時期，照每年花 ${money(40000)} 算，有 4 種（3.2%）半路就把錢花光——最慘 64 歲就見底，大多在 66 歲左右用完。`);
  });
});

describe('presentSummary flexible spending lines', () => {
  const textOf = (s) => s.lines.map((l) => l.map((x) => x.text).join('')).join('\n');
  it('offers the what-if when flex is off', () => {
    const report = runSimulation(dataset, DEFAULT_INPUTS);
    const maxW = findMaxWithdrawal(dataset, DEFAULT_INPUTS, 0.95);
    const s = presentSummary({ report, maxWithdrawal: maxW, inputs: DEFAULT_INPUTS, dataset, money, flexAlt: { successRate: 0.99 } });
    expect(textOf(s)).toContain('可在左側開啟「彈性支出」');
  });
  it('says how many need to cut when flex is on', () => {
    const inputs = { ...DEFAULT_INPUTS, flexEnabled: true };
    const report = runSimulation(dataset, inputs);
    const maxW = findMaxWithdrawal(dataset, inputs, 0.95);
    const s = presentSummary({ report, maxWithdrawal: maxW, inputs, dataset, money });
    expect(textOf(s)).toContain('需要少花一點');
  });
});
