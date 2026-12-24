/**
 * Presenters that turn use-case reports into chart-ready view models.
 * No D3 and no DOM here: views receive plain arrays and labels.
 */

const startOf = (report) => report.startAge ?? report.plan.retireAge;

export function fanChartVM(report, { checkAge, uplift = null, money, display = 'real', milestones = null }) {
  return {
    bands: report.bands,
    startAge: startOf(report),
    endAge: startOf(report) + report.plan.years,
    retireAge: report.plan.retireAge,
    accumulating: !!report.accumulating,
    milestones,
    checkAge,
    incomeAge: report.incomeAge,
    uplift, // [{age, pct}] | null — old-age spending uplift tiers
    paths: report.paths.map((p, i) => ({ id: i, startYear: p.startYear, values: p[display], ruinAge: p.ruinAge })),
    money,
    display,
    // reference balance: the retirement-day median when the plan saves first
    savings: report.basis ?? report.plan.savings,
    // reference levels for the downside view: years of withdrawals left
    firstWithdrawal: report.firstWithdrawal ?? report.plan.spending,
  };
}

/**
 * Neutral name for one path. Historical cycles used to be named by their
 * calendar retirement year ("1977 年退休"), which testers read as a year
 * they should retire in; every chart now names a path by number only.
 */
export function pathLabel(pathIndex) {
  return `路徑 #${pathIndex + 1}`;
}

/** Tail paths are sorted worst first, so they are named by rank. */
export function tailRankLabel(rank) {
  return rank === 0 ? '最差情況' : `第 ${rank + 1} 差的情況`;
}

/** V2 tail lens: V1's bands as background plus every tail path drawn individually. */
export function tailLensVM(report, { display = 'real', money } = {}) {
  const tail = report.tail.map((t, rank) => ({
    ...t,
    values: report.paths[t.pathIndex][display],
    label: tailRankLabel(rank),
  }));
  const w = tail[0];
  return {
    bands: report.bands,
    startAge: startOf(report),
    endAge: startOf(report) + report.plan.years,
    tail,
    worst: w
      ? { pathIndex: w.pathIndex, label: w.label, ruinAge: w.ruinAge, firstDecadeReturn: report.worstFirstDecadeReturn }
      : null,
    pathCount: report.pathCount,
    failedCount: report.failures.length,
    money,
  };
}

/**
 * What V2 shows for the one selected path. The lens plots only the worst
 * paths, so a path picked elsewhere (V1 percentile click, V3 rug, V6 dot)
 * is often not among them; it is then drawn as an extra line so the
 * linked selection always gives visible feedback in V2.
 * @returns {null | {pathIndex:number, inTail:boolean, values:number[], ruinAge:number|null, label:string}}
 */
export function tailLensSelection(tailVM, fanPaths, pathIndex) {
  if (pathIndex === null || pathIndex === undefined || !tailVM) return null;
  const rank = tailVM.tail.findIndex((p) => p.pathIndex === pathIndex);
  const fate = (ruinAge) => (ruinAge !== null && ruinAge !== undefined ? `${ruinAge} 歲耗盡` : '撐過全期');
  if (rank >= 0) {
    const t = tailVM.tail[rank];
    return {
      pathIndex,
      inTail: true,
      values: t.values,
      ruinAge: t.ruinAge ?? null,
      label: `${pathLabel(pathIndex)}＝${t.label}（${fate(t.ruinAge)}）`,
    };
  }
  const p = fanPaths?.[pathIndex];
  if (!p) return null;
  return {
    pathIndex,
    inTail: false,
    values: p.values,
    ruinAge: p.ruinAge ?? null,
    label: `${pathLabel(pathIndex)}（${fate(p.ruinAge)}）不在最差 ${tailVM.tail.length} 條內，另外畫出`,
  };
}

export function failureCurveVM(report, { target, checkAge, source, sentence, longevity = null }) {
  return {
    longevity, // {curve:[{age, share, alive}], outliveShare, age5, sex} | null
    failures: report.failures.map((f) => ({ ...f, label: pathLabel(f.pathIndex) })),
    earliestRuinAge: report.earliestRuinAge,
    medianRuinAge: report.medianRuinAge,
    pathCount: report.pathCount,
    sourceLabel: source !== 'historical' ? '模擬路徑' : '歷史循環',
    sentence,
    points: report.failureCurve,
    threshold: 1 - target,
    checkAge: checkAge ?? startOf(report) + report.plan.years,
    startAge: report.plan.retireAge,
    endAge: startOf(report) + report.plan.years,
    incomeAge: report.incomeAge,
  };
}

export function withdrawalCurveVM(points, { target, currentRate, maxWithdrawal, noIncomePoints, basisLabel = '退休時資產' }) {
  return { points, target, currentRate, maxRate: maxWithdrawal.rate, maxSpending: maxWithdrawal.spending, noIncomePoints, basisLabel };
}

/**
 * V5 view model. The conclusion follows Vlaev et al. (2009)'s min–average–max
 * framing (deck v3, slide 7): 較差（P5）／中位／較好（P95） for the baseline and
 * for the scenario with the lowest success rate. Returned as segments so the
 * view can bold the numbers.
 */
