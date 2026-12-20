import { pct } from './format.js';

/**
 * Presenters for the saving plan (V11 「從現在開始的存錢計畫」): how much to
 * save each month, what that means per day and as a share of income, the
 * balance to have at each check-up age, the asset mix that needs the
 * least saving and the levers that lower it. No DOM here.
 */

/**
 * Savings rate guidance in plain words. 15–20% of take-home pay is the usual
 * rule of thumb for retirement saving; above half of income it rarely lasts.
 */
export function incomeShareNote(share) {
  if (share === null || share === undefined) return '';
  if (share >= 0.5) return '超過收入的一半，很難長期維持：建議同時看下方「晚 1 年退休」或「少花一點」能省多少。';
  if (share > 0.2) return '高於常見的 15–20% 儲蓄率建議，需要刻意控制支出才能持續。';
  return '在常見的 15–20% 儲蓄率建議以內，比較容易長期維持。';
}

/** Main-step part of V11 (and the V0 headline): everything except the slower analyses. */
export function savingsPlanVM({ report, required, inputs, money }) {
  if (!report.accumulating || !required) {
    return {
      active: false,
      title: '目前年齡等於退休年齡，所以沒有存錢期',
      hint: '把左側「目前年齡」改成比退休年齡小，就會算出從現在起每月要存多少、各年齡該有多少資產。',
    };
  }
  const goal = pct(inputs.target, 0);
  const monthly = required.monthly;
  const now = inputs.monthlySave ?? 0;
  const gap = monthly - now;
  const years = inputs.retireAge - inputs.currentAge;
  const incomeShare = inputs.monthlyIncome > 0 ? monthly / inputs.monthlyIncome : null;
  let title;
  if (!required.reachable) title = `只靠存錢達不到 ${goal}：要晚一點退休或降低退休後的支出`;
  else if (monthly === 0) title = `照現在的資產，不用再存也有 ${goal} 的把握在 ${inputs.retireAge} 歲退休`;
  else title = `從現在起每月存 ${money(monthly)}，就有 ${goal} 的把握在 ${inputs.retireAge} 歲退休`;
  const tiles = required.reachable && monthly > 0
    ? [
        { label: '每月要存', value: money(monthly), strong: true },
        { label: '換算每天', value: `約 ${money(monthly / 30)}` },
        { label: '每年', value: money(monthly * 12) },
        incomeShare !== null ? { label: '占稅後月收入', value: pct(incomeShare, 0), tone: incomeShare >= 0.5 ? 'ruin' : null } : { label: `存 ${years} 年共`, value: money(monthly * 12 * years) },
      ]
    : [];
  const status = gap <= 0
    ? { text: `你目前每月存 ${money(now)}，已經足夠${gap < 0 ? `（比需要的多 ${money(-gap)}）` : ''}；照這個金額，成功率 ${pct(report.successRate, 0)}。`, tone: 'goal' }
    : { text: `你目前每月存 ${money(now)}，每月還差 ${money(gap)}；照目前的存法，成功率只有 ${pct(report.successRate, 0)}。`, tone: 'ruin' };
  const rb = report.retireBalance;
  return {
    active: true,
    title,
    monthly,
    reachable: required.reachable,
    now,
    gap,
    years,
    tiles,
    status,
    incomeNote: incomeShareNote(incomeShare),
    retireLine: `照目前每月存 ${money(now)}，${inputs.retireAge} 歲退休那天的資產：中位數 ${money(rb.p50)}，較差的 10% 低於 ${money(rb.p10)}（今天的購買力）。`,
    hint: `從 ${inputs.currentAge} 歲到 ${inputs.retireAge - 1} 歲，每年年初存入 12 個月的金額（每年隨物價調整），和退休後一樣照左側的資產配置投資、每年再平衡；退休那年起停止存錢、開始提領。每條模擬路徑的存錢期和退休期用同一段連續的市場報酬，所以「剛退休就遇到股災」的風險也算在裡面。`,
    habit: '先存再花：發薪日就自動轉帳到投資帳戶，比月底剩多少存多少容易持續；每年固定一天回來，把「目前年齡」和「目前資產」更新成實際數字，對照下方的安全線。',
  };
}

