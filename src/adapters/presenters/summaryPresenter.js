import { pct } from './format.js';
import { RISK_PROFILES, allowedFailuresPer100 } from '../../domain/riskProfiles.js';

/**
 * Presenter for V0: turns a simulation report and the max-withdrawal answer
 * into the headline sentences. Returns segments so the view can bold the
 * key numbers without parsing strings.
 * @returns {{lines: Array<Array<{text:string, strong?:boolean, tone?:'ruin'|'goal'}>>, caveat:string}}
 */
/**
 * Natural-frequency sentence shared by V3's hint and the summary, e.g.
 * 「126 個歷史循環中，4 個在退休期間耗盡（3.2%），最早 64 歲、中位 66 歲。」
 */
export function naturalFrequencySentence(report, inputs) {
  const unit = inputs.source === 'mc' ? '模擬路徑' : '歷史循環';
  const n = report.pathCount.toLocaleString('en-US');
  const failed = report.paths ? report.paths.filter((p) => p.ruinAge !== null).length : report.failures.length;
  if (failed === 0) return `${n} 個${unit}都撐過 ${report.plan.years} 年。`;
  const median = Number.isInteger(report.medianRuinAge) ? report.medianRuinAge : report.medianRuinAge.toFixed(1);
  return `${n} 個${unit}中，${failed.toLocaleString('en-US')} 個在退休期間耗盡（${pct(failed / report.pathCount)}），最早 ${report.earliestRuinAge} 歲、中位 ${median} 歲。`;
}

export function presentSummary({ report, maxWithdrawal, inputs, dataset, money, otherMaxW, flexAlt = null }) {
  const endAge = report.plan.retireAge + report.plan.years;
  const checkAge = inputs.checkAge ?? endAge;
  const failed = 1 - report.successRate;
  const profile = Object.values(RISK_PROFILES).find((p) => p.target === inputs.target);
  const goalLabel = profile ? `${profile.label}（成功率 ≥ ${pct(inputs.target, 0)}）` : `成功率 ≥ ${pct(inputs.target, 0)}`;

  const lines = [];
  // Goal first (deck v3, principle 1): answer "how much can I spend at my target success rate?"
  lines.push([
    { text: `要達到${goalLabel}，每年最多可花 ` },
    { text: money(maxWithdrawal.spending), strong: true, tone: 'goal' },
    { text: `（提領率 ${pct(maxWithdrawal.rate, 2)}）。` },
  ]);

  // then the current setting, in natural-frequency wording (same as naturalFrequencySentence), with the key numbers emphasised
  const unit = inputs.source === 'mc' ? '模擬路徑' : '歷史循環';
  const nText = report.pathCount.toLocaleString('en-US');
  const failedCount = Math.round(failed * report.pathCount);
  const first =
    failedCount === 0
      ? [{ text: `以目前每年 ${money(inputs.spending)} 計算，${nText} 個${unit}都撐過 ${report.plan.years} 年` }]
      : [
          { text: `以目前每年 ${money(inputs.spending)} 計算，${nText} 個${unit}中，` },
          { text: `${failedCount.toLocaleString('en-US')} 個`, strong: true },
          { text: `在退休期間耗盡（${pct(failed)}），最早 ` },
          { text: `${report.earliestRuinAge} 歲`, strong: true, tone: 'ruin' },
          { text: `、中位 ${Number.isInteger(report.medianRuinAge) ? report.medianRuinAge : report.medianRuinAge.toFixed(1)} 歲` },
        ];
  if (checkAge !== endAge) {
    first.push({ text: `；到 ${checkAge} 歲（含）已耗盡的比例是 ` }, { text: pct(report.failureByCheckAge), strong: true });
  }
  first.push({ text: '。' });
  lines.push(first);

  if (report.flex) {
    const F = report.flex;
    const rule = `資產跌破起始的 ${Math.round(F.trigger * 100)}% 時，那一年少花 ${Math.round(F.cut * 100)}%`;
    const per100 = Math.round(F.cutShare * 100);
    lines.push(
      per100 === 0
        ? [{ text: `彈性支出（${rule}）：100 個你之中，沒有人需要少花。` }]
        : [
            { text: `彈性支出（${rule}）：100 個你之中，` },
            { text: `${per100} 個`, strong: true },
            { text: '在某些年份需要少花，通常從 ' },
            { text: `${F.medianFirstCutAge} 歲`, strong: true },
            { text: `開始，一共縮約 ${F.medianCutYears} 年。` },
          ],
    );
  } else if (flexAlt) {
    lines.push([
      { text: `如果資產跌破起始的 ${inputs.flexTriggerPct}% 時那一年少花 ${inputs.flexCutPct}%，成功率會從 ${pct(report.successRate, 0)} 變成 ` },
      { text: pct(flexAlt.successRate, 0), strong: true },
      { text: '（可在左側「彈性支出」開啟）。' },
    ]);
  }
  if (report.failedBeforeIncomeShare) {
    lines.push([
      { text: '耗盡的模擬中，' },
      { text: pct(report.failedBeforeIncomeShare, 0), strong: true },
      { text: ` 發生在 ${report.incomeAge} 歲開始領年金之前。` },
    ]);
  }
  if (report.longevity) {
    const L = report.longevity;
    const who = L.sex === 'male' ? '男性' : '女性';
    lines.push([
      { text: `把「人還在不在」算進來（114 年生命表，${who}）：錢比人先走的機率是 ` },
      { text: pct(L.outliveShare), strong: true, tone: 'ruin' },
      { text: `。${report.plan.retireAge} 歲的${who}約 5% 會活到 ${L.age5} 歲。` },
    ]);
  }
  if (otherMaxW) {
    const fwd = `前瞻報酬（股 ${inputs.fwdStockPct}%、債 ${inputs.fwdBondPct}%、現金 ${inputs.fwdCashPct}%，實質）`;
    lines.push(
      inputs.returnMode === 'forward'
        ? [{ text: `目前用${fwd}。若照 ${dataset.firstYear}–${dataset.lastYear} 年的歷史報酬，最多可花 ` }, { text: money(otherMaxW.spending), strong: true }, { text: '。' }]
        : [{ text: `以上照 ${dataset.firstYear}–${dataset.lastYear} 年的歷史報酬算；若改用${fwd}，最多可花 ` }, { text: money(otherMaxW.spending), strong: true }, { text: '。' }],
    );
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
  const fwdNote =
    inputs.returnMode === 'forward'
      ? ` 前瞻報酬：保留每一年的漲跌形狀與股債相關性，只把各資產的長期平均實質報酬平移到你設定的數字。`
      : '';
  return { lines, caveat: caveat + twNote + fwdNote, frequency: naturalFrequencySentence(report, inputs) };
}