export function scenarioVM(rows, { fmt = (v) => String(Math.round(v)) } = {}) {
  return { rows, groups: scenarioGroups(rows), conclusion: scenarioConclusion(rows, fmt) };
}

const SCENARIO_GROUP = {
  boom: 'param',
  highvol: 'param',
  upliftEarly: 'spending',
  medInflation: 'spending',
};
const GROUP_LABEL = {
  history: '歷史事件重演（假設退休第 1 年就遇到）',
  param: '市場參數改變',
  spending: '老年支出（醫療與長照）',
};

/**
 * V5 rows grouped by kind (historical events, market parameters, spending)
 * and, inside a group, sorted by how much they lower the success rate, so the
 * chart answers "what does my plan fear most?". Each row carries its change in
 * percentage points against the baseline. Events of different kinds are not
 * equally likely, which is why they are not mixed in one ranking.
 */
export function scenarioGroups(rows) {
  const base = rows.find((r) => r.id === 'normal') ?? rows[0];
  if (!base) return [];
  const withDelta = (r) => ({ ...r, deltaPp: Math.round((r.successRate - base.successRate) * 1000) / 10 });
  const out = [{ id: 'base', label: null, rows: [withDelta(base)] }];
  for (const g of ['history', 'param', 'spending']) {
    const list = rows
      .filter((r) => r !== base && (SCENARIO_GROUP[r.id] ?? 'history') === g)
      .map(withDelta)
      .sort((a, b) => a.successRate - b.successRate);
    if (list.length) out.push({ id: g, label: GROUP_LABEL[g], rows: list });
  }
  return out;
}

export function scenarioConclusion(rows, fmt) {
  if (!rows.length) return [];
  const three = (t) => [
    { text: '較差（P5）' }, { text: fmt(t.p5), strong: true },
    { text: '／中位 ' }, { text: fmt(t.p50), strong: true },
    { text: '／較好（P95）' }, { text: fmt(t.p95), strong: true },
  ];
  const base = rows.find((r) => r.id === 'normal') ?? rows[0];
  const segs = [{ text: `${base.label}情況下的期末資產：` }, ...three(base.terminal), { text: '。' }];
  const worst = rows.filter((r) => r !== base).reduce((a, b) => (!a || b.successRate < a.successRate ? b : a), null);
  if (worst && worst.successRate < base.successRate) {
    segs.push(
      { text: `最差的情境「${worst.label}」：` },
      ...three(worst.terminal),
      { text: `，成功率 ${Math.round(worst.successRate * 100)}%。` },
    );
  }
  return segs;
}

export function sequenceRiskVM(report) {
  const points = report.paths.map((p, i) => ({
    id: i,
    startYear: p.startYear === null || p.startYear === undefined ? p.startYear : p.startYear + (report.retireIndex ?? 0),
    earlyReturn: p.earlyReturn,
    terminal: p.real[p.real.length - 1],
    ruined: p.ruinAge !== null,
  }));
  return { points, stats: sequenceStats(points) };
}

/**
 * Data behind V6's sentences, so no caption claims more than the data shows:
 * share ruined in the worst and best quarter of first-decade returns, and how
 * many of the ruined paths had a negative first decade.
 */
export function sequenceStats(points) {
  if (!points.length) return { worstQuarterRuined: 0, bestQuarterRuined: 0, ruined: 0, ruinedWithNegativeStart: 0, quarter: 0 };
  const sorted = [...points].sort((a, b) => a.earlyReturn - b.earlyReturn);
  const q = Math.max(1, Math.floor(sorted.length / 4));
  const share = (arr) => arr.filter((p) => p.ruined).length / arr.length;
  const ruined = points.filter((p) => p.ruined);
  return {
    quarter: q,
    worstQuarterRuined: share(sorted.slice(0, q)),
    bestQuarterRuined: share(sorted.slice(-q)),
    ruined: ruined.length,
    ruinedWithNegativeStart: ruined.filter((p) => p.earlyReturn < 0).length,
  };
}

const SOURCE_LABELS = { li: '勞保年金', np: '國保年金', lp: '勞退月退', other: '其他退休收入' };

/**
 * V7 cash flows by age: what the year needs (spending, uplift, premiums) and
 * which income covers it; the rest is withdrawn from the portfolio.
 */
export function cashflowVM(table, { money, compact, flex = null }) {
  const sources = table.sources.map((id) => ({ id, label: table.labels?.[id] ?? SOURCE_LABELS[id] ?? id, own: id.startsWith('ev') }));
  const at = (age) => table.rows.find((r) => r.age === age);
  const first = table.rows[0];
  const peak = table.rows.reduce((a, b) => (b.withdrawal > a.withdrawal ? b : a), first);
  return { rows: table.rows, sources, money, compact, first, peak, at, flex: flexVM(flex) };
}

/** V7 flexible-spending layer: how often each age is spent on reduced spending, and how much less. */
function flexVM(f) {
  if (!f) return null;
  const busiest = f.byAge.reduce((a, b) => (b.share > a.share ? b : a), f.byAge[0]);
  return {
    cutAmount: f.cutAmount,
    cutPct: Math.round(f.cut * 100),
    cutShare: f.cutShare,
    byAge: f.byAge,
    lastCutAge: f.lastCutAge,
    busiest: busiest && busiest.share > 0 ? busiest : null,
  };
}

