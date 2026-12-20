import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, segmented, markStale } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const STYLE = {
  original: { color: COLORS.ink, width: 2 },
  reversed: { color: COLORS.axis, width: 1.75, dash: '5 3' },
  worstFirst: { color: COLORS.ruin, width: 2 },
  worstLast: { color: COLORS.blue, width: 2 },
};

/**
 * V10: same returns, different order. One historical window replayed in four
 * orders; with withdrawals the order changes the ending, without
 * withdrawals it can't (multiplication commutes).
 */
export function createOrderExperiment(root) {
  let withdraw = true;
  let start = null;
  let last = null;
  function draw() {
    const vm = last;
    if (!vm || root.offsetParent === null) return;
    const ex = vm.explore?.experiment;
    if (!ex) {
      card(root, { eyebrow: '報酬順序對照實驗', title: '目前的規劃年數比資料還長，沒有完整的歷史區間可以做這個實驗', hint: '' });
      return;
    }
    if (start === null || !ex.byStart.has(start)) start = ex.defaultStart;
    const e = ex.byStart.get(start);
    const mult = ((1 + e.annualized) ** e.years).toFixed(1);
    const { svg, width, hintEl } = card(root, {
      eyebrow: '報酬順序對照實驗',
      title: e.text,
      hint: `從 ${e.retireAge} 歲預估存款 ${vm.compact(e.savings)} 開始（已含前段存錢與複利），往後再滾 ${e.years} 年（年化 ${(e.annualized * 100).toFixed(1)}% ≈ 複利 ${mult} 倍）；切到「不提領」可驗證四條線終點完全重合。`,
      details: '取同一段真實歷史年度報酬，分別以原始順序、倒序、最差年份放前面、最差年份放後面重演。數學上乘法具交換律，不提領時終點必相同；每年提領時，早期大跌會造成不可逆的本金耗損。若數字很大，通常是因為目前選用「照過去 50 年（偏樂觀）」歷史高報酬；切到「機構保守預估」可看較保守的結果。',
      height: 280,
    });
    const ctl = document.createElement('div');
    ctl.className = 'view-option';
    ctl.append(segmented([[true, '每年提領'], [false, '不提領']], withdraw, (v) => { withdraw = v; draw(); }, '是否提領'));
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', '取用歷史段落');
    const orderedYears = [...ex.startYears].sort((a, b) => b - a);
    const latest = orderedYears[0];
    for (const y of orderedYears) {
      const o = document.createElement('option');
      o.value = y;
      const tags = [];
      if (y === latest) tags.push(`最近完整 ${e.years} 年`);
      if (y === ex.defaultStart) tags.push('頭 10 年最差');
      o.textContent = `${y}–${y + e.years - 1}${tags.length ? `（${tags.join('・')}）` : ''}`;
      o.selected = y === start;
      sel.append(o);
    }
    sel.addEventListener('change', () => { start = Number(sel.value); draw(); });
    const note = document.createElement('span');
    note.className = 'order-span-note';
    note.textContent = `（退休共 ${e.years} 年，最新一段為 ${latest}–${latest + e.years - 1}）`;
    ctl.append(' 取用歷史段落：', sel, note);
    hintEl.after(ctl);

    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = 280 - MARGIN.top - MARGIN.bottom - 30;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const key = withdraw ? 'withWithdrawals' : 'noWithdrawals';
    const x = d3.scaleLinear().domain([e.retireAge, e.retireAge + e.years]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, d3.max(e.orders, (o) => d3.max(o[key].balances))]).nice().range([ih, 0]);
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    const line = d3.line().x((_, i) => x(e.retireAge + i)).y((v) => y(v));
    for (const o of e.orders) {
      const st = STYLE[o.id];
      const tipHtml = `<strong>${o.label}</strong><br>起點（${e.retireAge} 歲）：${vm.money(e.savings)}<br>頭 10 年年化 ${(o.early * 100).toFixed(1)}%<br>${o[key].ruinAge !== null ? `${o[key].ruinAge} 歲用完` : `${e.retireAge + e.years} 歲剩 ${vm.money(o[key].end)}`}`;
      g.append('path').datum(o[key].balances)
        .attr('d', line)
        .attr('fill', 'none')
        .attr('stroke', st.color)
        .attr('stroke-width', st.width)
        .attr('stroke-dasharray', st.dash ?? null);
      g.append('path').datum(o[key].balances)
        .attr('d', line)
        .attr('fill', 'none')
        .attr('stroke', 'transparent')
        .attr('stroke-width', 12)
        .style('cursor', 'pointer')
        .on('mouseenter', (ev) => showTooltip(ev, tipHtml))
        .on('mousemove', (ev) => showTooltip(ev, tipHtml))
        .on('mouseleave', hideTooltip);
    }
    // Starting point annotation so users immediately see the retirement-day starting balance
    g.append('circle').attr('cx', x(e.retireAge)).attr('cy', y(e.savings)).attr('r', 4).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 1.5);
    g.append('text').attr('x', x(e.retireAge) + 6).attr('y', Math.max(12, y(e.savings) - 6)).attr('font-size', 10.5).attr('fill', COLORS.quiet)
      .text(`起點 ${vm.compact(e.savings)}`);
    ageAxis(g, x, ih);
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));
    // legend wraps onto more lines on a narrow screen
    const legend = svg.append('g').attr('transform', `translate(${MARGIN.left},${280 - 18})`).attr('font-size', 11);
    let lx = 0;
    let ly = 0;
    for (const o of e.orders) {
      const st = STYLE[o.id];
      const item = legend.append('g');
      item.append('line').attr('x1', 0).attr('x2', 16).attr('y1', -4).attr('y2', -4).attr('stroke', st.color).attr('stroke-width', st.width).attr('stroke-dasharray', st.dash ?? null);
      const t = item.append('text').attr('x', 20).attr('y', 0).attr('fill', COLORS.ink).text(o.label.replace(/（.*）/, ''));
      const w = 20 + (t.node().getComputedTextLength?.() ?? 80);
      if (lx > 0 && lx + w > W - MARGIN.left - 8) { lx = 0; ly += 16; }
      item.attr('transform', `translate(${lx},${ly})`);
      lx += w + 14;
    }
    if (ly > 0) svg.attr('height', 280 + ly);
  }
  return {
    update(vm) {
      last = vm;
      markStale(root, !vm.explore);
      if (vm.explore) draw();
    },
  };
}
