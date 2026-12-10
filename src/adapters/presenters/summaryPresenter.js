import { pct } from './format.js';
import { RISK_PROFILES, allowedFailuresPer100 } from '../../domain/riskProfiles.js';

/**
 * Presenter for V0: turns a simulation report and the max-withdrawal answer
 * into the headline sentences. Returns segments so the view can bold the
 * key numbers without parsing strings.
 * @returns {{lines: Array<Array<{text:string, strong?:boolean, tone?:'ruin'|'goal'}>>, caveat:string}}
 */
export function presentSummary({ report, maxWithdrawal, inputs, dataset, money, ltcBaseline }) {
  const endAge = report.plan.retireAge + report.plan.years;
  const checkAge = inputs.checkAge ?? endAge;
  const failed = 1 - report.successRate;
  const profile = Object.values(RISK_PROFILES).find((p) => p.target === inputs.target);
  const goalLabel = profile ? `${profile.label}（成功率 ≥ ${pct(inputs.target, 0)}）` : `成功率 ≥ ${pct(inputs.target, 0)}`;

  const lines = [];
  const first = [
    { text: `${report.plan.years} 年內 ` },
    { text: pct(failed), strong: true },
    { text: ` 的${inputs.source === 'mc' ? '模擬' : '歷史循環'}資金耗盡` },
  ];
  if (report.earliestRuinAge !== null) {
    first.push({ text: '，最早在 ' }, { text: `${report.earliestRuinAge} 歲`, strong: true, tone: 'ruin' });
  }
  if (checkAge !== endAge) {
    first.push({ text: `；${checkAge} 歲前耗盡的比例是 ` }, { text: pct(report.failureBeforeCheckAge), strong: true });
  }
  first.push({ text: '。' });
  lines.push(first);

  lines.push([
    { text: `要達到${goalLabel}，每年最多可花 ` },
    { text: money(maxWithdrawal.spending), strong: true, tone: 'goal' },
    { text: `（提領率 ${pct(maxWithdrawal.rate, 2)}）。` },
  ]);

  if (report.failedBeforeIncomeShare !== null) {
    lines.push([
      { text: '耗盡的模擬中，' },
      { text: pct(report.failedBeforeIncomeShare, 0), strong: true },
      { text: ` 發生在 ${report.incomeAge} 歲開始領年金之前。` },
    ]);
  }
  if (ltcBaseline !== undefined) {
    lines.push([
      { text: '加入長照支出後，成功率從 ' },
      { text: pct(ltcBaseline), strong: true },
      { text: ' 降到 ' },
      { text: pct(report.successRate), strong: true },
      { text: '。' },
    ]);
  }

  const n = report.pathCount;
  const caveat =
    inputs.source === 'mc'
      ? `Monte Carlo：從 ${dataset.firstYear}–${dataset.lastYear} 年資料以 ${inputs.blockLength} 年區塊重抽 ${n} 條路徑（固定亂數種子）。100 種情境中，${profile?.label ?? '目標'}最多容許 ${allowedFailuresPer100(inputs.target)} 種用完錢。`
      : `歷史循環：${n} 個彼此高度重疊的 ${report.plan.years} 年區段（${dataset.firstYear}–${dataset.lastYear}），真正獨立的只有約 ${Math.max(1, Math.floor(dataset.years.length / report.plan.years))} 段，結果不是未來預測。`;
  const twNote =
    dataset.id === 'tw'
      ? ` 台灣資料：2003 年前沒有官方報酬指數，股利以 2003 年後平均（每年約 ${((dataset.assumedDividendYield ?? 0) * 100).toFixed(1)}%）補上；1995 年前債券以一年期存款利率代替。`
      : '';
  return { lines, caveat: caveat + twNote };
}
