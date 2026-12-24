import * as d3 from 'd3';
import { card, COLORS, axisBreak, pruneOverlappingTicks } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V5: stress tests as two aligned views (review P1): on the left the change
 * in success rate against the baseline (percentage points, a dumbbell), on the
 * right the terminal balance (median, middle 50%, middle 90%) on its own axis.
 * Rows are grouped by kind and sorted by impact. The terminal axis is set by
 * the ordinary scenarios; a scenario far beyond it (e.g. the best 3 years in
 * history) is cut at the edge with an arrow instead of squeezing every other row.
 */
export function createScenarioChart(root) {
  return {
    update(vm) {
      if (root.offsetParent === null) return;
      const groups = vm.scenarios.groups ?? [{ id: 'base', label: null, rows: vm.scenarios.rows }];
      const rowH = 30;
      const headH = 22;
      const items = [];
      let yPos = 0;
      for (const g of groups) {
        if (g.label) { items.push({ kind: 'head', label: g.label, y: yPos }); yPos += headH; }
        for (const r of g.rows) { items.push({ kind: 'row', row: r, y: yPos }); yPos += rowH; }
      }
      const marginTop = 24;
      const marginBottom = 34;
      const { svg, width, hintEl } = card(root, {
        eyebrow: vm.titles?.v5.eyebrow ?? '壓力測試',
        title: vm.titles?.v5.title ?? '不同市場情境下的期末資產',
        hint: '每一列都是「假設真的遇到」時的結果，不是發生的機率。左圖 = 成功率比「一般」少多少；右圖 = 期末資產中位數與 50%／90% 區間。',
        details: '條件式結果：假設真的遇到這個情境，不是發生機率，也不算進頁首成功率。歷史事件只把退休第 1 年（新台幣升值是頭 2 年）換成當年的真實報酬，之後照原本的路徑走；提領照常、每年再平衡。右圖點 = 中位數、粗段 = 中間 50%、細段 = 中間 90%，超出軸範圍以箭頭標示。同一組內依影響排序。',
        height: marginTop + marginBottom + yPos,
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
      const margin = { top: marginTop, right: 26, bottom: marginBottom, left: W < 440 ? 168 : 196 };
      const iw = Math.max(200, W - margin.left - margin.right);
      const gap = 30;
      const leftW = Math.max(96, Math.min(220, Math.round((iw - gap) * 0.44)));
      const rightW = Math.max(96, iw - leftW - gap);
      const leftTicks = Math.max(2, Math.min(5, Math.floor(leftW / 46)));
      const rightTicks = Math.max(2, Math.min(4, Math.floor(rightW / 56)));
      const compactAxis = (v) => (v === 0 ? '0' : vm.compact(v).replace(/\.0([萬億])/, '$1'));
      const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
      const rows = items.filter((i) => i.kind === 'row').map((i) => i.row);
      const base = rows[0];

      // left: success rate, baseline as a reference line
      const minS = Math.min(...rows.map((r) => r.successRate), base.successRate);
      const sx = d3.scaleLinear().domain([Math.max(0, Math.floor(minS * 10) / 10 - 0.05), 1]).range([0, leftW]);
      // right: terminal balance, axis set by ordinary rows (exclude rows whose P95 is far above the rest)
      const p95s = rows.map((r) => r.terminal.p95).sort(d3.ascending);
      const typical = d3.quantile(p95s, 0.5) || 1;
      const capCandidates = rows.map((r) => r.terminal.p95).filter((v) => v <= typical * 3);
      const xMax = Math.max(d3.max(capCandidates) || 1, d3.max(rows, (r) => r.terminal.p50) || 1);
      const x = d3.scaleLinear().domain([0, xMax]).nice(rightTicks).range([0, rightW]).clamp(true);
      const R = g.append('g').attr('transform', `translate(${leftW + gap},0)`);

      g.append('text').attr('x', 0).attr('y', -8).attr('font-size', 11).attr('fill', COLORS.quiet).text('假設遇到時的成功率（虛線 = 一般）');
      R.append('text').attr('x', 0).attr('y', -8).attr('font-size', 11).attr('fill', COLORS.quiet).text('期末資產');
      g.append('line').attr('x1', sx(base.successRate)).attr('x2', sx(base.successRate)).attr('y1', 0).attr('y2', yPos)
        .attr('stroke', COLORS.axis).attr('stroke-dasharray', '3 3');
      R.append('g').attr('class', 'grid').attr('transform', `translate(0,${yPos})`)
        .call(d3.axisBottom(x).ticks(rightTicks).tickSize(-yPos).tickFormat(''));

      for (const it of items) {
        if (it.kind === 'head') {
          g.append('text').attr('x', -margin.left + 4).attr('y', it.y + 15).attr('font-size', 11.5).attr('font-weight', 700).attr('fill', COLORS.quiet).text(it.label);
          continue;
        }
        const r = it.row;
        const cy = it.y + rowH / 2;
        const row = g.append('g')
          .on('mouseenter', (e) => showTooltip(e, `<strong>${r.label}</strong><br>成功率 ${(r.successRate * 100).toFixed(1)}%${r === base ? '' : `（${r.deltaPp > 0 ? '+' : r.deltaPp < 0 ? '−' : ''}${Math.abs(r.deltaPp).toFixed(1)} 個百分點）`}<br>耗盡 ${(r.failedShare * 100).toFixed(1)}%<br>期末中位數 ${vm.money(r.terminal.p50)}<br>90% 區間 ${vm.money(r.terminal.p5)} – ${vm.money(r.terminal.p95)}`))
          .on('mouseleave', hideTooltip);
        row.append('rect').attr('x', -margin.left).attr('y', it.y).attr('width', W).attr('height', rowH).attr('fill', r === base ? COLORS.shade : 'transparent');
        row.append('text').attr('x', -10).attr('y', cy + 4).attr('text-anchor', 'end').attr('font-size', 12).attr('fill', COLORS.ink)
          .attr('font-weight', r === base ? 700 : 400).text(r.label);
        // dumbbell: baseline → this scenario
        if (r !== base) {
          row.append('line').attr('x1', sx(base.successRate)).attr('x2', sx(r.successRate)).attr('y1', cy).attr('y2', cy)
            .attr('stroke', r.successRate < base.successRate ? COLORS.ruin : COLORS.blue).attr('stroke-width', 3).attr('stroke-opacity', 0.6);
        }
        row.append('circle').attr('cx', sx(r.successRate)).attr('cy', cy).attr('r', 5)
          .attr('fill', r === base ? COLORS.ink : r.successRate < base.successRate ? COLORS.ruin : COLORS.blue);
        const sign = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0');
        const label = r === base ? `${Math.round(r.successRate * 100)}%` : `${Math.round(r.successRate * 100)}%（${sign(Math.round(r.deltaPp))}）`;
        const lx = sx(r.successRate);
        const leftSide = lx > leftW * 0.6;
        row.append('text').attr('x', leftSide ? lx - 9 : lx + 9).attr('y', cy - 7).attr('text-anchor', leftSide ? 'end' : 'start')
          .attr('font-size', 10.5).attr('fill', COLORS.quiet).text(label);

        // terminal interval
        const rr = R.append('g');
        rr.append('line').attr('x1', x(r.terminal.p5)).attr('x2', x(r.terminal.p95)).attr('y1', cy).attr('y2', cy).attr('stroke', COLORS.blueMid).attr('stroke-width', 2);
        rr.append('line').attr('x1', x(r.terminal.p25)).attr('x2', x(r.terminal.p75)).attr('y1', cy).attr('y2', cy).attr('stroke', COLORS.blue).attr('stroke-width', 6).attr('stroke-linecap', 'round');
        rr.append('circle').attr('cx', x(r.terminal.p50)).attr('cy', cy).attr('r', 4.5).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 2);
        if (r.terminal.p95 > xMax) {
          rr.append('path').attr('d', `M${rightW - 2},${cy - 5}L${rightW + 6},${cy}L${rightW - 2},${cy + 5}Z`).attr('fill', COLORS.blueMid);
          rr.append('text').attr('x', rightW).attr('y', cy - 8).attr('text-anchor', 'end').attr('font-size', 10).attr('fill', COLORS.quiet)
            .text(`P95 ${vm.compact(r.terminal.p95)}`);
        }
      }
      const leftAxis = g.append('g').attr('class', 'axis').attr('transform', `translate(0,${yPos})`)
        .call(d3.axisBottom(sx).ticks(leftTicks).tickFormat(d3.format('.0%')));
      pruneOverlappingTicks(leftAxis, 8);
      if (sx.domain()[0] > 0) axisBreak(g, { vertical: false, at: yPos });
      const rightAxis = R.append('g').attr('class', 'axis').attr('transform', `translate(0,${yPos})`)
        .call(d3.axisBottom(x).ticks(rightTicks).tickFormat(compactAxis));
      pruneOverlappingTicks(rightAxis, 8);
    },
  };
}
