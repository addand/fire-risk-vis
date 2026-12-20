import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeWeights, nominalPortfolioReturn, weightsKey } from '../../src/domain/portfolio.js';
import { applyWithholding, withholdingDrag, US_WITHHOLDING_RATE } from '../../src/domain/withholding.js';
import { applyScenario, extremeWindow } from '../../src/domain/scenarios.js';
import { recenterReturns, geometricRealMean } from '../../src/domain/returnAssumptions.js';
import { marketYearsFor } from '../../src/application/buildSequences.js';
import { INITIAL_INPUTS, planFromInputs } from '../../src/application/inputs.js';
import { mixText, matchingTemplate, TEMPLATES, stockShare } from '../../src/application/assets.js';
import { decodeHash, encodeHash } from '../../src/adapters/state/urlState.js';

const tw = JSON.parse(readFileSync(new URL('../../public/data/tw_investor_annual.json', import.meta.url)));

describe('a Taiwan investor\'s data (NTD)', () => {
  it('US assets = USD return × change in NTD per USD, every year', () => {
    for (const m of tw.years) {
      expect(m.usStock).toBeCloseTo((1 + m.usStockUsd) * (1 + m.fxChange) - 1, 5);
      expect(m.usBond).toBeCloseTo((1 + m.usBondUsd) * (1 + m.fxChange) - 1, 5);
    }
  });
  it('covers 1975–2025 with the NTD appreciation of 1986–87 in it', () => {
    expect([tw.firstYear, tw.lastYear]).toEqual([1975, 2025]);
    const y1987 = tw.years.find((m) => m.year === 1987);
    expect(y1987.fxChange).toBeLessThan(-0.15);
    expect(y1987.usStock).toBeLessThan(y1987.usStockUsd);
  });
});

describe('weights over any assets', () => {
  it('normalizes and mixes by key', () => {
    const w = normalizeWeights({ usStock: 0.6, twStock: 0.2, usBond: 0.15, cash: 0.05 });
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(nominalPortfolioReturn({ usStock: 0.1, twStock: -0.1, usBond: 0, cash: 0.01 }, w)).toBeCloseTo(0.06 - 0.02 + 0.0005, 12);
    expect(weightsKey({ b: 1, a: 2 })).toBe(weightsKey({ a: 2, b: 1 }));
  });
  it('the Taiwan persona holds the four assets of the global template', () => {
    const plan = planFromInputs(INITIAL_INPUTS);
    expect(plan.weights).toEqual({ usStock: 0.6, twStock: 0.2, usBond: 0.15, cash: 0.05 });
    expect(matchingTemplate(INITIAL_INPUTS).id).toBe('global');
    expect(mixText(INITIAL_INPUTS)).toBe('美股 60／台股 20／美債 15／定存 5');
    expect(stockShare(INITIAL_INPUTS)).toBe(80);
  });
});

describe('30% US withholding (複委託)', () => {
  it('takes rate × yield × (1 + fx change) off US assets only', () => {
    const m = { usStock: 0.1, twStock: 0.1, usBond: 0.05, cash: 0.01, inflation: 0, usDivYield: 0.02, usBondYield: 0.04, fxChange: 0.1 };
    const [n] = applyWithholding([m], { usStock: 'usDivYield', usBond: 'usBondYield' }, 0.3);
    expect(n.usStock).toBeCloseTo(0.1 - 0.3 * 0.02 * 1.1, 12);
    expect(n.usBond).toBeCloseTo(0.05 - 0.3 * 0.04 * 1.1, 12);
    expect(n.twStock).toBe(0.1);
    expect(n.cash).toBe(0.01);
  });
  it('is applied by the model, and after re-centring (forward returns stay gross)', () => {
    const hist = marketYearsFor(tw, INITIAL_INPUTS);
    tw.years.forEach((m, i) => expect(hist[i].usStock).toBeLessThan(m.usStock));
    const drag = withholdingDrag(tw.years, { usStock: 'usDivYield', usBond: 'usBondYield' }, US_WITHHOLDING_RATE);
    expect(drag.usStock).toBeGreaterThan(0.005);
    expect(drag.usStock).toBeLessThan(0.02);
    const fwdInputs = { ...INITIAL_INPUTS, returnMode: 'forward' };
    const fwd = marketYearsFor(tw, fwdInputs);
    const gross = recenterReturns(tw.years, { usStock: fwdInputs.fwdUsStockPct / 100 });
    expect(geometricRealMean(gross, 'usStock')).toBeCloseTo(fwdInputs.fwdUsStockPct / 100, 10);
    expect(geometricRealMean(fwd, 'usStock')).toBeLessThan(fwdInputs.fwdUsStockPct / 100);
  });
});

