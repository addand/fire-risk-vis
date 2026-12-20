import { pct } from './format.js';
import { RISK_PROFILES, allowedFailuresPer100 } from '../../domain/riskProfiles.js';
import { assetsFor } from '../../application/assets.js';
import { sourceLines, matchingPreset, US_BREAKEVEN_INFLATION } from '../../application/forwardAssumptions.js';

/**
 * Presenter for V0: turns simulation numbers into plain, everyday ELI5
 * Taiwanese Mandarin without heavy financial jargon.
 * Returns segments so the view can bold key numbers without parsing strings.
 */

/**
 * Plain natural-frequency sentence shared by V3 and V0, e.g.
 * 「模擬了 2,000 種市場劇本，其中 253 種（12.6%）半路就把錢花光，最早 62 歲、大多在 78 歲左右用完。」
 */
export function naturalFrequencySentence(report, inputs) {
  const unit = inputs.source !== 'historical' ? '市場劇本' : '歷史時期';
  const n = report.pathCount.toLocaleString('en-US');
  const retireYears = report.plan.years - (report.retireIndex ?? 0);
  const failed = report.paths ? report.paths.filter((p) => p.ruinAge !== null).length : report.failures.length;
  if (failed === 0) return `模擬了 ${n} 種${unit}，全部都順利撐完退休後的 ${retireYears} 年，完全沒斷糧。`;
  const median = Number.isInteger(report.medianRuinAge) ? report.medianRuinAge : report.medianRuinAge.toFixed(1);
  return `模擬了 ${n} 種${unit}，其中 ${failed.toLocaleString('en-US')} 種（${pct(failed / report.pathCount)}）半路就把錢花光，最早 ${report.earliestRuinAge} 歲、大多在 ${median} 歲左右用完。`;
}

const MODE_LABEL = { historical: '照過去 50 年（偏樂觀）', forward: '機構保守預估（偏保守）' };
const MODE_PLAIN = { historical: '過去 50 年歷史經驗', forward: '機構保守預估' };

function modeSub(mode, dataset, inputs) {
  if (mode === 'historical') {
    if (dataset?.id === 'tw' && dataset.years?.[0]?.usStock !== undefined) {
      const us = (realStockCagr(dataset, 'usStock') * 100).toFixed(1);
      const tw = (realStockCagr(dataset, 'twStock') * 100).toFixed(1);
      return `${dataset.firstYear}–${dataset.lastYear} 實績：台股 ~${tw}%・美股 ~${us}%（扣通膨）`;
    }
    return dataset ? `${dataset.firstYear}–${dataset.lastYear} 實際歷史漲跌` : '照過去歷史實際漲跌';
  }
  if (dataset?.id === 'tw' && dataset.years?.[0]?.usStock !== undefined) {
    return `美股 ${inputs.fwdUsStockPct}%・台股 ${inputs.fwdStockPct}%・美債 ${inputs.fwdBondPct}%（扣通膨）`;
  }
  return `股票 ${inputs.fwdStockPct}%・債券 ${inputs.fwdBondPct}%（扣通膨）`;
}

/**
 * Historical vs forward-looking returns side by side in plain language.
 */
