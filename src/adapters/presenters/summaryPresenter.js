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
  if (failed === 0) return `${n} 個${unit}都撐過退休後的 ${report.plan.years - (report.retireIndex ?? 0)} 年。`;
  const median = Number.isInteger(report.medianRuinAge) ? report.medianRuinAge : report.medianRuinAge.toFixed(1);
  return `${n} 個${unit}中，${failed.toLocaleString('en-US')} 個在退休期間耗盡（${pct(failed / report.pathCount)}），最早 ${report.earliestRuinAge} 歲、中位 ${median} 歲。`;
}

const MODE_LABEL = { historical: '歷史報酬', forward: '前瞻報酬' };

/**
 * Historical and forward-looking returns side by side (review: anchoring).
 * The same plan under the two return assumptions can allow very different
 * spending, so neither number is shown alone above the other.
 * @param {{mode:string, maxW:object, report:object}} a  the assumption the charts use
 * @param {{mode:string, maxW:object, report:object}} b  the other one
 */
export function presentComparison({ current, other, inputs, money, goalLabel }) {
  const cols = [current, other].sort((x, y) => (x.mode === 'historical' ? -1 : 1) - (y.mode === 'historical' ? -1 : 1));
  const endAge = inputs.planEndAge ?? inputs.retireAge + current.report.plan.years;
  const saving = cols.every((c) => c.required);
  const monthlyNow = inputs.spending / 12;
  const gap = (c) => {
    const d = c.maxW.spending / 12 - monthlyNow;
    if (Math.abs(d) < 1) return '剛好';
    return d > 0 ? `可多花 ${money(d)}` : `少 ${money(-d)}`;
  };
  const median = (r) => (r.medianRuinAge === null || r.medianRuinAge === undefined || Number.isNaN(r.medianRuinAge)
    ? '沒有耗盡'
    : `${Number.isInteger(r.medianRuinAge) ? r.medianRuinAge : r.medianRuinAge.toFixed(1)} 歲`);
  const saveRow = saving
    ? [{
        label: `要達到${goalLabel}，從現在起每月要存`,
        cells: cols.map((c) => ({
          text: c.required.reachable ? money(c.required.monthly) : '存再多也不夠',
          sub: c.required.reachable ? (c.required.monthly <= (inputs.monthlySave ?? 0) ? `目前每月 ${money(inputs.monthlySave ?? 0)}：足夠` : `目前每月 ${money(inputs.monthlySave ?? 0)}：差 ${money(c.required.monthly - (inputs.monthlySave ?? 0))}`) : null,
          tone: 'goal',
          strong: true,
        })),
      }]
    : [];
  return {
    headers: cols.map((c) => ({ label: MODE_LABEL[c.mode], active: c === current })),
    rows: [
      ...saveRow,
      { label: saving ? `照目前每月存 ${money(inputs.monthlySave ?? 0)}，退休後每月最多可花` : `要達到${goalLabel}，每月最多可花`, cells: cols.map((c) => ({ text: money(c.maxW.spending / 12), sub: `每年 ${money(c.maxW.spending)}`, tone: saving ? null : 'goal', strong: !saving })) },
      { label: `和目前每月 ${money(monthlyNow)} 相比`, cells: cols.map((c) => ({ text: gap(c), tone: c.maxW.spending >= inputs.spending ? null : 'ruin' })) },
      { label: `照目前支出，錢撐到 ${endAge} 歲的比例`, cells: cols.map((c) => ({ text: pct(c.report.successRate), tone: c.report.successRate >= inputs.target ? null : 'ruin' })) },
      { label: '用完錢的情況，耗盡年齡中位數', cells: cols.map((c) => ({ text: median(c.report) })) },
    ],
    conclusion: saving ? savingConclusion(cols, inputs, money) : comparisonConclusion(cols, inputs, money),
  };
}

/** V0 lead with saving years: the monthly saving under both return assumptions, and whether the current one is enough. */
function savingConclusion(cols, inputs, money) {
  const goal = pct(inputs.target, 0);
  const now = inputs.monthlySave ?? 0;
  const head = `要在 ${inputs.retireAge} 歲退休、退休後每月花 ${money(inputs.spending / 12)} 撐到 ${inputs.planEndAge} 歲（成功率 ≥ ${goal}）`;
  const ok = cols.map((c) => c.required.reachable && c.required.monthly <= now);
  const amounts = cols.map((c) => `${MODE_LABEL[c.mode]} ${c.required.reachable ? money(c.required.monthly) : '存再多也不夠'}`).join('、');
  if (ok.every(Boolean)) return `${head}，從現在起每月要存：${amounts}。你目前每月存 ${money(now)}，兩種報酬假設下都夠。`;
  if (!ok.some(Boolean)) return `${head}，從現在起每月要存：${amounts}。你目前每月存 ${money(now)}，兩種假設下都不夠，見下方「存錢計畫」怎麼補。`;
  const bad = cols[ok.indexOf(false)];
  return `${head}，從現在起每月要存：${amounts}。你目前每月存 ${money(now)}，用${MODE_LABEL[bad.mode]}還不夠。兩種假設差很多，別只看比較樂觀的那一個。`;
}

