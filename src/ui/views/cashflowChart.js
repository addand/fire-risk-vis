import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis } from './common.js';
import { showTooltip, hideTooltip, escapeHtml } from '../tooltip.js';

const NEED = [
  { key: 'spending', label: '基本支出', color: '#c9d3df' },
  { key: 'costs', label: '健保／國保保費', color: '#9aa8b8' },
  { key: 'uplift', label: '老年醫療加成', color: '#f2b79a' },
  { key: 'care', label: '長照', color: '#d9825b' },
  { key: 'extra', label: '自訂支出', color: '#c7a3d6' },
];
const INCOME_COLORS = { li: '#2f8f5b', np: '#62b386', lp: '#9fd3b4', other: '#c8e6d3' };
const OWN_COLORS = ['#3a9e9a', '#7cc4bf', '#2b7a8c', '#a9d8d3', '#56a7b5', '#cfe9e6', '#1f6f6b', '#8fc9d6'];
const incomeColor = (id) => INCOME_COLORS[id] ?? (id.startsWith('ev') ? OWN_COLORS[Number(id.slice(2)) % OWN_COLORS.length] : '#c8e6d3');
const CUT = '#e07b39';

/**
 * V7: cash flows by age in today's money. Grey/orange bars = what the year
 * needs; green bars beside them = which income covers it; the dark line is
 * what is left to withdraw from the portfolio.
 */