export function presentComparison({ current, other, inputs, dataset = null, money, goalLabel }) {
  const cols = [current, other].sort((x, y) => (x.mode === 'historical' ? -1 : 1) - (y.mode === 'historical' ? -1 : 1));
  const endAge = inputs.planEndAge ?? inputs.retireAge + current.report.plan.years;
  const saving = cols.every((c) => c.required);
  const monthlyNow = inputs.spending / 12;
  const gap = (c) => {
    const d = c.maxW.spending / 12 - monthlyNow;
    if (Math.abs(d) < 1) return '剛剛好';
    return d > 0 ? `還能多花 ${money(d)}` : `少 ${money(-d)}`;
  };
  const median = (r) => (r.medianRuinAge === null || r.medianRuinAge === undefined || Number.isNaN(r.medianRuinAge)
    ? '都不會花光'
    : `約 ${Number.isInteger(r.medianRuinAge) ? r.medianRuinAge : r.medianRuinAge.toFixed(1)} 歲`);
  const saveRow = saving
    ? [{
        label: `想達成${goalLabel}，從現在起每月要存`,
        cells: cols.map((c) => ({
          text: c.required.reachable ? money(c.required.monthly) : '光靠存錢不夠',
          sub: c.required.reachable
            ? (c.required.monthly <= (inputs.monthlySave ?? 0)
              ? `現在月存 ${money(inputs.monthlySave ?? 0)}：已經夠了`
              : `現在月存 ${money(inputs.monthlySave ?? 0)}：還差 ${money(c.required.monthly - (inputs.monthlySave ?? 0))}`)
            : null,
          tone: 'goal',
          strong: true,
        })),
      }]
    : [];
  return {
    headers: cols.map((c) => ({
      mode: c.mode,
      label: MODE_LABEL[c.mode],
      sub: modeSub(c.mode, dataset, inputs),
      active: c === current,
    })),
    rows: [
      ...saveRow,
      {
        label: saving ? `照現在月存 ${money(inputs.monthlySave ?? 0)}，退休後每月最多花` : `想達成${goalLabel}，退休後每月最多花`,
        cells: cols.map((c) => ({
          text: money(c.maxW.spending / 12),
          sub: `一年約 ${money(c.maxW.spending)}`,
          tone: saving ? null : 'goal',
          strong: !saving,
        })),
      },
      {
        label: `跟你預計每月花 ${money(monthlyNow)} 相比`,
        cells: cols.map((c) => ({ text: gap(c), tone: c.maxW.spending >= inputs.spending ? null : 'ruin' })),
      },
      {
        label: `照現在計畫，錢撐到 ${endAge} 歲的機率`,
        cells: cols.map((c) => ({ text: pct(c.report.successRate), tone: c.report.successRate >= inputs.target ? null : 'ruin' })),
      },
      {
        label: '如果不幸花光，大多發生在幾歲',
        cells: cols.map((c) => ({ text: median(c.report) })),
      },
    ],
    conclusion: saving ? savingConclusion(cols, inputs, money) : comparisonConclusion(cols, inputs, money),
  };
}

/** Plain ELI5 lead when the user still has saving years before retirement. */
function savingConclusion(cols, inputs, money) {
  const goal = pct(inputs.target, 0);
  const now = inputs.monthlySave ?? 0;
  const head = `目標 ${inputs.retireAge} 歲退休、每月花 ${money(inputs.spending / 12)} 撐到 ${inputs.planEndAge} 歲（${goal} 把握）`;
  const ok = cols.map((c) => c.required.reachable && c.required.monthly <= now);
  const hist = cols.find((c) => c.mode === 'historical') ?? cols[0];
  const fwd = cols.find((c) => c.mode === 'forward') ?? cols[1];
  const fmtReq = (c) => (c.required.reachable ? money(c.required.monthly) : '光靠存錢不夠');

  if (ok.every(Boolean)) {
    return `${head}：你現在月存 ${money(now)} 很夠用！照過去經驗只需存 ${fmtReq(hist)}，保守預測也只要 ${fmtReq(fwd)}。`;
  }
  if (!ok.some(Boolean)) {
    return `${head}：現在月存 ${money(now)} 還不夠（過去經驗要存 ${fmtReq(hist)}，保守預測要存 ${fmtReq(fwd)}），往下看怎麼補差額。`;
  }
  const good = cols[ok.indexOf(true)];
  const bad = cols[ok.indexOf(false)];
  return `${head}：照${MODE_PLAIN[good.mode]}月存 ${fmtReq(good)} 就夠，但若換成${MODE_PLAIN[bad.mode]}每月要存 ${fmtReq(bad)}——現在月存 ${money(now)} 還不夠，別只看樂觀那邊。`;
}

