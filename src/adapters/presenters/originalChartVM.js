import { marketFor } from '../../application/index.js';
import { moneyUnit } from './format.js';

/**
 * Version A: a recreation of the classic "visualizing the 4% rule" chart
 * (every historical cycle as a line, an All cycles / Percentiles switch,
 * hover or click on a cycle, a histogram of ending balances coloured by
 * percentile, and the historical success rate). It reads the same report as
 * version B, so both versions show the same data, cycles and answers; only
 * the visual design differs.
 *
 * Plain data only (no D3, no DOM).
 */

/** The percentile lines drawn in Percentiles mode, from top to bottom. */
export const PERCENTILES = Object.freeze([0.9, 0.75, 0.5, 0.25, 0.1]);

/** Ending-balance groups that colour the histogram (lowest first). */
export const PERCENTILE_GROUPS = Object.freeze([
  { id: 'p0', label: '低於第 10 百分位', from: 0, to: 0.1 },
  { id: 'p10', label: '第 10–25 百分位', from: 0.1, to: 0.25 },
  { id: 'p25', label: '第 25–50 百分位', from: 0.25, to: 0.5 },
  { id: 'p50', label: '第 50–75 百分位', from: 0.5, to: 0.75 },
  { id: 'p75', label: '第 75–90 百分位', from: 0.75, to: 0.9 },
  { id: 'p90', label: '高於第 90 百分位', from: 0.9, to: 1 },
]);

export const percentileLabel = (q) => `第 ${Math.round(q * 100)} 百分位`;

function quantileSorted(sorted, q) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Which percentile group a value falls in, given the sorted ending balances. */
export function groupOf(value, sortedEnds) {
  const cuts = PERCENTILE_GROUPS.slice(1).map((g) => quantileSorted(sortedEnds, g.from));
  let i = 0;
  while (i < cuts.length && value >= cuts[i]) i++;
  return PERCENTILE_GROUPS[i].id;
}

/**
 * Histogram of ending balances: `binCount` equal-width bins from 0 to the
 * largest ending balance; each bin is coloured by the percentile group of its
 * centre, and failed cycles (ending at 0) fall in the first bin.
 */
export function endingHistogram(ends, binCount = 20) {
  const sorted = [...ends].sort((a, b) => a - b);
  const max = sorted.at(-1) ?? 0;
  const width = max > 0 ? max / binCount : 1;
  const bins = Array.from({ length: binCount }, (_, i) => ({ x0: i * width, x1: (i + 1) * width, count: 0, group: 'p0' }));
  for (const v of ends) bins[Math.min(binCount - 1, Math.max(0, Math.floor(v / width)))].count++;
  for (const b of bins) b.group = groupOf((b.x0 + b.x1) / 2, sorted);
  return { bins, max, width };
}

/** The settings row: the original's fields, mapped onto this site's inputs. */
function fieldsFor(inp, currency) {
  const unit = moneyUnit(currency);
  const assets = marketFor(inp).assets.map((a) => ({ key: a.pct, label: `${a.label} %`, unit: '%', value: inp[a.pct] ?? 0, step: 5, min: 0, max: 100 }));
  return [
    { key: 'spending', label: '每年花費', unit, value: inp.spending, step: currency === 'TWD' ? 10_000 : 1_000, min: 0 },
    { key: 'savings', label: (inp.currentAge ?? inp.retireAge) < inp.retireAge ? '目前資產' : '退休時資產', unit, value: inp.savings, step: currency === 'TWD' ? 100_000 : 10_000, min: 0 },
    { key: 'retireAge', label: '退休年齡', unit: '歲', value: inp.retireAge, step: 1, min: 20, max: 80 },
    { key: 'years', label: '退休年數', unit: '年', value: inp.planEndAge - inp.retireAge, step: 1, min: 1, max: 70 },
    ...assets,
    { key: 'taxPct', label: '平均稅率', unit: '%', value: inp.taxPct, step: 1, min: 0, max: 40 },
    { key: 'feePct', label: '投資費用', unit: '%', value: inp.feePct, step: 0.05, min: 0, max: 2 },
  ];
}

/**
 * The patch for one field of the settings row. Version A plans from the
 * retirement day like the original: editing a field starts the plan at
 * retirement (current age = retirement age, no more saving), and 退休年數
 * moves the plan's end age.
 */
export function originalFieldPatch(key, value, inp) {
  const startAtRetirement = { currentAge: key === 'retireAge' ? value : inp.retireAge, monthlySave: 0 };
  if (key === 'years') return { ...startAtRetirement, planEndAge: inp.retireAge + value };
  if (key === 'retireAge') return { ...startAtRetirement, retireAge: value, planEndAge: value + (inp.planEndAge - inp.retireAge) };
  return { ...startAtRetirement, [key]: value };
}

export function originalChartVM(vm) {
  const inp = vm.inputs;
  const fan = vm.fan;
  const R = Math.max(0, fan.retireAge - fan.startAge);
  const years = fan.endAge - fan.startAge;
  const ages = Array.from({ length: years + 1 }, (_, t) => fan.startAge + t);
  const historical = inp.source === 'historical';
  const paths = fan.paths.map((p) => {
    const values = Array.from(p.values, (v) => Math.max(0, v));
    // the original names cycles by retirement year; testers read that as a year
    // to retire in, so both versions name a path by number only
    const year = p.startYear === null || p.startYear === undefined ? null : p.startYear + R;
    return {
      id: p.id,
      label: `路徑 #${p.id + 1}`,
      year,
      values,
      ending: values.at(-1) ?? 0,
      ruinAge: p.ruinAge,
    };
  });
  const lines = PERCENTILES.map((q) => ({
    q,
    label: percentileLabel(q),
    values: ages.map((_, t) => quantileSorted(paths.map((p) => p.values[t]).sort((a, b) => a - b), q)),
  }));
  const ends = paths.map((p) => p.ending);
  const sortedEnds = [...ends].sort((a, b) => a - b);
  const failedCount = paths.filter((p) => p.ruinAge !== null).length;
  const n = paths.length;
  const what = historical ? '歷史循環' : '模擬路徑';
  return {
    currency: vm.dataset.currency,
    money: vm.money,
    compact: vm.compact,
    display: fan.display,
    ages,
    startAge: fan.startAge,
    retireAge: fan.retireAge,
    endAge: fan.endAge,
    accumulating: fan.accumulating,
    startBalance: inp.savings,
    paths,
    pathGroup: Object.fromEntries(paths.map((p) => [p.id, groupOf(p.ending, sortedEnds)])),
    lines,
    histogram: endingHistogram(ends),
    groups: PERCENTILE_GROUPS,
    success: {
      rate: n ? (n - failedCount) / n : NaN,
      count: n - failedCount,
      failed: failedCount,
      total: n,
      what,
      text: n
        ? `成功率 ${(((n - failedCount) / n) * 100).toFixed(1)}%：${n} 個${what}中，${n - failedCount} 個撐到 ${fan.endAge} 歲，${failedCount} 個提早用完錢。`
        : '沒有可用的循環。',
    },
    historical,
    dataNote: `${vm.dataset.firstYear}–${vm.dataset.lastYear} 年資料，${n} 個${what}`,
    fields: fieldsFor(inp, vm.dataset.currency),
    noteAccumulating: fan.accumulating
      ? `目前的設定從 ${fan.startAge} 歲開始存錢、${fan.retireAge} 歲退休；改任何一格設定後，會改成從退休那天開始算。`
      : null,
  };
}
