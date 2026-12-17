/**
 * Conclusion titles for V1–V7: each chart's title states what the chart says
 * for the current settings, and the original chart name moves to a small
 * label above it (so a presenter can still say "V3"). No DOM here.
 */

const pctText = (share) => {
  if (share <= 0) return '0%';
  if (share < 0.01) return '不到 1%';
  return `${Math.round(share * 100)}%`;
};

function v1(vm, m) {
  const f = vm.fan;
  const age = f.checkAge ?? f.endAge;
  const b = f.bands.find((x) => x.age === age) ?? f.bands.at(-1);
  const low = b.p5 <= 0 ? '最差 5% 的情況已經用完' : `最差 5% 的情況只剩 ${m(b.p5)}`;
  return `${b.age} 歲時，一半的情況資產還有 ${m(b.p50)} 以上；${low}`;
}

function v2(vm) {
  const t = vm.tail;
  if (!t.failedCount) return `就算是最壞的情況，錢也撐到 ${t.endAge} 歲`;
  const earliest = Math.min(...t.tail.filter((x) => x.ruinAge !== null).map((x) => x.ruinAge));
  return `最壞的情況，${earliest} 歲就用完錢`;
}

function v3(vm) {
  const f = vm.failure;
  const at = f.points.find((p) => p.age === f.checkAge) ?? f.points.at(-1);
  const base = `${at.age} 歲前錢用完的機率約 ${pctText(at.share)}`;
  return f.longevity ? `${base}；把壽命算進來，錢比人先走約 ${pctText(f.longevity.outliveShare)}` : base;
}

function v4(vm, m) {
  const c = vm.curve;
  const sure = Math.round(c.target * 100);
  const now = vm.inputs.spending;
  const diff = c.maxSpending - now;
  const tail = Math.abs(diff) < 1 ? '，正好是目前的設定' : diff > 0 ? `，比目前多 ${m(diff)}` : `，比目前少 ${m(-diff)}`;
  return `想有 ${sure}% 的把握，每年最多花約 ${m(c.maxSpending)}${tail}`;
}

function v5(vm) {
  const rows = vm.scenarios.rows;
  const base = rows.find((r) => r.id === 'normal') ?? rows[0];
  const worst = rows.filter((r) => r !== base).reduce((a, b) => (!a || b.successRate < a.successRate ? b : a), null);
  if (!worst || worst.successRate >= base.successRate) return `各種市場情境下，成功率都在 ${pctText(base.successRate)} 以上`;
  return `最傷的是「${worst.label}」：成功率從 ${pctText(base.successRate)} 降到 ${pctText(worst.successRate)}`;
}

function v6(vm) {
  const st = vm.sequenceRisk.stats ?? sequenceStatsFallback(vm.sequenceRisk.points);
  const bestText = st.bestQuarterRuined === 0 ? '最好的四分之一沒有一條用完' : `最好的四分之一只有 ${pctText(st.bestQuarterRuined)}`;
  return `退休頭 10 年報酬最差的四分之一，${pctText(st.worstQuarterRuined)} 用完錢；${bestText}`;
}

function sequenceStatsFallback(points) {
  const pts = [...points].sort((a, b) => a.earlyReturn - b.earlyReturn);
  const q = Math.max(1, Math.floor(pts.length / 4));
  const fail = (arr) => arr.filter((p) => p.ruined).length / arr.length;
  return { worstQuarterRuined: fail(pts.slice(0, q)), bestQuarterRuined: fail(pts.slice(-q)) };
}

/** V6 reading hint built from the data (no fixed claim such as "almost all fail"). */
export function sequenceHint(stats, unit = '路徑') {
  const parts = [`每個點是一條${unit}。橘點是耗盡的${unit}，畫在 0 以下的帶狀區；最高 2% 的期末資產貼在上緣。`];
  if (stats.ruined > 0) {
    parts.push(`耗盡的 ${stats.ruined.toLocaleString('en-US')} 條中，有 ${stats.ruinedWithNegativeStart.toLocaleString('en-US')} 條（${pctText(stats.ruinedWithNegativeStart / stats.ruined)}）頭 10 年是負報酬。`);
  }
  parts.push('這張圖只顯示「早期報酬」和「結局」的關聯，各條路徑的長期總報酬也不同；下方「同樣的報酬，不同的順序」把總報酬固定，單獨看順序的影響。');
  return parts.join('');
}

function v7(vm, m) {
  const c = vm.cashflow;
  const p = c.peak;
  const need = p.spending + p.costs + p.uplift + (p.care ?? 0) + (p.extra ?? 0);
  const covered = need > 0 ? p.income / need : 0;
  if (p.withdrawal <= 0) return '年金收入已經足夠支付每年的支出';
  if (p.income <= 0) return `每年要從資產提領約 ${m(p.withdrawal)}，沒有年金收入可以分擔`;
  const when = p.age === c.first.age ? `從 ${p.age} 歲起` : `${p.age} 歲以後最吃緊：`;
  return `${when}每年要從資產提領約 ${m(p.withdrawal)}，年金只付得了 ${pctText(covered)}`;
}

const NAMES = {
  v1: 'V1　資產區間帶',
  v2: 'V2　尾端放大鏡',
  v3: 'V3　累積耗盡比例',
  v4: 'V4　提領額與成功率',
  v5: 'V5　壓力測試',
  v6: 'V6　報酬順序風險',
  v7: 'V7　每年的錢從哪裡來',
};

/** @returns {Record<'v1'|'v2'|'v3'|'v4'|'v5'|'v6'|'v7', {eyebrow:string, title:string}>} */
export function chartTitles(vm) {
  const m = vm.compact;
  const make = { v1, v2, v3, v4, v5, v6, v7 };
  const out = {};
  for (const [k, fn] of Object.entries(make)) out[k] = { eyebrow: NAMES[k], title: fn(vm, m) };
  return out;
}
