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

export function ruinDotsVM(report) {
  const failed = report.ruinDots.filter((d) => d.ruinAge !== null);
  return {
    dots: report.ruinDots,
    failedCount: failed.length,
    medianRuinAge: report.medianRuinAge,
    startAge: report.plan.retireAge,
    endAge: report.plan.retireAge + report.plan.years,
    perDot: 1 / report.ruinDots.length,
    perCycle: report.ruinDots.length === report.pathCount,
  };
}

export function failureCurveVM(report, { target, checkAge }) {
  return {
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
