import * as d3 from 'd3';
import { card, COLORS, MARGIN, ageAxis, segmented, markStale } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

const STYLE = {
  steady: { color: COLORS.goal, width: 2, dash: '6 4' },
  original: { color: COLORS.ink, width: 1.75 },
  worstFirst: { color: COLORS.ruin, width: 2.5 },
  worstLast: { color: COLORS.blue, width: 2.2 },
};

/**
 * Return-order experiment: compare a naive fixed-CAGR FIRE calculator (`steady`)
 * against early vs late market crashes at intuitive real annualized return
 * levels (悲觀 4% / 中性 6% / 樂觀 8%), preserving recent real market volatility.
 */
export function createOrderExperiment(root) {
  let withdraw = true;
  let preset = null;
  let last = null;

  function draw() {
    const vm = last;
    if (!vm || root.offsetParent === null) return;
    const ex = vm.explore?.experiment;
    if (!ex) {
      card(root, { eyebrow: '報酬順序對照實驗', title: '目前的規劃年數比資料還長，沒有完整的歷史區間可以做這個實驗', hint: '' });
      return;
    }
    if (preset === null || !ex.byPreset.has(preset)) preset = ex.defaultPreset;
    const e = ex.byPreset.get(preset);
    const rateLabel = `${(e.annualized * 100).toFixed(1).replace(/\.0$/, '')}%`;
    const steadyEnd = e.orders.find((o) => o.id === 'steady')?.noWithdrawals.end ?? 0;

    const { svg, width, hintEl } = card(root, {
      eyebrow: '報酬順序對照實驗（為什麼固定年化計算機會騙人？）',
      title: e.text,
      hint: `四條線的平均年化報酬都是 ${rateLabel}（已扣通膨），只差有沒有股災波動與跌在什麼時候；切到「不提領」四條線終點會重合在 ${vm.compact(steadyEnd)}。`,
      details: `保留最近 ${e.years} 年真實市場（${e.startYear}–${e.startYear + e.years - 1}）的漲跌形狀與股災幅度，只把整體平均年化報酬平移成 4%／6%／8%（實質購買力）。紫色虛線是一般簡易 FIRE 計算機常用的「每年固定賺 ${rateLabel}」平滑假設，與橘紅線「早遇股災」直接對照，說明為何不能只看平均報酬。`,
      height: 290,
    });

    const ctl = document.createElement('div');
    ctl.className = 'view-toolbar';
    ctl.append(
      segmented(
        ex.presets.map((p) => [p.id, p.label]),
        preset,
        (v) => { preset = v; draw(); },
        '平均年化報酬假設',
      ),
      segmented(
        [[true, '每年提領'], [false, '不提領（對照組）']],
        withdraw,
        (v) => { withdraw = v; draw(); },
        '是否提領',
      ),
    );
    hintEl.after(ctl);

    const W = width();
    svg.attr('width', W);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = 290 - MARGIN.top - MARGIN.bottom - 34;
    const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    const key = withdraw ? 'withWithdrawals' : 'noWithdrawals';
    const x = d3.scaleLinear().domain([e.retireAge, e.retireAge + e.years]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, d3.max(e.orders, (o) => d3.max(o[key].balances)) || 1]).nice().range([ih, 0]);
    g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));

    const line = d3.line().x((_, i) => x(e.retireAge + i)).y((v) => y(v));
    // Draw steady & original first, then worstLast and worstFirst on top for clarity
    const drawOrder = ['original', 'steady', 'worstLast', 'worstFirst'];
    const ordered = drawOrder.map((id) => e.orders.find((o) => o.id === id)).filter(Boolean);

    for (const o of ordered) {
      const st = STYLE[o.id];
      const tipHtml =
        `<strong>${o.label}</strong><br>` +
        `起點（${e.retireAge} 歲）：${vm.money(e.savings)}<br>` +
        `頭 10 年年化 ${(o.early * 100).toFixed(1)}%<br>` +
        `${o[key].ruinAge !== null ? `${o[key].ruinAge} 歲就用完` : `${e.retireAge + e.years} 歲剩 ${vm.money(o[key].end)}`}`;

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

      if (o[key].ruinAge !== null) {
        const cross = d3.symbol().type(d3.symbolCross).size(75);
        g.append('path')
          .attr('d', cross)
          .attr('transform', `translate(${x(o[key].ruinAge)},${y(0)}) rotate(45)`)
          .attr('fill', st.color)
          .attr('stroke', '#fff')
          .attr('stroke-width', 1);
      }
    }

    // Starting-balance annotation
    g.append('circle').attr('cx', x(e.retireAge)).attr('cy', y(e.savings)).attr('r', 4).attr('fill', COLORS.ink).attr('stroke', '#fff').attr('stroke-width', 1.5);
    g.append('text').attr('x', x(e.retireAge) + 6).attr('y', Math.max(12, y(e.savings) - 6)).attr('font-size', 10.5).attr('fill', COLORS.quiet)
      .text(`起點 ${vm.compact(e.savings)}`);

    ageAxis(g, x, ih);
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));

    // Wrapping legend
    const legend = svg.append('g').attr('transform', `translate(${MARGIN.left},${290 - 20})`).attr('font-size', 11);
    let lx = 0;
    let ly = 0;
    for (const o of ordered) {
      const st = STYLE[o.id];
      const item = legend.append('g');
      item.append('line').attr('x1', 0).attr('x2', 16).attr('y1', -4).attr('y2', -4)
        .attr('stroke', st.color).attr('stroke-width', st.width).attr('stroke-dasharray', st.dash ?? null);
      const shortName = o.id === 'steady'
        ? `一般計算機（每年固定 ${rateLabel}）`
        : o.label.replace(/（.*）/, '');
      const t = item.append('text').attr('x', 20).attr('y', 0).attr('fill', COLORS.ink).text(shortName);
      const w = 20 + (t.node()?.getComputedTextLength?.() ?? 90);
      if (lx > 0 && lx + w > W - MARGIN.left - 8) { lx = 0; ly += 16; }
      item.attr('transform', `translate(${lx},${ly})`);
      lx += w + 14;
    }
    if (ly > 0) svg.attr('height', 290 + ly);
  }

  return {
    update(vm) {
      last = vm;
      markStale(root, !vm.explore);
      if (vm.explore) draw();
    },
  };
}
