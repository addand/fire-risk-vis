import { describe, it, expect } from 'vitest';
import { scenarioVM } from '../../src/adapters/presenters/chartViewModels.js';

const row = (id, label, successRate, p5, p50, p95) => ({ id, label, successRate, failedShare: 1 - successRate, terminal: { p5, p25: p5, p50, p75: p95, p95 } });
const text = (segs) => segs.map((s) => s.text).join('');

describe('scenarioVM conclusion (P5 / median / P95)', () => {
  it('states the baseline and the worst scenario with three numbers each', () => {
    const rows = [row('normal', '一般', 0.97, 100, 200, 500), row('crash', '股災', 0.37, 0, 0, 70), row('boom', '暴漲', 1, 300, 600, 900)];
    const vm = scenarioVM(rows, { fmt: (v) => `$${v}` });
    expect(text(vm.conclusion)).toBe('一般情況下的期末資產：較差（P5）$100／中位 $200／較好（P95）$500。最差的情境「股災」：較差（P5）$0／中位 $0／較好（P95）$70，成功率 37%。');
    expect(vm.conclusion.filter((s) => s.strong)).toHaveLength(6);
  });
  it('omits the worst-scenario clause when no scenario is worse than the baseline', () => {
    const vm = scenarioVM([row('normal', '一般', 1, 1, 2, 3), row('boom', '暴漲', 1, 4, 5, 6)], { fmt: String });
    expect(text(vm.conclusion)).toBe('一般情況下的期末資產：較差（P5）1／中位 2／較好（P95）3。');
  });
});
