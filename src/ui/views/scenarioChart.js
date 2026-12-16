import * as d3 from 'd3';
import { card, COLORS } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/** V5: terminal balance point + interval per stress scenario (conditional results). */
export function createScenarioChart(root) {
  return {
    update(vm) {
      const rows = vm.scenarios.rows;
      const rowH = 34;
      const margin = { top: 10, right: 90, bottom: 34, left: 230 };
      const { svg, width, hintEl } = card(root, {
        eyebrow: vm.titles?.v5.eyebrow ?? '',
        title: vm.titles?.v5.title ?? 'V5　壓力測試：不同市場情境下的期末資產',
        hint: '條件式結果：假設退休頭幾年真的遇到這段歷史，不是發生機率，也不算進頁首的成功率。點 = 中位數，粗段 = 中間 50%，細段 = 中間 90%，列尾是成功率；0 左側的橘色短條長度 = 耗盡比例。',
        height: margin.top + margin.bottom + rows.length * rowH,
      });
      if (vm.scenarios.conclusion?.length) {
        const c = document.createElement('p');
        c.className = 'conclusion';
        for (const seg of vm.scenarios.conclusion) {
          const n = document.createElement(seg.strong ? 'strong' : 'span');
          n.textContent = seg.text;
          c.append(n);
        }
        hintEl.after(c);
      }
      const W = width();
      svg.attr('width', W);
      const iw = W - margin.left - margin.right;
      const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
      const xMax = d3.max(rows, (r) => r.terminal.p95) || 1;
      const x = d3.scaleLinear().domain([0, xMax]).nice().range([0, iw]);
      const yy = (i) => i * rowH + rowH / 2;
      g.append('g').attr('class', 'grid').attr('transform', `translate(0,${rows.length * rowH})`)
        .call(d3.axisBottom(x).ticks(5).tickSize(-rows.length * rowH).tickFormat(''));
      rows.forEach((r, i) => {
        const row = g.append('g')
          .on('mouseenter', (e) => showTooltip(e, `<strong>${r.label}</strong><br>成功率 ${(r.successRate * 100).toFixed(1)}%<br>期末中位數 ${vm.money(r.terminal.p50)}<br>90% 區間 ${vm.money(r.terminal.p5)} – ${vm.money(r.terminal.p95)}`))
          .on('mouseleave', hideTooltip);
        row.append('rect').attr('x', -margin.left).attr('y', i * rowH).attr('width', W).attr('height', rowH).attr('fill', 'transparent');
        row.append('text').attr('x', -44).attr('y', yy(i) + 4).attr('text-anchor', 'end').attr('font-size', 12).attr('fill', COLORS.ink).text(r.label);
        row.append('line').attr('x1', x(r.terminal.p5)).attr('x2', x(r.terminal.p95)).attr('y1', yy(i)).attr('y2', yy(i)).attr('stroke', COLORS.blueMid).attr('stroke-width', 2);
        row.append('line').attr('x1', x(r.terminal.p25)).attr('x2', x(r.terminal.p75)).attr('y1', yy(i)).attr('y2', yy(i)).attr('stroke', COLORS.blue).attr('stroke-width', 6).attr('stroke-linecap', 'round');
        row.append('circle').attr('cx', x(r.terminal.p50)).attr('cy', yy(i)).attr('r', 5).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2);
        if (r.failedShare > 0) {
          row.append('rect').attr('x', -Math.max(2, r.failedShare * 34) - 4).attr('y', yy(i) - 4).attr('width', Math.max(2, r.failedShare * 34)).attr('height', 8).attr('fill', COLORS.ruin);
        }
        row.append('text').attr('x', iw + 8).attr('y', yy(i) + 4).attr('font-size', 12).attr('fill', COLORS.quiet).text(`成功率 ${(r.successRate * 100).toFixed(0)}%`);
      });
      g.append('g').attr('class', 'axis').attr('transform', `translate(0,${rows.length * rowH})`).call(d3.axisBottom(x).ticks(5).tickFormat(vm.compact));
    },
  };
}