function comparisonConclusion(cols, inputs, money) {
  const goal = pct(inputs.target, 0);
  const now = `照現在每月花 ${money(inputs.spending / 12)}`;
  const ok = cols.map((c) => c.report.successRate >= inputs.target);
  if (ok.every(Boolean)) return `${now}，不管照過去經驗還是保守預測，都能達到 ${goal} 的安心目標。`;
  if (!ok.some(Boolean)) {
    return `${now}，兩種市場假設都還不到 ${goal} 目標；點下方按鈕試試晚退休、少花點或加點收入的效果。`;
  }
  const good = cols[ok.indexOf(true)];
  const bad = cols[ok.indexOf(false)];
  return `${now}，照${MODE_PLAIN[good.mode]}有達到 ${goal} 目標，但換成${MODE_PLAIN[bad.mode]}只剩 ${pct(bad.report.successRate, 0)}——兩邊差距很大，別只看樂觀那邊。`;
}

/** Annualized real return of one asset (default: stock) over the whole dataset. */
export function realStockCagr(dataset, key = 'stock') {
  let g = 1;
  for (const m of dataset.years) g *= (1 + m[key]) / (1 + m.inflation);
  return g ** (1 / dataset.years.length) - 1;
}

/** One plain sentence explaining why historical and forward returns diverge. */
export function whyTheyDiffer(dataset, inputs) {
  const era = `${dataset.firstYear}–${dataset.lastYear} 年`;
  if (dataset.id === 'tw' && dataset.years[0]?.usStock !== undefined) {
    const us = realStockCagr(dataset, 'usStock');
    const tw = realStockCagr(dataset, 'twStock');
    return `為什麼「歷史」跟「前瞻」差這麼多？過去 ${era} 美股（台幣計）扣掉通膨年賺約 ${(us * 100).toFixed(1)}%、台股約 ${(tw * 100).toFixed(1)}%（含早年高成長）；前瞻預測保守只抓 ${inputs.fwdUsStockPct}% 和 ${inputs.fwdStockPct}%。`;
  }
  const hist = realStockCagr(dataset);
  const what = dataset.id === 'tw' ? '台股' : '美股';
  const extra = dataset.id === 'tw' ? '（含早年經濟高成長期）' : '';
  return `為什麼「歷史」跟「前瞻」差這麼多？過去 ${era} ${what}扣掉通膨年賺約 ${(hist * 100).toFixed(1)}%${extra}，前瞻預測則保守只抓 ${inputs.fwdStockPct}%。`;
}

function independentNote(dataset, years, n) {
  const total = dataset.years.length;
  const windows = Math.max(0, total - years + 1);
  return ` 歷史資料只有 ${total} 年，完整的 ${years} 年區段只有 ${windows} 段且高度重疊，所以 ${n.toLocaleString('en-US')} 種劇本是從這些歷史重抽出來，不等於 ${n.toLocaleString('en-US')} 段全新歷史。`;
}

export const METHOD_LABEL = Object.freeze({
  mc: '區塊重抽（保留真實股災走勢）',
  student: '厚尾隨機抽樣（Student-t 分布）',
  historical: '歷史滾動區間',
});

export function methodSentence(alt, { report, required, money }) {
  if (!alt) return null;
  const diff = alt.successRate - report.successRate;
  const saveText = alt.required && required
    ? `，達標每月要存 ${alt.required.reachable ? money(alt.required.monthly) : '（只靠存錢不夠）'}（原本為 ${required.reachable ? money(required.monthly) : '不夠'}）`
    : '';
  const gap = Math.abs(diff) < 0.02 ? '兩種算法結果差不多，代表結論滿穩的。' : diff < 0
    ? '這種算法可能會抽到比歷史更慘的股災年份，所以結果偏保守。'
    : '這種算法每年獨立抽樣，較少出現連續多年的熊市，所以結果偏樂觀。';
  return `換另一種算法檢查：改用${METHOD_LABEL[alt.source]}，成功率變成 ${pct(alt.successRate, 0)}（原本 ${pct(report.successRate, 0)}）${saveText}。${gap}`;
}

