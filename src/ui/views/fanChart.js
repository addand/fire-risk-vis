import * as d3 from 'd3';
import { card, sizeHiDpiCanvas, COLORS, MARGIN, ageAxis, shadeSpans, previousOf, GHOST, pathNearQuantile } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V1: Goal-Aware Asset Fan Chart (Hybrid Canvas + SVG).
 * - Canvas layer: renders up to 2,000 ensemble trajectories ("顯示所有路徑")
 *   and V6-brushed path bundles at 60 FPS without bloating the SVG DOM.
 * - SVG layer: persistent sub-layers with smooth D3 transitions for quantile
 *   bands, interactive HOPs (Hypothetical Outcome Plots, Hullman et al. 2015),
 *   direct-manipulation retirement-age handle, and zero-teardown hover linking.
 */
export function createFanChart(root, highlight, controller = null) {
  let vm = null;
  let prev = null;
  let highlighted = null;
  let showAll = false;
  let mode = 'focus'; // 'focus' | 'full'
  let picked = null;

  // HOPs state (Hypothetical Outcome Plots)
  let hopsPlaying = false;
  let hopsTimer = null;
  let hopsOrder = [];
  let hopsIdx = 0;
  let hopsStats = { total: 0, ruined: 0 };
  let hopsCurrent = null;

  // Persistent geometry & layer refs for zero-teardown incremental updates
  let state = null;

  function stopHops(silent = false) {
    hopsPlaying = false;
    if (hopsTimer) {
      clearInterval(hopsTimer);
      hopsTimer = null;
    }
    if (!silent) {
      updateHopsButton();
      drawHopsLayer();
    }
  }

  function startHops() {
    if (!vm?.fan?.paths?.length) return;
    const n = vm.fan.paths.length;
    // deterministic Fisher-Yates shuffle so playback mixes survivors & failures realistically
    const rand = d3.randomLcg(20261220);
    hopsOrder = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [hopsOrder[i], hopsOrder[j]] = [hopsOrder[j], hopsOrder[i]];
    }
    hopsIdx = 0;
    hopsStats = { total: 0, ruined: 0 };
    hopsPlaying = true;
    updateHopsButton();
    stepHops();
    hopsTimer = setInterval(() => {
      if (root.offsetParent === null) { stopHops(); return; }
      stepHops();
    }, 680);
  }

  function stepHops() {
    if (!vm || !hopsOrder.length) return;
    const id = hopsOrder[hopsIdx % hopsOrder.length];
    hopsIdx += 1;
    const p = vm.fan.paths[id];
    if (!p) return;
    hopsCurrent = p;
    hopsStats.total += 1;
    if (p.ruinAge !== null) hopsStats.ruined += 1;
    drawHopsLayer();
  }

  function updateHopsButton() {
    const btn = root.querySelector('.hops-btn');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(hopsPlaying));
    btn.textContent = hopsPlaying ? '⏸ 暫停輪播 (HOPs)' : '▶ 輪播真實路徑 (HOPs)';
  }

  function drawCanvas() {
    if (!state || !vm) return;
    const { canvas, W, height, iw, ih, x, y } = state;
    const f = vm.fan;
    const ctx = sizeHiDpiCanvas(canvas, W, height);
    const group = highlight.group;
    if (!showAll && !group) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(MARGIN.left, MARGIN.top, iw, ih + 1);
    ctx.clip();
    ctx.translate(MARGIN.left, MARGIN.top);
    ctx.lineJoin = 'round';

    const yTopVal = y.domain()[1];
    const drawPath = (p, color, width, alpha) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      const vals = p.values;
      for (let t = 0; t < vals.length; t++) {
        const px = x(f.startAge + t);
        const py = y(Math.max(0, Math.min(vals[t], yTopVal)));
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    if (showAll) {
      const baseAlpha = f.paths.length > 500 ? 0.08 : 0.28;
      // survivors first
      for (const p of f.paths) {
        if (p.ruinAge !== null) continue;
        drawPath(p, COLORS.ink, 0.75, group ? baseAlpha * 0.45 : baseAlpha);
      }
      // ruined paths on top
      for (const p of f.paths) {
        if (p.ruinAge === null) continue;
        drawPath(p, COLORS.ruin, 1.0, group ? 0.16 : 0.45);
      }
    }

    if (group) {
      const members = f.paths.filter((p) => group.ids.has(p.id));
      const alpha = members.length > 400 ? 0.14 : members.length > 100 ? 0.24 : 0.42;
      for (const p of members) {
        if (p.ruinAge === null) drawPath(p, COLORS.goal, 1.0, alpha);
      }
      for (const p of members) {
        if (p.ruinAge !== null) drawPath(p, COLORS.ruin, 1.2, Math.min(0.65, alpha * 1.8));
      }
    }
    ctx.restore();
  }

  function drawHopsLayer() {
    if (!state || !vm) return;
    const { hopsLayer, x, y } = state;
    const f = vm.fan;
    hopsLayer.selectAll('*').remove();
    const hudEl = root.querySelector('.hops-hud');
    if (!hopsPlaying || !hopsCurrent) {
      if (hudEl) { hudEl.hidden = true; hudEl.textContent = ''; }
      return;
    }

    const p = hopsCurrent;
    const yTopVal = y.domain()[1];
    const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.max(0, Math.min(v, yTopVal)))]);
    const isRuin = p.ruinAge !== null;
    const stroke = isRuin ? COLORS.ruin : COLORS.ink;

    const path = hopsLayer.append('path')
      .attr('d', d3.line()(pts))
      .attr('fill', 'none')
      .attr('stroke', stroke)
      .attr('stroke-width', 2.4)
      .attr('stroke-opacity', 0.92);

    const len = path.node()?.getTotalLength?.() ?? 0;
    if (len > 0) {
      path
        .attr('stroke-dasharray', `${len} ${len}`)
        .attr('stroke-dashoffset', len)
        .transition().duration(360).ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0);
    }

    if (isRuin) {
      const cross = d3.symbol().type(d3.symbolCross).size(110);
      hopsLayer.append('path')
        .attr('d', cross)
        .attr('transform', `translate(${x(p.ruinAge)},${y(0)}) rotate(45)`)
        .attr('fill', COLORS.ruin)
        .attr('stroke', '#fff')
        .attr('stroke-width', 1.2);
    }

    if (hudEl) {
      hudEl.hidden = false;
      hudEl.className = `hops-hud ${isRuin ? 'is-ruin' : 'is-ok'}`;
      hudEl.textContent = `抽樣 #${hopsStats.total}：撐過 ${hopsStats.total - hopsStats.ruined}・耗盡 ${hopsStats.ruined}（本次 ${isRuin ? `${p.ruinAge} 歲耗盡` : '撐過全期'}）`;
    }
  }

  function drawHighlightLayer() {
    if (!state || !vm) return;
    const { hlLayer, iw, x, y } = state;
    const f = vm.fan;
    hlLayer.selectAll('*').remove();

    const group = highlight.group;
    if (group) {
      hlLayer.append('text')
        .attr('x', 6).attr('y', hopsPlaying ? 40 : 16)
        .attr('font-size', 11.5).attr('font-weight', 600).attr('fill', COLORS.goal)
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3)
        .attr('pointer-events', 'none')
        .text(group.label);
    }

    if (highlighted !== null && f.paths[highlighted]) {
      const p = f.paths[highlighted];
      const yTopVal = y.domain()[1];
      const pts = Array.from(p.values, (v, t) => [x(f.startAge + t), y(Math.max(0, Math.min(v, yTopVal)))]);
      hlLayer.append('path')
        .attr('d', d3.line()(pts))
        .attr('fill', 'none')
        .attr('stroke', p.ruinAge ? COLORS.ruin : COLORS.ink)
        .attr('stroke-width', 2.4)
        .attr('pointer-events', 'none');
      hlLayer.append('text')
        .attr('x', 6).attr('y', group ? 56 : hopsPlaying ? 40 : 18)
        .attr('font-size', 11.5).attr('font-weight', 700)
        .attr('fill', p.ruinAge ? COLORS.ruin : COLORS.ink)
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3.5)
        .attr('pointer-events', 'none')
        .text(
          (picked && picked.id === highlighted
            ? `最接近 ${picked.age} 歲 ${picked.key.toUpperCase()} 的真實路徑`
            : p.startYear ? `${p.startYear} 年退休` : `路徑 #${p.id + 1}`) +
          (p.ruinAge ? `（${p.ruinAge} 歲耗盡）` : '（撐過全期）'),
        );
    }

    if (group || (highlighted !== null && f.paths[highlighted])) {
      const btn = hlLayer.append('g').attr('class', 'clear-sel').attr('role', 'button').attr('tabindex', 0)
        .attr('transform', `translate(${iw - 74},${-2})`).style('cursor', 'pointer');
      btn.append('rect').attr('width', 74).attr('height', 22).attr('rx', 11).attr('fill', '#fff').attr('stroke', COLORS.axis);
      btn.append('text').attr('x', 37).attr('y', 15).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', COLORS.ink).text('清除選取');
      const clear = () => { picked = null; highlight.setGroup(null); highlight.set(null); };
      btn.on('click', clear).on('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clear(); } });
    }
  }

  // Zero-teardown listeners! Hovering V2/V3/V6 never wipes V1's SVG.
  highlight.on((id) => {
    highlighted = id;
    if (!picked || picked.id !== id) picked = null;
    drawHighlightLayer();
  });
  highlight.onGroup(() => {
    drawCanvas();
    drawHighlightLayer();
  });

  function draw(animate = false) {
    if (!vm || root.offsetParent === null) return;
    const f = vm.fan;
    const shortHint = '深藍 = 50% 區間、淺藍 = 90%、粗線 = 中位數。點圖看真實路徑，或按「輪播真實路徑」體驗單次抽樣。';
    const fullDetails =
      `深色帶 = 中間 50% 路徑，淺色帶 = 中間 90%，粗線 = 各年齡中位數（並非單一真實人生軌跡）。` +
      `碰到 0 代表資金耗盡。${prev ? '灰色虛線 = 上一次設定的中位數。' : ''}` +
      (f.accumulating ? `紫色區域是存錢期（${f.startAge}–${f.retireAge - 1} 歲每年存入），可左右拖曳紫色退休線直接調整退休年齡。` : '') +
      `開啟「輪播真實路徑 (HOPs)」會逐條播放真實模擬路徑，直覺呈現波動與尾端耗盡風險（Hullman et al., TVCG 2015）。`;

    const height = 290;
    const W = Math.max(260, root.clientWidth - 32);
    const iw = W - MARGIN.left - MARGIN.right;
    const ih = height - MARGIN.top - MARGIN.bottom;

    const x = d3.scaleLinear().domain([f.startAge, f.endAge]).range([0, iw]);
    const fullMax = d3.max(f.bands, (d) => d.p95) || 1;
    const focusMax = Math.max(f.savings * 2, f.firstWithdrawal * 6, 1);
    const capped = mode === 'focus' && fullMax > focusMax;
    const yMax = capped ? focusMax : fullMax;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([ih, 0]).clamp(true);

    // Reuse existing SVG scaffold if width matches and structure exists (enables smooth D3 transitions!)
    const canReuse = state && state.W === W && root.querySelector('svg.chart-svg-overlay');
    if (!canReuse) {
      const built = card(root, {
        eyebrow: vm.titles?.v1.eyebrow ?? '資產區間帶',
        title: vm.titles?.v1.title ?? '各年齡的資產分布',
        hint: shortHint,
        details: fullDetails,
        height,
        hybridCanvas: true,
      });

      const toolbar = document.createElement('div');
      toolbar.className = 'view-toolbar';

      const modes = document.createElement('div');
      modes.className = 'view-modes';
      for (const [m, text] of [['focus', '放大下行'], ['full', '完整金額']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'seg';
        b.dataset.mode = m;
        b.textContent = text;
        b.setAttribute('aria-pressed', String(mode === m));
        b.addEventListener('click', () => { mode = m; draw(true); });
        modes.append(b);
      }

      const hopsBtn = document.createElement('button');
      hopsBtn.type = 'button';
      hopsBtn.className = 'seg hops-btn';
      hopsBtn.setAttribute('aria-pressed', String(hopsPlaying));
      hopsBtn.textContent = hopsPlaying ? '⏸ 暫停輪播 (HOPs)' : '▶ 輪播真實路徑 (HOPs)';
      hopsBtn.addEventListener('click', () => (hopsPlaying ? stopHops() : startHops()));

      const toggle = document.createElement('label');
      toggle.className = 'view-option';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = showAll;
      box.addEventListener('change', () => { showAll = box.checked; drawCanvas(); });
      toggle.append(box, ' 顯示全部路徑');

      const hopsHud = document.createElement('span');
      hopsHud.className = 'hops-hud';
      hopsHud.hidden = true;

      toolbar.append(modes, hopsBtn, toggle, hopsHud);
      built.hintEl.after(toolbar);

      built.svg.attr('width', W);
      const g = built.svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
      const shadeLayer = g.append('g').attr('class', 'shade-layer');
      const gridLayer = g.append('g').attr('class', 'grid-layer');
      const bandLayer = g.append('g').attr('class', 'band-layer');
      const band90 = bandLayer.append('path').attr('fill', COLORS.blueLight);
      const band50 = bandLayer.append('path').attr('fill', COLORS.blueMid);
      const ghostPath = bandLayer.append('path').attr('fill', 'none').attr('stroke', GHOST).attr('stroke-width', 1.8).attr('stroke-dasharray', '5 4');
      const ghostLabel = bandLayer.append('text').attr('text-anchor', 'end').attr('font-size', 11).attr('fill', GHOST);
      const medianPath = bandLayer.append('path').attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2.5);
      const refLayer = g.append('g').attr('class', 'ref-layer');
      const hopsLayer = g.append('g').attr('class', 'hops-layer').attr('pointer-events', 'none');
      const axisLayer = g.append('g').attr('class', 'axis-layer');
      const crossLayer = g.append('g').attr('class', 'cross-layer');
      const hlLayer = g.append('g').attr('class', 'hl-layer');
      const handleLayer = g.append('g').attr('class', 'handle-layer');

      state = {
        ...built,
        W, iw, ih, x, y, g,
        shadeLayer, gridLayer, band90, band50, ghostPath, ghostLabel, medianPath,
        refLayer, hopsLayer, axisLayer, crossLayer, hlLayer, handleLayer,
      };
    } else {
      // Update header text & button states in place
      const titleEl = root.querySelector('.card-title-row h3');
      if (titleEl) titleEl.textContent = vm.titles?.v1.title ?? '各年齡的資產分布';
      root.querySelectorAll('.view-modes .seg[data-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      });
      state.x = x;
      state.y = y;
    }

    const { shadeLayer, gridLayer, band90, band50, ghostPath, ghostLabel, medianPath, refLayer, axisLayer, crossLayer, handleLayer } = state;
    const t = animate ? d3.transition().duration(260).ease(d3.easeCubicOut) : null;

    // 1. Shades
    shadeLayer.selectAll('*').remove();
    shadeSpans(shadeLayer, x, ih, { incomeAge: f.incomeAge, uplift: f.uplift, startAge: f.retireAge ?? f.startAge });
    if (f.accumulating) {
      shadeLayer.append('rect').attr('x', 0).attr('width', Math.max(0, x(f.retireAge) - x(f.startAge))).attr('y', 0).attr('height', ih)
        .attr('fill', COLORS.goal).attr('opacity', 0.05);
      shadeLayer.append('text').attr('x', x(f.startAge) + 4).attr('y', 12).attr('font-size', 11).attr('fill', COLORS.goal).text('存錢期');
    }

    // 2. Grid & Axes
    gridLayer.selectAll('*').remove();
    gridLayer.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    axisLayer.selectAll('*').remove();
    ageAxis(axisLayer, x, ih);
    axisLayer.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));

    // 3. Bands & Median with smooth D3 transitions
    const area = (lo, hi) => d3.area().x((d) => x(d.age)).y0((d) => y(d[lo])).y1((d) => y(d[hi]));
    const medLine = d3.line().x((d) => x(d.age)).y((d) => y(d.p50));

    if (t && band90.attr('d')) {
      band90.datum(f.bands).transition(t).attr('d', area('p5', 'p95'));
      band50.datum(f.bands).transition(t).attr('d', area('p25', 'p75'));
      medianPath.datum(f.bands).transition(t).attr('d', medLine);
    } else {
      band90.datum(f.bands).attr('d', area('p5', 'p95'));
      band50.datum(f.bands).attr('d', area('p25', 'p75'));
      medianPath.datum(f.bands).attr('d', medLine);
    }

    if (prev) {
      const [lo, hi] = x.domain();
      const pts = prev.filter((d) => d.age >= lo && d.age <= hi);
      if (pts.length > 1) {
        const top = y.domain()[1];
        ghostPath.datum(pts).attr('visibility', 'visible')
          .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(Math.min(d.p50, top))));
        const last = pts.at(-1);
        ghostLabel.attr('visibility', 'visible').attr('x', x(last.age) - 4).attr('y', y(Math.min(last.p50, top)) - 6).text('改之前');
      } else {
        ghostPath.attr('visibility', 'hidden');
        ghostLabel.attr('visibility', 'hidden');
      }
    } else {
      ghostPath.attr('visibility', 'hidden');
      ghostLabel.attr('visibility', 'hidden');
    }

    // 4. Reference lines & ruin floor
    refLayer.selectAll('*').remove();
    if (capped) {
      refLayer.append('text').attr('x', iw).attr('y', 12).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.quiet)
        .text(`↑ 裁切於 ${vm.compact(y.domain()[1])}（最高 P95 ${vm.compact(fullMax)}）`);
    }
    if (f.display === 'real') {
      const refs = [
        { v: f.savings, text: f.accumulating ? '退休資產中位' : '退休資產' },
        { v: f.firstWithdrawal * 5, text: '約 5 年提領' },
      ].filter((r) => r.v > 0 && r.v < y.domain()[1]);
      for (const r of refs) {
        refLayer.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(r.v)).attr('y2', y(r.v))
          .attr('stroke', r.text.startsWith('退休') ? COLORS.ink : COLORS.ruin).attr('stroke-opacity', 0.38).attr('stroke-dasharray', '2 4');
        refLayer.append('text').attr('x', 4).attr('y', y(r.v) - 3).attr('font-size', 10).attr('fill', COLORS.quiet).text(r.text);
      }
    }
    refLayer.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', COLORS.ruin).attr('stroke-width', 1.5);
    refLayer.append('text').attr('x', iw).attr('y', y(0) - 4).attr('text-anchor', 'end').attr('font-size', 10.5).attr('fill', COLORS.ruin).text('資金耗盡');
    if (f.checkAge) {
      refLayer.append('line').attr('x1', x(f.checkAge)).attr('x2', x(f.checkAge)).attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.ink).attr('stroke-dasharray', '2 3').attr('stroke-opacity', 0.6);
    }

    // 5. Crosshair & click-to-pick real path
    crossLayer.selectAll('*').remove();
    const cross = crossLayer.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.axis).attr('visibility', 'hidden');
    crossLayer.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent').style('cursor', 'crosshair')
      .on('mousemove', (e) => {
        const age = Math.round(x.invert(d3.pointer(e)[0]));
        const b = f.bands.find((d) => d.age === age);
        if (!b) return;
        cross.attr('x1', x(age)).attr('x2', x(age)).attr('visibility', 'visible');
        showTooltip(e, `<strong>${age} 歲</strong><br>中位數 ${vm.money(b.p50)}<br>50% 區間 ${vm.money(b.p25)} – ${vm.money(b.p75)}<br>90% 區間 ${vm.money(b.p5)} – ${vm.money(b.p95)}<br><small>點一下查看最接近此處的真實路徑</small>`);
      })
      .on('mouseleave', () => { cross.attr('visibility', 'hidden'); hideTooltip(); })
      .on('click', (e) => {
        const [mx, my] = d3.pointer(e);
        const age = Math.round(x.invert(mx));
        const b = f.bands.find((d) => d.age === age);
        if (!b) return;
        const v = y.invert(my);
        const key = ['p5', 'p25', 'p50', 'p75', 'p95'].reduce((a, k) => (Math.abs(b[k] - v) < Math.abs(b[a] - v) ? k : a), 'p50');
        const id = pathNearQuantile(f, age, key);
        if (id === null) return;
        picked = { id, key, age };
        highlight.set(id);
      });

    // 6. Direct Manipulation Handle: drag purple retirement-age line
    handleLayer.selectAll('*').remove();
    if (controller && f.retireAge >= f.startAge && f.retireAge < f.endAge) {
      const minRetire = Math.max(vm.inputs.currentAge, f.startAge);
      const maxRetire = Math.max(minRetire, f.endAge - 5);
      let dragAge = f.retireAge;
      const hg = handleLayer.append('g')
        .attr('class', 'direct-handle')
        .attr('transform', `translate(${x(f.retireAge)},0)`)
        .style('cursor', 'ew-resize');
      hg.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', COLORS.goal).attr('stroke-width', 1.8);
      hg.append('line').attr('y1', 0).attr('y2', ih).attr('stroke', 'transparent').attr('stroke-width', 14);
      const pill = hg.append('g').attr('transform', `translate(0,${ih - 22})`);
      pill.append('rect').attr('x', -38).attr('y', -10).attr('width', 76).attr('height', 20).attr('rx', 10)
        .attr('fill', COLORS.goal).attr('stroke', '#fff').attr('stroke-width', 1.5);
      const pillText = pill.append('text').attr('text-anchor', 'middle').attr('y', 4).attr('font-size', 10.5).attr('font-weight', 600).attr('fill', '#fff')
        .text(`⇄ ${f.retireAge} 歲退`);

      hg.call(
        d3.drag()
          .on('drag', (e) => {
            const clampedX = Math.max(x(minRetire), Math.min(x(maxRetire), e.x));
            dragAge = Math.max(minRetire, Math.min(maxRetire, Math.round(x.invert(clampedX))));
            hg.attr('transform', `translate(${x(dragAge)},0)`);
            pillText.text(`⇄ ${dragAge} 歲退`);
          })
          .on('end', () => {
            if (dragAge !== vm.inputs.retireAge) controller.update({ retireAge: dragAge });
          }),
      );
    }

    drawCanvas();
    drawHighlightLayer();
    drawHopsLayer();
  }

  const sameMedian = (a, b) => a.length === b.length && a.every((d, i) => d.age === b[i].age && d.p50 === b[i].p50);
  return {
    update(next) {
      const isNewData = vm !== next;
      const before = previousOf(vm, next, (v) => v.fan.bands);
      if (before && !sameMedian(before, next.fan.bands)) prev = before;
      else if (!before && isNewData) prev = null;
      vm = next;
      if (isNewData && hopsPlaying) {
        // Refresh HOPs pool against new paths while keeping playback alive
        stopHops(true);
        draw(true);
        startHops();
        return;
      }
      draw(isNewData);
    },
    stopHops: () => stopHops(),
  };
}