/** Slower part of V11: mix comparison, milestones and levers. */
export function savingsExploreVM({ alloc, milestones, levers, inputs, money, compact, required }) {
  return {
    alloc: alloc ? allocationVM(alloc, { money }) : null,
    milestones: milestonesVM(milestones, { inputs, money, compact }),
    levers: levers.map((l) => ({
      ...l,
      text: !l.reachable
        ? '仍然達不到目標'
        : l.saves > 0
          ? `每月要存 ${money(l.monthly)}（少 ${money(l.saves)}）`
          : l.saves < 0 ? `每月要存 ${money(l.monthly)}（多 ${money(-l.saves)}）` : `每月要存 ${money(l.monthly)}（不變）`,
    })),
    required,
  };
}

function allocationVM(a, { money }) {
  const cur = a.current;
  const best = a.best;
  let conclusion = '';
  if (best && cur) {
    conclusion = best.current || best.monthly === cur.monthly
      ? `目前的組合（${cur.mixText}）已經是這幾種裡要存最少的（每月 ${money(cur.monthly)}）。`
      : `「${best.label}」（${best.mixText}）每月要存最少：${money(best.monthly)}；目前的組合要存 ${money(cur.monthly)}，每月差 ${money(cur.monthly - best.monthly)}。`;
  } else if (!best) {
    conclusion = '這幾種組合只靠存錢都達不到目標。';
  }
  return {
    items: a.items,
    best,
    current: cur,
    conclusion,
    caveat: '股票越多，要存的錢通常越少，但資產的起伏也越大：股災時帳面可能少掉三到五成，美股還要再加上匯率的起伏。這個「省下來的錢」只有在跌的時候不賣出才拿得到，請選一個自己跌了也抱得住的組合。存錢期和退休後用同一個組合；範本只是舉例，不是建議。',
  };
}

function milestonesVM(rows, { inputs, money, compact }) {
  const usable = rows.filter((r) => r.required !== null);
  if (!usable.length) return null;
  const today = usable[0];
  const diff = inputs.savings - today.required;
  const todayText = today.age === inputs.currentAge
    ? diff >= 0
      ? `今天（${today.age} 歲）的安全線是 ${money(today.required)}，你有 ${money(inputs.savings)}，領先 ${money(diff)}。`
      : `今天（${today.age} 歲）的安全線是 ${money(today.required)}，你有 ${money(inputs.savings)}，落後 ${money(-diff)}：照目前每月 ${money(inputs.monthlySave)} 存下去達不到目標，要提高每月存款。`
    : '';
  return {
    rows: usable.map((r, i) => ({
      ...r,
      isToday: i === 0 && r.age === inputs.currentAge,
      isRetire: r.age === inputs.retireAge,
      // where the plan is expected to be relative to the line (median and lower quartile)
      status: r.p50 === undefined ? null : r.p25 >= r.required ? 'safe' : r.p50 >= r.required ? 'edge' : 'behind',
    })),
    todayText,
    title: todayText ? todayText.split('：')[0] : '各年齡的安全線',
    rule: `安全線 = 到那個年齡時，只要照每月 ${money(inputs.monthlySave)} 繼續存到退休，成功率仍有 ${pct(inputs.target, 0)} 所需的最少資產。每年檢查一次：在線上就照計畫走；跌到線下，就把每月存款提高、延後退休或降低退休支出，不要等到退休前才發現。`,
    compact,
  };
}

/**
 * V0 line: the monthly saving under each institution's forecast, e.g.
 * 「照機構的前瞻報酬：J.P. Morgan 2027（偏樂觀）每月要存 NT$180,000；Vanguard 2026（偏保守）NT$310,000。」
 */
export function forwardSourcesVM(rows, { money, inputs }) {
  if (!rows?.length) return null;
  const saving = inputs.retireAge > inputs.currentAge;
  const parts = rows.map((r) => {
    const what = saving && r.required
      ? r.required.reachable ? `每月要存 ${money(r.required.monthly)}` : '只靠存錢達不到目標'
      : `成功率 ${pct(r.successRate, 0)}`;
    return `${r.label}（${r.tone}）${what}`;
  });
  return {
    text: `換成不同機構的前瞻報酬：${parts.join('；')}。差距就是「未來報酬」這個假設的不確定性，數字來源見下方說明。`,
    rows,
  };
}