describe('stress scenarios over several stock assets', () => {
  it('volatility ×1.5 scales every stock asset and leaves bonds alone', () => {
    const seq = [{ startYear: null, years: tw.years.slice(0, 5) }];
    const [out] = applyScenario(seq, { kind: 'volatility', factor: 1.5 }, tw.years, { stockKeys: ['usStock', 'twStock'] });
    const mean = (k) => tw.years.reduce((s, m) => s + m[k], 0) / tw.years.length;
    out.years.forEach((m, i) => {
      const o = tw.years[i];
      expect(m.usStock).toBeCloseTo(Math.max(-0.99, mean('usStock') + 1.5 * (o.usStock - mean('usStock'))), 12);
      expect(m.twStock).toBeCloseTo(Math.max(-0.99, mean('twStock') + 1.5 * (o.twStock - mean('twStock'))), 12);
      expect(m.usBond).toBe(o.usBond);
    });
  });
  it('an NTD appreciation lowers only the US assets, spread over its years', () => {
    const seq = [{ startYear: null, years: tw.years.slice(0, 6) }];
    const [out] = applyScenario(seq, { kind: 'currency', change: -0.275, length: 2, offset: 2 }, tw.years, { foreignKeys: ['usStock', 'usBond'] });
    const per = Math.sqrt(1 - 0.275) - 1;
    out.years.forEach((m, t) => {
      const o = tw.years[t];
      const hit = t === 2 || t === 3;
      expect(m.usStock).toBeCloseTo(hit ? (1 + o.usStock) * (1 + per) - 1 : o.usStock, 12);
      expect(m.usBond).toBeCloseTo(hit ? (1 + o.usBond) * (1 + per) - 1 : o.usBond, 12);
      expect(m.twStock).toBe(o.twStock);
    });
  });
  it('the Taiwan stress test includes the NTD shock, and it hurts a US-heavy mix', async () => {
    const { compareScenarios, scenariosFor } = await import('../../src/application/compareScenarios.js');
    const inp = { ...INITIAL_INPUTS, mcPaths: 300, upliftEnabled: false };
    const rows = compareScenarios(tw, inp, scenariosFor('tw', inp));
    const rate = (id) => rows.find((r) => r.id === id).successRate;
    expect(rate('ntd1986')).toBeLessThan(rate('normal'));
  });
  it('the best window is the best one for the portfolio itself', () => {
    const usOnly = extremeWindow(tw.years, 3, +1, { usStock: 1 });
    const twOnly = extremeWindow(tw.years, 3, +1, { twStock: 1 });
    expect(usOnly[0].year).not.toBe(twOnly[0].year);
  });
});

describe('links', () => {
  it('carry the four shares and the US stock forward return', () => {
    const inp = { ...INITIAL_INPUTS, ...TEMPLATES[2].mix, fwdUsStockPct: 4 };
    expect(decodeHash(encodeHash(inp, INITIAL_INPUTS))).toEqual({ twStockPct: 0, usBondPct: 40, cashPct: 0, fwdUsStockPct: 4 }); // values equal to the defaults stay out
  });
  it('an old link with stock/bond keeps its stock share (3:1 US:Taiwan) and turns bonds into US bonds', () => {
    expect(decodeHash('#stock=80&bond=20')).toMatchObject({ usStockPct: 60, twStockPct: 20, usBondPct: 20, cashPct: 0 });
    expect(decodeHash('#data=us').datasetId).toBeUndefined();
  });
});
