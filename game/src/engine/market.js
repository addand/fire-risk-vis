/** 市場：歷史年份、區塊拔靴、實質報酬。 */
import { realPortfolioReturn } from '../../../src/domain/portfolio.js';
import { recenterReturns } from '../../../src/domain/returnAssumptions.js';
import { V } from './assumptions.js';
import { randomInt } from './streams.js';

/**
 * @param {{years: Array<object>}|Array<object>} json public/data/tw_investor_annual.json
 * @returns {Array<{year,usStock,twStock,usBond,cash,inflation}>}
 */
export function prepareMarket(json, { fromYear = V.market.fromYear, toYear = null, returnMode = V.market.returnMode } = {}) {
  let years = Array.isArray(json) ? json : json && json.years;
  if (!Array.isArray(years) || years.length === 0) throw new Error('prepareMarket: no years');
  if (fromYear !== null && fromYear !== undefined) years = years.filter((y) => y.year >= fromYear);
  if (toYear !== null && toYear !== undefined) years = years.filter((y) => y.year <= toYear);
  if (years.length === 0) throw new Error('prepareMarket: no years in range');
  const clean = years.map((y) => {
    const out = {
      year: y.year,
      usStock: +y.usStock,
      twStock: +y.twStock,
      usBond: +y.usBond,
      cash: +y.cash,
      inflation: +y.inflation,
    };
    for (const k of ['usStock', 'twStock', 'usBond', 'cash', 'inflation']) {
      if (!Number.isFinite(out[k])) throw new Error(`prepareMarket: year ${y.year} has bad ${k}`);
    }
    return out;
  });
  // 前瞻報酬：保留歷史的漲跌形狀與相關性，把長期平均實質報酬調到前瞻值（和原網站預設相同）
  return returnMode === 'forward' ? recenterReturns(clean, V.market.forwardTargets) : clean;
}

/** 區塊拔靴：回傳長度 n 的市場年份索引序列。 */
export function bootstrapIndices(rng, length, n = V.market.horizon) {
  const out = [];
  const span = V.market.blockMax - V.market.blockMin + 1;
  while (out.length < n) {
    const len = V.market.blockMin + randomInt(rng, span);
    const start = randomInt(rng, length);
    for (let i = 0; i < len && out.length < n; i++) out.push((start + i) % length);
  }
  return out;
}

/** 股票（美台各半）名目報酬。 */
export function stockReturn(my) {
  return V.market.stockMix.usStock * my.usStock + V.market.stockMix.twStock * my.twStock;
}

/** 實質組合報酬。 */
export function realReturn(my, stockShare, bondShare, cashShare) {
  const w = {
    usStock: stockShare * V.market.stockMix.usStock,
    twStock: stockShare * V.market.stockMix.twStock,
    usBond: bondShare,
    cash: cashShare,
  };
  return realPortfolioReturn(my, w, V.market.feePct / 100);
}

/** 目前股比對應的組合名稱。 */
export function portfolioName(stockShare) {
  if (stockShare >= 0.75) return 'aggressive';
  if (stockShare >= 0.45) return 'balanced';
  return 'conservative';
}
