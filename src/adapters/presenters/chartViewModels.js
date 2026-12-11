/**
 * Presenters that turn use-case reports into chart-ready view models.
 * No D3 and no DOM here: views receive plain arrays and labels.
 */

export function fanChartVM(report, { checkAge, ltc, money, display = 'real' }) {
  return {
    bands: report.bands,
    startAge: report.plan.retireAge,
    endAge: report.plan.retireAge + report.plan.years,
    checkAge,
    incomeAge: report.incomeAge,
    ltc, // {startAge, endAge} | null
    paths: report.paths.map((p, i) => ({ id: i, startYear: p.startYear, values: p[display], ruinAge: p.ruinAge })),
    money,
  };
}

/** "1966 年退休" for historical cycles, "路徑 #12" for Monte Carlo paths. */
export function pathLabel(startYear, pathIndex) {
  return startYear === null || startYear === undefined ? `路徑 #${pathIndex + 1}` : `${startYear} 年退休`;
}

/** V2 tail lens: V1's bands as background plus every tail path drawn individually. */
export function tailLensVM(report, { display = 'real', money } = {}) {
  const tail = report.tail.map((t) => ({
    ...t,
    values: report.paths[t.pathIndex][display],
    label: pathLabel(t.startYear, t.pathIndex),
  }));
  const w = tail[0];
  return {
    bands: report.bands,
    startAge: report.plan.retireAge,
    endAge: report.plan.retireAge + report.plan.years,
    tail,
    worst: w
      ? { pathIndex: w.pathIndex, label: w.label, ruinAge: w.ruinAge, firstDecadeReturn: report.worstFirstDecadeReturn }
      : null,
    pathCount: report.pathCount,
    failedCount: report.failures.length,
    money,
  };
}

export function failureCurveVM(report, { target, checkAge, source, sentence }) {
  return {
    failures: report.failures.map((f) => ({ ...f, label: pathLabel(f.startYear, f.pathIndex) })),
    earliestRuinAge: report.earliestRuinAge,
    medianRuinAge: report.medianRuinAge,
    pathCount: report.pathCount,
    sourceLabel: source === 'mc' ? '模擬路徑' : '歷史循環',
    sentence,
    points: report.failureCurve,
    threshold: 1 - target,
    checkAge: checkAge ?? report.plan.retireAge + report.plan.years,
    startAge: report.plan.retireAge,
    endAge: report.plan.retireAge + report.plan.years,
    incomeAge: report.incomeAge,
  };
}

export function withdrawalCurveVM(points, { target, currentRate, maxWithdrawal, noIncomePoints }) {
  return { points, target, currentRate, maxRate: maxWithdrawal.rate, maxSpending: maxWithdrawal.spending, noIncomePoints };
}

export function scenarioVM(rows) {
  return { rows };
}

export function sequenceRiskVM(report) {
  return {
    points: report.paths.map((p, i) => ({
      id: i,
      startYear: p.startYear,
      earlyReturn: p.earlyReturn,
      terminal: p.real[p.real.length - 1],
      ruined: p.ruinAge !== null,
    })),
  };
}