function comparisonConclusion(cols, inputs, money) {
  const goal = pct(inputs.target, 0);
  const now = `目前每月支出 ${money(inputs.spending / 12)}`;
  const ok = cols.map((c) => c.report.successRate >= inputs.target);
  if (ok.every(Boolean)) return `${now}，在兩種報酬假設下都達到 ${goal} 的目標。`;
  if (!ok.some(Boolean)) {
    return `${now}，在兩種報酬假設下都沒有達到 ${goal} 的目標。結果對長期報酬很敏感，可以用下方的按鈕比較晚退休、少花一點或增加退休收入的效果。`;
  }
  const good = cols[ok.indexOf(true)];
  const bad = cols[ok.indexOf(false)];
  return `${now}，用${MODE_LABEL[good.mode]}達到 ${goal} 的目標，用${MODE_LABEL[bad.mode]}只有 ${pct(bad.report.successRate, 0)}。兩種假設差很多，別只看比較樂觀的那一個。`;
}

/** Annualized real stock return over the whole dataset. */
export function realStockCagr(dataset) {
  let g = 1;
  for (const m of dataset.years) g *= (1 + m.stock) / (1 + m.inflation);
  return g ** (1 / dataset.years.length) - 1;
}

/**
 * One sentence that explains the gap between the two columns, shown as the
 * label of the folded notes, e.g. 「台股 1975–2025 年實質年化約 11.5%，前瞻假設只用 5%。」
 */
export function whyTheyDiffer(dataset, inputs) {
  const hist = realStockCagr(dataset);
  const what = dataset.id === 'tw' ? '台股' : '美股';
  const era = dataset.id === 'tw' ? '，包含 1980 年代的高成長與泡沫' : '';
  return `為什麼兩欄差這麼多？${what} ${dataset.firstYear}–${dataset.lastYear} 年的股票實質年化報酬約 ${(hist * 100).toFixed(1)}%${era}；前瞻假設只用 ${inputs.fwdStockPct}%。`;
}

/** Model-uncertainty note: resampled paths are not independent histories. */
function independentNote(dataset, years, n) {
  const total = dataset.years.length;
  const windows = Math.max(0, total - years + 1);
  return ` 資料只有 ${total} 年，完整的 ${years} 年歷史區段只有 ${windows} 段且彼此高度重疊，所以 ${n.toLocaleString('en-US')} 條路徑不等於 ${n.toLocaleString('en-US')} 段獨立的歷史；成功率的誤差區間只反映抽樣誤差，不含報酬假設與抽樣方法的不確定。`;
}

