import { pct, compactMoneyForStep } from './format.js';

/**
 * Presenters for the review's P1 "what if" features: one-click variants and
 * pinned plans (V0), the feasibility heatmap (V8), the sensitivity tornado
 * (V9) and the return-order experiment (V10). No DOM here.
 */

const MODE = { historical: '照過去 50 年（偏樂觀）', forward: '機構保守預估（偏保守）' };
const pp = (d) => {
  const v = Math.round(d * 1000) / 10;
  if (Math.abs(v) < 0.05) return '±0';
  return `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
};

/** What a pinned or current plan looks like in one column. */
export function planSnapshot(vm) {
  return {
    retireAge: vm.inputs.retireAge,
    planEndAge: vm.inputs.planEndAge,
    currentAge: vm.inputs.currentAge,
    savings: vm.inputs.savings,
    monthlySave: vm.inputs.monthlySave,
    required: vm.snapshot.required ?? null,
    spending: vm.inputs.spending,
    returnMode: vm.inputs.returnMode,
    successRate: vm.snapshot.successRate,
    maxSpending: vm.snapshot.maxSpending,
    medianRuinAge: vm.snapshot.medianRuinAge,
    inputs: vm.inputs,
    money: vm.money, // a pin keeps its own currency, even after switching datasets
  };
}

/** One-click variants: success rate at current spending and the new monthly ceiling. */
export function presentWhatIfs(rows, { base, money, target, inputs = null }) {
  const goal = Math.round(target * 100);
  const saving = inputs && inputs.currentAge < inputs.retireAge;
  return {
    heading: `換個做法，成功率和每月上限會怎麼變？（按一下就套用）`,
    note: rows.some((r) => r.id === 'later')
      ? saving
        ? `「晚 5 年退休」會多存 5 年（每月 ${money(inputs.monthlySave ?? 0)}）、多 5 年複利，退休後要撐的年數也少 5 年。`
        : '「晚 5 年退休」：目前年齡等於退休年齡，沒有存錢期，退休時資產維持不變。'
      : '',
    items: rows.map((r) => ({
      id: r.id,
      label: r.label,
      patch: r.patch,
      rate: `成功率 ${pct(r.successRate)}（${pp(r.successRate - base.successRate)} 個百分點）`,
      max: `想有 ${goal}% 把握，每月最多花 ${money(r.maxSpending / 12)}`,
      tone: r.successRate >= target ? 'goal' : null,
    })),
  };
}

/** Pinned plans side by side with the current one. */
export function presentPins(pins, current, money) {
  const cols = [...pins.map((p, i) => ({ ...p, name: `方案 ${String.fromCharCode(65 + i)}` })), { ...current, name: '目前' }];
  const ruin = (a) => (a === null || a === undefined ? '—' : `${Number.isInteger(a) ? a : a.toFixed(1)} 歲`);
  const fmt = (c, v) => (c.money ?? money)(v);
  const best = Math.max(...cols.map((c) => c.successRate));
  const unique = cols.filter((c) => c.successRate === best).length === 1;
  return {
    headers: cols.map((c) => c.name),
    rows: [
      { label: '退休年齡', cells: cols.map((c) => `${c.retireAge} 歲（規劃到 ${c.planEndAge} 歲）`) },
      { label: '目前年齡／資產', cells: cols.map((c) => `${c.currentAge ?? c.retireAge} 歲／${fmt(c, c.savings)}`) },
      { label: '每月存', cells: cols.map((c) => ((c.currentAge ?? c.retireAge) < c.retireAge ? fmt(c, c.monthlySave ?? 0) : '—')) },
      { label: '每月要存（達到目標）', cells: cols.map((c) => (c.required === null || c.required === undefined ? '—' : fmt(c, c.required))) },
      { label: '每月基本支出', cells: cols.map((c) => fmt(c, c.spending / 12)) },
      { label: '未來報酬估法', cells: cols.map((c) => MODE[c.returnMode] ?? c.returnMode) },
      { label: '成功率', cells: cols.map((c) => `${pct(c.successRate)}${c.successRate === best && unique ? '（最高）' : ''}`), strong: true },
      { label: '每月最多可花', cells: cols.map((c) => fmt(c, c.maxSpending / 12)) },
      { label: '耗盡年齡中位數', cells: cols.map((c) => ruin(c.medianRuinAge)) },
    ],
  };
}

/** V8: retirement age × monthly spending → success rate. */
export function feasibilityVM(grid, { target, money, currency = 'TWD' }) {
  const { ages, spendings, cells, current } = grid;
  const at = (a, s) => cells.find((c) => c.retireAge === a && c.spending === s)?.successRate;
  // for each age, the highest spending on the grid that still meets the target
  const frontier = ages.map((a) => {
    const ok = spendings.filter((s) => at(a, s) >= target);
    return { retireAge: a, spending: ok.length ? Math.max(...ok) : null };
  });
  const here = frontier.find((f) => f.retireAge === current.retireAge);
  const goal = Math.round(target * 100);
  let conclusion;
  if (!here || here.spending === null) {
    const first = frontier.find((f) => f.spending !== null);
    conclusion = first
      ? `照這張圖，${current.retireAge} 歲退休時每月花 ${money(spendings[0] / 12)} 也達不到 ${goal}%；要到 ${first.retireAge} 歲退休、每月 ${money(first.spending / 12)} 以內才達到。`
      : `圖上的組合都達不到 ${goal}% 的目標。`;
  } else {
    conclusion = `${current.retireAge} 歲退休時，每月 ${money(here.spending / 12)} 以內的格子都達到 ${goal}%（格子間距約 ${money((spendings[1] - spendings[0]) / 12)}）。`;
  }
  const monthlyStep = spendings.length > 1 ? (spendings[1] - spendings[0]) / 12 : spendings[0] / 12;
  const tick = compactMoneyForStep(currency, monthlyStep);
  return {
    ages,
    spendings,
    spendLabels: spendings.map((s) => tick(s / 12)),
    cells,
    current,
    target,
    levels: [0.85, 0.9, 0.95, 0.99],
    conclusion,
    assumption:
      grid.saving !== null && grid.saving !== undefined
        ? `每晚一年退休，就多存一年（每月 ${money(grid.saving)}）、多一年複利；最早只能從今天退休。`
        : '目前年齡等於退休年齡（沒有存錢期），退休時資產維持左側的數字，所以退休年齡這一軸只改變要撐的年數與年金。',
  };
}

/** V9: which assumptions move the success rate most. */
export function tornadoVM(sens) {
  const top = sens.factors[0];
  const ctrl = sens.factors.find((f) => f.controllable);
  const span = (f) => `${Math.round(f.span * 1000) / 10} 個百分點`;
  const conclusion = top
    ? `影響最大的是「${top.label}」（上下差 ${span(top)}）${top.controllable ? '，這是你能決定的' : ''}。`
      + (ctrl && ctrl !== top ? `你能決定的項目中，影響最大的是「${ctrl.label}」（${span(ctrl)}）。` : '')
    : '';
  return {
    base: sens.base,
    factors: sens.factors.map((f) => ({ ...f, lowText: `${f.low.label}：${pct(f.low.rate)}`, highText: `${f.high.label}：${pct(f.high.rate)}` })),
    conclusion,
  };
}

/** V10: same returns, different order. */
export function experimentVM(exps, { money, compact = money }) {
  if (!exps) return null;
  const describe = (e) => {
    const end = (o) => (o.withWithdrawals.ruinAge !== null ? `${o.withWithdrawals.ruinAge} 歲用完` : `剩 ${compact(o.withWithdrawals.end)}`);
    const orig = e.orders[0];
    const first = e.orders.find((o) => o.id === 'worstFirst');
    const last = e.orders.find((o) => o.id === 'worstLast');
    return `從 ${e.retireAge} 歲存款 ${compact(e.savings)} 出發，跑同一段 ${e.years} 年報酬（年化 ${pct(e.annualized)}）：最差一年放第 1 年，${first.withWithdrawals.ruinAge !== null ? `${first.withWithdrawals.ruinAge} 歲就用完錢` : `最後剩 ${compact(first.withWithdrawals.end)}`}；放最後一年，${end(last)}（原本順序：${end(orig)}）。不提領時，四種順序最後都是 ${compact(orig.noWithdrawals.end)}。`;
  };
  const byStart = new Map([...exps.byStart].map(([k, e]) => [k, { ...e, text: describe(e) }]));
  return { startYears: exps.startYears, defaultStart: exps.defaultStart, byStart };
}