export function createCashflowChart(root) {
  return {
    update(vm) {
      const c = vm.cashflow;
      const rows = c.rows;
      const F = c.flex;
      const flexHint = F
        ? `彈性支出開著：上方橘色長條是每個年齡有多少比例的模擬路徑需要少花，少花那一年基本支出少 ${c.money(F.cutAmount)}（${F.cutPct}%），提領額降到橘色虛線；${F.lastCutAge + 1} 歲以後（最後 15 年）不打折。`
        : '開啟左側「彈性支出」後，這裡會畫出每個年齡有多少比例的情境需要少花、少花之後提領多少。';
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v7.eyebrow ?? '',
        title: vm.titles?.v7.title ?? 'V7　每年的錢從哪裡來：支出、年金與從資產提領',
        hint: `今天的購買力。每個年齡兩根柱：左邊是當年需要的錢（基本支出、保費、醫療加成、長照、自訂支出），右邊綠色是年金與自訂收入；黑線 = 需要從投資組合提領的金額（需要 − 收入，不低於 0）。一次收入／支出標在上方。${flexHint}`,
        height: F ? 330 : 280,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      // legend first: on a narrow screen it wraps, and the chart moves down by the extra lines
      const items = [
        ...NEED.filter((p) => rows.some((r) => (r[p.key] ?? 0) > 0)).map((p) => ({ ...p, kind: 'box' })),
        ...c.sources.map((s) => ({ label: s.label, color: incomeColor(s.id), kind: 'box' })),
        { label: '從資產提領', color: COLORS.ink, kind: 'line' },
        ...(F ? [{ label: '少花那一年的提領', color: CUT, kind: 'dash' }] : []),
      ];
      const lg = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`).attr('font-size', 11);
      let lx = 0;
      let ly = 0;
      items.forEach((it) => {
        const mark = it.kind === 'box' ? 14 : 20;
        const wItem = mark + it.label.length * 11 + 14;
        if (lx > 0 && lx + wItem > iw) { lx = 0; ly += 15; }
        if (it.kind === 'box') lg.append('rect').attr('x', lx).attr('y', ly).attr('width', 10).attr('height', 10).attr('fill', it.color);
        else lg.append('line').attr('x1', lx).attr('x2', lx + 16).attr('y1', ly + 5).attr('y2', ly + 5).attr('stroke', it.color).attr('stroke-width', 2).attr('stroke-dasharray', it.kind === 'dash' ? '5 3' : null);
        lg.append('text').attr('x', lx + mark).attr('y', ly + 9).attr('fill', COLORS.ink).text(it.label);
        lx += wItem;
      });
      const legendH = 22 + ly;
      if (ly > 0) svg.attr('height', height + ly);
      const stripH = F ? 46 : 0;
      const lumpH = rows.some((r) => r.lumps?.length) ? 14 : 0;
      const top = MARGIN.top + legendH + stripH + lumpH;
      const ih = height - (top - ly) - MARGIN.bottom;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${top})`);
      const ages = rows.map((r) => r.age);
      const x = d3.scaleLinear().domain([ages[0], ages.at(-1) + 1]).range([0, iw]);
      const band = iw / rows.length;
      const need = (r) => r.spending + r.costs + r.uplift + r.care + (r.extra ?? 0);
      const yMax = d3.max(rows, (r) => Math.max(need(r), r.income)) || 1;
      const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]);
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));

      const bw = Math.max(1, band / 2 - 0.5);
      rows.forEach((r) => {
        const x0 = x(r.age);
        let acc = 0;
        for (const part of NEED) {
          const v = r[part.key] ?? 0;
          if (v <= 0) continue;
          g.append('rect').attr('x', x0).attr('width', bw).attr('y', y(acc + v)).attr('height', y(acc) - y(acc + v)).attr('fill', part.color);
          acc += v;
        }
        acc = 0;
        for (const s of c.sources) {
          const v = r.bySource[s.id] ?? 0;
          if (v <= 0) continue;
          g.append('rect').attr('x', x0 + bw).attr('width', bw).attr('y', y(acc + v)).attr('height', y(acc) - y(acc + v)).attr('fill', incomeColor(s.id));
          acc += v;
        }
      });
      g.append('path').datum(rows).attr('fill', 'none').attr('stroke', COLORS.ink).attr('stroke-width', 2)
        .attr('d', d3.line().curve(d3.curveStepAfter).x((r) => x(r.age)).y((r) => y(r.withdrawal)));

      if (F) {
        // withdrawal in a year on reduced spending
        const cutRows = rows.filter((r) => r.cutWithdrawal !== null);
        if (cutRows.length) {
          g.append('path').datum(cutRows).attr('fill', 'none').attr('stroke', CUT).attr('stroke-width', 1.8).attr('stroke-dasharray', '5 3')
            .attr('d', d3.line().curve(d3.curveStepAfter).x((r) => x(r.age)).y((r) => y(r.cutWithdrawal)));
        }
        // strip: share of paths on reduced spending at each age
        const sg = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top + legendH})`);
        const sh = stripH - 18;
        const maxShare = Math.max(0.05, d3.max(F.byAge, (d) => d.share) ?? 0);
        const sy = d3.scaleLinear().domain([0, maxShare]).range([sh, 0]);
        sg.append('line').attr('x1', 0).attr('x2', iw).attr('y1', sh).attr('y2', sh).attr('stroke', COLORS.axis);
        F.byAge.forEach((d) => {
          if (d.share <= 0) return;
          sg.append('rect').attr('x', x(d.age)).attr('width', Math.max(1, band - 1)).attr('y', sy(d.share)).attr('height', sh - sy(d.share)).attr('fill', CUT).attr('opacity', 0.8);
        });
        if (F.lastCutAge + 1 <= ages.at(-1)) {
          const xs = x(F.lastCutAge + 1);
          sg.append('rect').attr('x', xs).attr('width', iw - xs).attr('y', 0).attr('height', sh).attr('fill', COLORS.axis).attr('opacity', 0.12);
          sg.append('text').attr('x', iw - 2).attr('y', sh - 3).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.quiet).text('最後 15 年不打折');
        }
        const lab = F.busiest
          ? `需要少花的路徑比例（最多在 ${F.busiest.age} 歲：${Math.round(F.busiest.share * 100)}%）`
          : '需要少花的路徑比例：沒有路徑需要少花';
        sg.append('text').attr('x', 0).attr('y', sh + 13).attr('font-size', 11).attr('fill', CUT).text(lab);
      }

      const lumpRows = rows.filter((r) => r.lumps?.length);
      lumpRows.forEach((r) => {
        const inflow = r.lump >= 0;
        g.append('text').attr('x', x(r.age) + bw).attr('y', -4).attr('text-anchor', 'middle').attr('font-size', 11)
          .attr('fill', inflow ? COLORS.quiet : '#9b59b6')
          .text(`${inflow ? '↓' : '↑'} ${lumpName(r)} ${inflow ? '+' : '−'}${c.compact(Math.abs(r.lump))}`);
      });

      g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
        .on('mousemove', (e) => {
          const age = Math.max(ages[0], Math.min(ages.at(-1), Math.floor(x.invert(d3.pointer(e)[0]))));
          const r = rows.find((d) => d.age === age);
          const inc = c.sources.filter((s) => (r.bySource[s.id] ?? 0) > 0).map((s) => `${escapeHtml(s.label)} ${c.money(r.bySource[s.id])}`);
          const fa = F?.byAge.find((d) => d.age === age);
          showTooltip(e, `<strong>${age} 歲</strong><br>基本支出 ${c.money(r.spending)}` +
            (r.costs > 0 ? `<br>保費 ${c.money(r.costs)}` : '') +
            (r.uplift > 0 ? `<br>醫療加成 ${c.money(r.uplift)}` : '') +
            (r.care > 0 ? `<br>長照 ${c.money(r.care)}` : '') +
            (r.extra > 0 ? `<br>自訂支出 ${c.money(r.extra)}` : '') +
            (inc.length ? `<br>${inc.join('<br>')}` : '<br>尚無年金或收入') +
            (r.lumps?.length ? `<br>${r.lumps.map((l) => `${escapeHtml(lumpLabel(l))} ${l.amount < 0 ? '−' : '+'}${c.money(Math.abs(l.amount))}`).join('<br>')}` : '') +
            `<br><strong>從資產提領 ${c.money(r.withdrawal)}</strong>` +
            (F && r.cutWithdrawal !== null
              ? `<br><span style="color:${CUT}">${Math.round((fa?.share ?? 0) * 100)}% 的路徑這一年要少花 ${c.money(F.cutAmount)}，提領降到 ${c.money(r.cutWithdrawal)}</span>`
              : F ? '<br>最後 15 年不打折' : ''));
        })
        .on('mouseleave', hideTooltip);
      ageAxis(g, x, ih);
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(c.compact));
    },
  };
}

const LUMP_NAMES = { li: '勞保一次金', lp: '勞退一次金' };
const lumpLabel = (l) => l.label ?? LUMP_NAMES[l.id] ?? '一次金';
function lumpName(r) {
  return (r.lumps ?? []).map(lumpLabel).join('＋');
}