export function presentSummary({ report, maxWithdrawal, inputs, dataset, money, otherMaxW = null, otherReport = null, flexAlt = null, required = null, otherRequired = null }) {
  const startAge = report.startAge ?? report.plan.retireAge;
  const endAge = startAge + report.plan.years;
  const accumulating = !!report.accumulating;
  const basis = report.basis ?? inputs.savings;
  const basisText = accumulating ? `${inputs.retireAge} 歲退休時資產的中位數 ${money(basis)}` : '退休時資產';
  const checkAge = inputs.checkAge ?? endAge;
  const failed = 1 - report.successRate;
  const profile = Object.values(RISK_PROFILES).find((p) => p.target === inputs.target);
  const goalLabel = profile ? `${profile.label}（成功率 ≥ ${pct(inputs.target, 0)}）` : `成功率 ≥ ${pct(inputs.target, 0)}`;

  const compare = otherMaxW && otherReport
    ? presentComparison({
        current: { mode: inputs.returnMode === 'forward' ? 'forward' : 'historical', maxW: maxWithdrawal, report, required },
        other: { mode: inputs.returnMode === 'forward' ? 'historical' : 'forward', maxW: otherMaxW, report: otherReport, required: otherRequired },
        inputs,
        money,
        goalLabel,
      })
    : null;

  const lines = [];
  // Goal first (deck v3, principle 1). With the comparison table the goal answer is its first row.
  if (!compare && required) {
    lines.push([
      { text: `要達到${goalLabel}，從現在起每月要存 ` },
      { text: required.reachable ? money(required.monthly) : '（存再多也不夠）', strong: true, tone: 'goal' },
      { text: `；你目前每月存 ${money(inputs.monthlySave ?? 0)}。` },
    ]);
  }
  if (accumulating) {
    const rb = report.retireBalance;
    lines.push([
      { text: `照目前每月存 ${money(inputs.monthlySave ?? 0)}，${inputs.retireAge} 歲退休時資產中位數 ` },
      { text: money(rb.p50), strong: true },
      { text: `，較差的 10% 低於 ${money(rb.p10)}。` },
    ]);
  }
  if (!compare) {
    lines.push([
      { text: `要達到${goalLabel}，每年最多可花 ` },
      { text: money(maxWithdrawal.spending), strong: true, tone: 'goal' },
      { text: `（基本支出率 ${pct(maxWithdrawal.rate, 2)}${accumulating ? '，以退休時資產中位數計' : ''}）。` },
    ]);
  }
  // base-spending rate vs what actually leaves the portfolio in year 1 (review: the two were mixed up)
  if (report.firstWithdrawal !== undefined && basis > 0) {
    const spendRate = inputs.spending / basis;
    const diff = Math.abs(report.firstWithdrawal - inputs.spending) >= 1;
    lines.push([
      { text: `基本支出率 ${pct(spendRate, 2)}（每年基本支出 ÷ ${basisText}）。` },
      ...(diff
        ? [
            { text: accumulating ? '退休第一年實際從資產提領 ' : '第一年實際從資產提領 ' },
            { text: `${money(report.firstWithdrawal)}（${pct(report.firstWithdrawalRate, 2)}）`, strong: true },
            { text: report.firstWithdrawal > inputs.spending ? '，因為還要付保費、稅或老年加成，再扣掉當年的年金。' : '，因為年金已經付掉一部分。' },
          ]
        : []),
    ]);
  }

  // then the current setting, in natural-frequency wording (same as naturalFrequencySentence), with the key numbers emphasised
  const unit = inputs.source === 'mc' ? '模擬路徑' : '歷史循環';
  const nText = report.pathCount.toLocaleString('en-US');
  const failedCount = Math.round(failed * report.pathCount);
  const first =
    failedCount === 0
      ? [{ text: `以目前每年 ${money(inputs.spending)} 計算，${nText} 個${unit}都撐過退休後的 ${report.plan.years - (report.retireIndex ?? 0)} 年` }]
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
    const rule = `提領率比第一年高出 ${Math.round(F.trigger * 100)}% 的年份，少花 ${Math.round(F.cut * 100)}%`;
    const per100 = Math.round(F.cutShare * 100);
    lines.push(
      per100 === 0
        ? [{ text: `彈性支出（${rule}）：100 個你之中，沒有人需要少花。` }]
        : [
            { text: `彈性支出（${rule}）：100 個你之中，` },
            { text: `${per100} 個`, strong: true },
            { text: '在某些年份需要少花，通常從 ' },
            { text: `${F.medianFirstCutAge} 歲`, strong: true },
            { text: `開始，一共縮約 ${F.medianCutYears} 年；每縮一年少花 ${money(F.cutAmount)}（每月 ${money(F.cutAmount / 12)}），V7 畫出各年齡要少花的比例。` },
          ],
    );
  } else if (flexAlt) {
    lines.push([
      { text: `如果在提領率比第一年高出 ${inputs.flexRatePct}% 的年份少花 ${inputs.flexCutPct}%，成功率會從 ${pct(report.successRate, 0)} 變成 ` },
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
  const n = report.pathCount;
  const caveat =
    inputs.source === 'mc'
      ? `Monte Carlo：從 ${dataset.firstYear}–${dataset.lastYear} 年資料以 ${inputs.blockLength} 年區塊重抽 ${n} 條路徑（固定亂數種子）。100 種情境中，${profile?.label ?? '目標'}最多容許 ${allowedFailuresPer100(inputs.target)} 種用完錢。${independentNote(dataset, report.plan.years, n)}`
      : `歷史循環：${n} 個彼此高度重疊的 ${report.plan.years} 年區段（${dataset.firstYear}–${dataset.lastYear}），真正獨立的只有約 ${Math.max(1, Math.floor(dataset.years.length / report.plan.years))} 段，結果不是未來預測。`;
  const twNote =
    dataset.id === 'tw'
      ? ` 台灣資料：2003 年前沒有官方報酬指數，股利以 2003 年後平均（每年約 ${((dataset.assumedDividendYield ?? 0) * 100).toFixed(1)}%）補上；1995 年前債券以一年期存款利率代替。`
      : '';
  const fwdNote = ` 前瞻報酬（股 ${inputs.fwdStockPct}%、債 ${inputs.fwdBondPct}%、現金 ${inputs.fwdCashPct}%，實質）：保留每一年的漲跌形狀與股債相關性，只把各資產的長期平均實質報酬平移到這些數字。`;
  return { lines, compare, caveat: caveat + twNote + fwdNote, why: whyTheyDiffer(dataset, inputs), frequency: naturalFrequencySentence(report, inputs) };
}