export function overseasSentence(o, money) {
  if (!o) return null;
  if (o.reportShare === 0) return `海外所得稅提醒：你的美股、美債配息加上賣出獲利，每年都低於 ${money(o.threshold)}，不用申報最低稅負。`;
  const first = o.medianFirstAge !== null ? `（大多從 ${o.medianFirstAge} 歲左右開始）` : '';
  const tax = o.deductionShare > 0
    ? `；其中 ${pct(o.deductionShare, 0)} 有一年超過 ${money(o.deduction)} 免稅門檻，可能要繳 20% 最低稅負（本工具先未扣這筆稅）`
    : `，但都沒有超過 ${money(o.deduction)} 免稅額，多半不用多繳稅`;
  return `海外所得稅提醒：有 ${pct(o.reportShare, 0)} 的劇本在某一年美股／美債獲利加配息超過 ${money(o.threshold)} 需要申報${first}${tax}。`;
}

export function presentSummary({ report, maxWithdrawal, inputs, dataset, money, otherMaxW = null, otherReport = null, flexAlt = null, required = null, otherRequired = null, methodAlt = null }) {
  const startAge = report.startAge ?? report.plan.retireAge;
  const endAge = startAge + report.plan.years;
  const accumulating = !!report.accumulating;
  const basis = report.basis ?? inputs.savings;
  const checkAge = inputs.checkAge ?? endAge;
  const failed = 1 - report.successRate;
  const profile = Object.values(RISK_PROFILES).find((p) => p.target === inputs.target);
  const goalLabel = profile ? `${profile.label}（${pct(inputs.target, 0)} 把握）` : `${pct(inputs.target, 0)} 把握`;

  const compare = otherMaxW && otherReport
    ? presentComparison({
        current: { mode: inputs.returnMode === 'forward' ? 'forward' : 'historical', maxW: maxWithdrawal, report, required },
        other: { mode: inputs.returnMode === 'forward' ? 'historical' : 'forward', maxW: otherMaxW, report: otherReport, required: otherRequired },
        inputs,
        dataset,
        money,
        goalLabel,
      })
    : null;

  const lines = [];
  if (!compare && required) {
    lines.push([
      { text: `想達成${goalLabel}，從現在起每月要存 ` },
      { text: required.reachable ? money(required.monthly) : '（只靠存錢不夠）', strong: true, tone: 'goal' },
      { text: `（你現在每月存 ${money(inputs.monthlySave ?? 0)}）。` },
    ]);
  }
  if (accumulating) {
    const rb = report.retireBalance;
    lines.push([
      { text: `維持月存 ${money(inputs.monthlySave ?? 0)}，到 ${inputs.retireAge} 歲退休時，通常能存到約 ` },
      { text: money(rb.p50), strong: true },
      { text: `（運氣較差時，大概會少於 ${money(rb.p10)}）。` },
    ]);
  }
  if (!compare) {
    lines.push([
      { text: `想達成${goalLabel}，退休後每年最多可花 ` },
      { text: money(maxWithdrawal.spending), strong: true, tone: 'goal' },
      { text: `（約占${accumulating ? '退休存款' : '總存款'}的 ${pct(maxWithdrawal.rate, 2)}）。` },
    ]);
  }

  // Plain explanation of spending rate vs actual portfolio withdrawal
  if (report.firstWithdrawal !== undefined && basis > 0) {
    const spendRate = inputs.spending / basis;
    const diff = Math.abs(report.firstWithdrawal - inputs.spending) >= 1;
    if (!diff) {
      lines.push([
        { text: `退休第一年要花掉存款的 ${pct(spendRate, 2)}（每年 ${money(inputs.spending)} ÷ 退休存款）。` },
      ]);
    } else if (report.firstWithdrawal < inputs.spending) {
      lines.push([
        { text: `退休第一年生活費約占存款 ${pct(spendRate, 2)}；扣掉勞保等年金幫忙分擔後，實際只需從自己存款拿出 ` },
        { text: `${money(report.firstWithdrawal)}（約 ${pct(report.firstWithdrawalRate, 2)}）`, strong: true },
        { text: '。' },
      ]);
    } else {
      lines.push([
        { text: `退休第一年基本生活費約占存款 ${pct(spendRate, 2)}；加上健保、稅或醫療費並扣掉年金後，實際要從存款拿出 ` },
        { text: `${money(report.firstWithdrawal)}（約 ${pct(report.firstWithdrawalRate, 2)}）`, strong: true },
        { text: '。' },
      ]);
    }
  }

  // Natural frequency in everyday language
  const unit = inputs.source !== 'historical' ? '市場劇本' : '歷史時期';
  const nText = report.pathCount.toLocaleString('en-US');
  const failedCount = Math.round(failed * report.pathCount);
  const retireYears = report.plan.years - (report.retireIndex ?? 0);
  const first =
    failedCount === 0
      ? [{ text: `模擬了 ${nText} 種${unit}，照每年花 ${money(inputs.spending)} 算，全部都順利撐完退休後的 ${retireYears} 年，完全沒斷糧` }]
      : [
          { text: `模擬了 ${nText} 種${unit}，照每年花 ${money(inputs.spending)} 算，有 ` },
          { text: `${failedCount.toLocaleString('en-US')} 種（${pct(failed)}）`, strong: true },
          { text: '半路就把錢花光——最慘 ' },
          { text: `${report.earliestRuinAge} 歲`, strong: true, tone: 'ruin' },
          { text: `就見底，大多在 ${Number.isInteger(report.medianRuinAge) ? report.medianRuinAge : report.medianRuinAge.toFixed(1)} 歲左右用完` },
        ];
  if (checkAge !== endAge) {
    first.push({ text: `；到了 ${checkAge} 歲時，錢已經花光的比例是 ` }, { text: pct(report.failureByCheckAge), strong: true });
  }
  first.push({ text: '。' });
  lines.push(first);

  // Flexible spending tip (avoid silly "100% -> 100%" wording!)
  if (report.flex) {
    const F = report.flex;
    const per100 = Math.round(F.cutShare * 100);
    lines.push(
      per100 === 0
        ? [{ text: `已開啟「彈性支出」（景氣差時省 ${Math.round(F.cut * 100)}%）：100 種劇本裡，沒有一次需要省錢。` }]
        : [
            { text: `已開啟「彈性支出」：100 種劇本中，約有 ` },
            { text: `${per100} 種`, strong: true },
            { text: '在景氣差時需要少花一點（通常從 ' },
            { text: `${F.medianFirstCutAge} 歲`, strong: true },
            { text: `開始、累積約 ${F.medianCutYears} 年，每次每月少花 ${money(F.cutAmount / 12)}）。` },
          ],
    );
  } else if (flexAlt) {
    const beforePct = Math.round(report.successRate * 100);
    const afterPct = Math.round(flexAlt.successRate * 100);
    if (beforePct >= 100 && afterPct >= 100) {
      lines.push([
        { text: '目前不用靠省錢就能全數過關；若想測試股市大跌時少花一點的效果，可在左側開啟「彈性支出」。' },
      ]);
    } else {
      lines.push([
        { text: `小撇步：如果遇到股市大跌、提領壓力變大時願意少花 ${inputs.flexCutPct}%，成功率可從 ${pct(report.successRate, 0)} 提高到 ` },
        { text: pct(flexAlt.successRate, 0), strong: true },
        { text: '（可在左側開啟「彈性支出」）。' },
      ]);
    }
  }

  if (report.failedBeforeIncomeShare) {
    lines.push([
      { text: '在錢花光的劇本裡，有 ' },
      { text: pct(report.failedBeforeIncomeShare, 0), strong: true },
      { text: ` 還沒撐到 ${report.incomeAge} 歲開始領年金就先見底了。` },
    ]);
  }

  if (report.longevity) {
    const L = report.longevity;
    const who = L.sex === 'male' ? '男性' : '女性';
    lines.push([
      { text: `加上台灣平均壽命一起算（${who}）：真正發生「人還在、錢卻花光」的機率是 ` },
      { text: pct(L.outliveShare), strong: true, tone: L.outliveShare > 0 ? 'ruin' : 'goal' },
      { text: `（每 20 位 ${report.plan.retireAge} 歲${who}裡，大約只有 1 位會活到 ${L.age5} 歲）。` },
    ]);
  }

  const n = report.pathCount;
  const caveat =
    inputs.source === 'student'
      ? `參數化 Monte Carlo：從 ${dataset.firstYear}–${dataset.lastYear} 年資料估計各資產報酬的平均、波動與相關性，用自由度 ${inputs.tDf} 的多變量 Student-t 分布每年獨立抽出 ${n} 種劇本（固定種子）。t 分布尾巴較厚，會出現比歷史更極端的年份，但不模擬連續多年的股災。100 種劇本中，${profile?.label ?? '目前目標'}最多容許 ${allowedFailuresPer100(inputs.target)} 種用完錢。`
      : inputs.source === 'mc'
      ? `區塊重抽模擬：從 ${dataset.firstYear}–${dataset.lastYear} 年資料以 ${inputs.blockLength} 年為一段重抽 ${n} 種劇本（固定種子），保留真實股災與通膨連動。100 種劇本中，${profile?.label ?? '目前目標'}最多容許 ${allowedFailuresPer100(inputs.target)} 種用完錢。${independentNote(dataset, report.plan.years, n)}`
      : `歷史循環：把 ${dataset.firstYear}–${dataset.lastYear} 年切成 ${n} 個連續 ${report.plan.years} 年的歷史區段來回測，結果供參考，不代表未來保證。`;
  const multi = dataset.id === 'tw' && dataset.years[0]?.usStock !== undefined;
  const twNote = multi
    ? ` 台灣投資人資料：美股、美債已換算新台幣（不避險），配息與利息先扣 30% 美國預扣稅；台股 2003 年前股利以約 ${((dataset.assumedDividendYield ?? 0) * 100).toFixed(1)}%/年補齊。`
    : dataset.id === 'tw'
      ? ` 台灣資料：2003 年前股利以約 ${((dataset.assumedDividendYield ?? 0) * 100).toFixed(1)}%/年補齊；1995 年前債券以一年期定存利率代替。`
      : '';
  const fwdList = assetsFor(multi ? 'tw' : 'us').map((a) => `${a.label} ${inputs[a.fwd]}%`).join('、');
  const preset = multi ? matchingPreset(inputs) : null;
  const fwdBasis = multi
    ? ` 目前採用「${preset ? preset.label : '自訂數字'}」（${sourceLines().join('；')}），已扣掉美國 10 年期預期通膨 ${US_BREAKEVEN_INFLATION.value}% 換算成實質購買力。`
    : '';
  const fwdNote = ` 前瞻報酬設定（${fwdList}，皆已扣通膨）：保留歷史漲跌節奏與股災，只把長期平均報酬調成較保守的前瞻數字。${fwdBasis}`;

  return {
    lines,
    compare,
    caveat: caveat + twNote + fwdNote,
    why: whyTheyDiffer(dataset, inputs),
    frequency: naturalFrequencySentence(report, inputs),
    method: methodSentence(methodAlt, { report, required, money }),
    overseas: overseasSentence(report.overseas, money),
  };
}
