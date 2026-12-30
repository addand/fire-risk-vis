/**
 * 機器人模擬（設計文件第 13 節第 4 層）：random、frugal、enjoy 三個機器人跑同一批世界種子。
 * npm test 每個 200 局；完整的 3 × 1000 局用 `npm run test:sim`（game/sim.js）。
 * 局數可用環境變數 GAME_BOT_RUNS 調整。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCtx, runBatch } from './_ctx.js';
import { dominance, ENDING_TYPES } from '../../game/tools/simulation.js';

const RUNS = Number(process.env.GAME_BOT_RUNS || 200);
const SEED = 20261230;

let ctx;
const reports = {};
beforeAll(async () => {
  ctx = await getCtx();
  for (const bot of ['random', 'frugal', 'enjoy']) reports[bot] = runBatch(ctx, { seed: SEED, bot, runs: RUNS, inputsMode: 'random' });
}, 120_000);

const fmtErrors = (r) => JSON.stringify(r.errors.slice(0, 3).map((e) => ({ seed: e.seed, message: e.message, inputs: e.inputs, record: e.record })), null, 1);

describe.each(['random', 'frugal', 'enjoy'])('bot %s', (bot) => {
  it('沒有例外、沒有不變量失敗', () => {
    const r = reports[bot];
    expect(r.errorCount, fmtErrors(r)).toBe(0);
  });

  it('決定次數合理（每 30 年 13–22 次；中位數 > 0）', () => {
    const r = reports[bot];
    expect(r.decisions.p50).toBeGreaterThan(0);
    expect(r.decisions.per30Years).toBeGreaterThanOrEqual(13);
    expect(r.decisions.per30Years).toBeLessThanOrEqual(22);
  });

  it('大事件一局約 3–5 次（平均落在 1–7）', () => {
    const r = reports[bot];
    expect(r.decisions.bigPerGame).toBeGreaterThanOrEqual(1);
    expect(r.decisions.bigPerGame).toBeLessThanOrEqual(7);
  });

  it('傳說每局最多一次，而且不是每局都有', () => {
    const r = reports[bot];
    expect(r.legend.maxPerGame).toBeLessThanOrEqual(1);
    expect(r.legend.rate).toBeLessThan(0.6);
  });

  it('結局分布不退化：至少 3 種結局、沒有一種超過 85%', () => {
    const r = reports[bot];
    const reached = Object.values(r.endings).filter((v) => v > 0).length;
    expect(reached, JSON.stringify(r.endings)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...Object.values(r.endingShare)), JSON.stringify(r.endingShare)).toBeLessThanOrEqual(0.85);
    expect(Object.keys(r.endings).every((k) => ENDING_TYPES.includes(k))).toBe(true);
  });

  it('壽命與錢：平均死亡年齡在 70–95、錢用完的比例在 0–100% 之間有意義', () => {
    const r = reports[bot];
    expect(r.avgDeathAge).toBeGreaterThan(70);
    expect(r.avgDeathAge).toBeLessThan(95);
    expect(r.moneyOutRate).toBeGreaterThanOrEqual(0);
    expect(r.moneyOutRate).toBeLessThanOrEqual(0.95);
  });
});

describe('三個機器人比較', () => {
  it('同一批世界：三個 bot 的生命表壽命完全相同；健康耗盡會讓實際離開提早一些', () => {
    expect(reports.frugal.avgTableDeathAge).toBe(reports.random.avgTableDeathAge);
    expect(reports.enjoy.avgTableDeathAge).toBe(reports.random.avgTableDeathAge);
    for (const r of Object.values(reports)) {
      expect(r.avgDeathAge).toBeLessThanOrEqual(r.avgTableDeathAge);
      expect(r.avgTableDeathAge - r.avgDeathAge).toBeLessThan(3);
    }
  });

  it('沒有一種策略在財富、健康、幸福三個平均上全面勝出', () => {
    const list = Object.values(reports);
    const table = Object.fromEntries(list.map((r) => [r.bot, r.averages]));
    expect(dominance(list), JSON.stringify(table)).toEqual([]);
  });

  it('策略真的有差：frugal 財富平均 ≥ enjoy；enjoy 幸福平均 ≥ frugal', () => {
    expect(reports.frugal.averages.wealth).toBeGreaterThanOrEqual(reports.enjoy.averages.wealth);
    expect(reports.enjoy.averages.happiness).toBeGreaterThanOrEqual(reports.frugal.averages.happiness);
  });

  it('大部分事件在 3 × 批次裡至少出現一次（未出現的少於 35%）', () => {
    const ids = Object.keys(reports.random.eventFires);
    const never = ids.filter((id) => ['random', 'frugal', 'enjoy'].every((b) => reports[b].eventFires[id] === 0));
    expect(never.length / ids.length, `never fired: ${never.join(', ')}`).toBeLessThan(0.35);
  });
});
