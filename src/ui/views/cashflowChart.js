import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const NEED = [
  { key: 'spending', label: '基本支出', color: '#c9d3df' },
  { key: 'costs', label: '健保／國保保費', color: '#9aa8b8' },
  { key: 'uplift', label: '老年醫療加成', color: '#f2b79a' },
  { key: 'care', label: '長照', color: '#d9825b' },
];
const INCOME_COLORS = { li: '#2f8f5b', np: '#62b386', lp: '#9fd3b4', other: '#c8e6d3' };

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
      const { svg, width, height } = card(root, {
        eyebrow: vm.titles?.v7.eyebrow ?? '',
        title: vm.titles?.v7.title ?? 'V7　每年的錢從哪裡來：支出、年金與從資產提領',
        hint: '今天的購買力。每個年齡兩根柱：左邊是當年需要的錢（基本支出、保費、醫療加成、長照），右邊綠色是年金收入；黑線 = 需要從投資組合提領的金額（需要 − 年金，不低於 0）。',
        height: 280,
      });
      const W = width();
      svg.attr('width', W);
      const iw = W - MARGIN.left - MARGIN.right;
      const ih = height - MARGIN.top - MARGIN.bottom - 22;
      const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top + 22})`);
      const ages = rows.map((r) => r.age);
      const x = d3.scaleLinear().domain([ages[0], ages.at(-1) + 1]).range([0, iw]);
      const band = iw / rows.length;
      const need = (r) => r.spending + r.costs + r.uplift + r.care;
      const yMax = d3.max(rows, (r) => Math.max(need(r), r.income)) || 1;
      const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]);
      g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));

      const bw = Math.max(1, band / 2 - 0.5);
      rows.forEach((r) => {
        const x0 = x(r.age);
        let acc = 0;
        for (const part of NEED) {
          const v = r[part.key];
          if (v <= 0) continue;
          g.append('rect').attr('x', x0).attr('width', bw).attr('y', y(acc + v)).attr('height', y(acc) - y(acc + v)).attr('fill', part.color);
          acc += v;
        }
        acc = 0;
        for (const s of c.sources) {
          const v = r.bySource[s.id] ?? 0;
          if (v <= 0) continue;
          g.append('rect').attr('x', x0 + bw).attr('width', bw).attr('y', y(acc + v)).attr('height', y(acc) - y(acc + v)).attr('fill', INCOME_COLORS[s.id] ?? '#c8e6d3');
          acc += v;
        }
      });
      g.append('path').datum(rows).attr('fill', 'none').attr('stroke', COLORS.ink).attr('stroke-width', 2)
        .attr('d', d3.line().curve(d3.curveStepAfter).x((r) => x(r.age)).y((r) => y(r.withdrawal)));
      const lumps = rows.filter((r) => r.lump > 0);
      lumps.forEach((r) => {
        g.append('text').attr('x', x(r.age) + bw).attr('y', 12).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', COLORS.quiet)
          .text(`↓ ${lumpName(r)} ${c.compact(r.lump)}`);
      });

      // legend
      const items = [...NEED.filter((p) => rows.some((r) => r[p.key] > 0)), ...c.sources.map((s) => ({ label: s.label, color: INCOME_COLORS[s.id] ?? '#c8e6d3' }))];
      const lg = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`).attr('font-size', 11);
      let lx = 0;
      items.forEach((it) => {
        lg.append('rect').attr('x', lx).attr('y', 0).attr('width', 10).attr('height', 10).attr('fill', it.color);
        const t = lg.append('text').attr('x', lx + 14).attr('y', 9).attr('fill', COLORS.ink).text(it.label);
        lx += 14 + (t.node().getComputedTextLength?.() || it.label.length * 11) + 14;
      });
      lg.append('line').attr('x1', lx).attr('x2', lx + 16).attr('y1', 5).attr('y2', 5).attr('stroke', COLORS.ink).attr('stroke-width', 2);
      lg.append('text').attr('x', lx + 20).attr('y', 9).attr('fill', COLORS.ink).text('從資產提領');

      g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
        .on('mousemove', (e) => {
          const age = Math.max(ages[0], Math.min(ages.at(-1), Math.floor(x.invert(d3.pointer(e)[0]))));
          const r = rows.find((d) => d.age === age);
          const inc = c.sources.filter((s) => (r.bySource[s.id] ?? 0) > 0).map((s) => `${s.label} ${c.money(r.bySource[s.id])}`);
          showTooltip(e, `<strong>${age} 歲</strong><br>基本支出 ${c.money(r.spending)}` +
            (r.costs > 0 ? `<br>保費 ${c.money(r.costs)}` : '') +
            (r.uplift > 0 ? `<br>醫療加成 ${c.money(r.uplift)}` : '') +
            (r.care > 0 ? `<br>長照 ${c.money(r.care)}` : '') +
            (inc.length ? `<br>${inc.join('<br>')}` : '<br>尚無年金') +
            (r.lump > 0 ? `<br>${lumpName(r)} ${c.money(r.lump)}` : '') +
            `<br><strong>從資產提領 ${c.money(r.withdrawal)}</strong>`);
        })
        .on('mouseleave', hideTooltip);
      ageAxis(g, x, ih);
      g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(c.compact));
    },
  };
}

const LUMP_NAMES = { li: '勞保一次金', lp: '勞退一次金' };
function lumpName(r) {
  const ids = r.lumpIds ?? ['li'];
  return ids.map((id) => LUMP_NAMES[id] ?? '一次金').join('＋');
}
