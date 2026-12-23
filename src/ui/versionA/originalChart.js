import * as d3 from 'd3';
import { showTooltip, hideTooltip, escapeHtml } from '../tooltip.js';
import { COLORS } from '../views/common.js';

/**
 * Version A: the classic 4% rule chart. Every cycle is a line (All cycles)
 * or the cycles are summarised as percentile lines (Percentiles); a legend
 * of start years highlights one cycle on hover or click (arrow keys step
 * through cycles once one is picked); a histogram on the right shows the
 * ending balance of each cycle, coloured by percentile; the success rate
 * sits above the chart.
 *
 * It reads the view model built by presenters/originalChartVM.js and only
 * calls `onPatch` / `controller.update` to change inputs.
 */

export const GROUP_COLORS = Object.freeze({
  p0: '#d73027',
  p10: '#fc8d59',
  p25: '#fee08b',
  p50: '#d9ef8b',
  p75: '#91cf60',
  p90: '#1a9850',
});

const PCT_COLORS = { 0.9: '#1a9850', 0.75: '#66bd63', 0.5: '#2563a8', 0.25: '#f46d43', 0.1: '#d73027' };

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c) e.append(c);
  return e;
}

function segs(name, options, onPick) {
  const wrap = el('div', { class: 'segs', role: 'group', 'aria-label': name });
  const buttons = options.map(([value, text]) => {
    const b = el('button', { type: 'button', class: 'seg', 'data-value': value, text });
    b.addEventListener('click', () => onPick(value));
    wrap.append(b);
    return b;
  });
  return {
    node: el('div', { class: 'va-opt' }, el('span', { class: 'va-opt-label', text: `${name}：` }), wrap),
    set: (value) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === value))),
  };
}

/**
 * @param root      the version A container
 * @param controller  { update(patch) }
 * @param present   (vm) => version A view model
 * @param fieldPatch (key, value, inputs) => patch
 */
export function createOriginalChart(root, controller, { present, fieldPatch }) {
  root.replaceChildren();
  const state = { mode: 'cycles', legend: 'hover', picked: null, hovered: null };
  let vm = null;
  let inputs = null;

  const head = el('header', { class: 'va-head' },
    el('h1', { text: '4% 法則視覺化：退休資產歷史回測' }),
    el('p', { class: 'va-sub', text: '每一條線是一段歷史：從那一年開始退休，每年照設定提領，資產會怎麼變化。' }),
  );

  const fieldsBox = el('div', { class: 'va-fields' });
  const fieldInputs = new Map();
  function buildFields(fields) {
    const keys = fields.map((f) => f.key).join(',');
    if (fieldsBox.dataset.keys === keys) return;
    fieldsBox.dataset.keys = keys;
    fieldsBox.replaceChildren();
    fieldInputs.clear();
    for (const f of fields) {
      const id = `va-${f.key}`;
      const input = el('input', { id, type: 'number', step: String(f.step), inputmode: 'decimal' });
      if (f.min !== undefined) input.min = String(f.min);
      if (f.max !== undefined) input.max = String(f.max);
      input.addEventListener('change', () => {
        const v = Number(input.value);
        if (!Number.isFinite(v) || !inputs) return;
        controller.update(fieldPatch(f.key, v, inputs));
      });
      const label = el('label', { for: id, text: f.label });
      fieldInputs.set(f.key, { input, label });
      fieldsBox.append(el('div', { class: 'va-field' }, label, el('span', { class: 'input-wrap' }, input, el('span', { class: 'unit', text: f.unit }))));
    }
  }
  function syncFields(fields) {
    buildFields(fields);
    for (const f of fields) {
      const entry = fieldInputs.get(f.key);
      if (!entry) continue;
      entry.label.textContent = f.label;
      if (document.activeElement !== entry.input) entry.input.value = String(f.value);
    }
  }

  const display = segs('金額', [['nominal', '名目'], ['real', '扣除通膨']], (v) => controller.update({ display: v }));
  const mode = segs('顯示', [['cycles', '所有循環'], ['percentiles', '百分位數']], (v) => { state.mode = v; draw(); });
  const legendMode = segs('圖例', [['hover', '滑過'], ['click', '點選']], (v) => { state.legend = v; state.hovered = null; if (v === 'hover') state.picked = null; draw(); });
  const opts = el('div', { class: 'va-opts' }, display.node, mode.node, legendMode.node);

  const success = el('p', { class: 'va-success', 'aria-live': 'polite' });
  const note = el('p', { class: 'va-note' });
  const stage = el('div', { class: 'va-stage' });
  const legend = el('div', { class: 'va-legend', role: 'listbox', 'aria-label': '開始年份' });
  const chartRow = el('div', { class: 'va-chart-row' }, stage, legend);
  const keyRow = el('div', { class: 'va-key' });
  const foot = el('p', { class: 'va-foot' });
  root.append(el('div', { class: 'card va-card' }, head, fieldsBox, opts, success, note, chartRow, keyRow, foot));

  const active = () => state.picked ?? state.hovered;

  function setHover(id) {
    if (state.legend !== 'hover' || state.hovered === id) return;
    state.hovered = id;
    emphasise();
  }
  function pick(id) {
    state.picked = state.picked === id ? null : id;
    emphasise();
  }

  // arrow keys step through cycles once one is picked (like the original)
  document.addEventListener('keydown', (e) => {
    if (root.hidden || !vm || state.picked === null) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    if (e.target instanceof HTMLInputElement) return;
    const order = vm.paths.map((p) => p.id);
    const i = order.indexOf(state.picked);
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    state.picked = order[(i + step + order.length) % order.length];
    e.preventDefault();
    emphasise();
  });

  let emphasise = () => {};

  function drawLegend() {
    legend.replaceChildren();
    legend.hidden = !vm || vm.paths.length > 250;
    if (legend.hidden) return;
    const color = cycleColor();
    for (const p of vm.paths) {
      const item = el('button', { type: 'button', class: 'va-leg', 'data-id': String(p.id), role: 'option' });
      item.append(el('span', { class: 'va-swatch' }), document.createTextNode(p.label));
      item.querySelector('.va-swatch').style.background = color(p);
      item.addEventListener('mouseenter', () => setHover(p.id));
      item.addEventListener('mouseleave', () => setHover(null));
      item.addEventListener('focus', () => setHover(p.id));
      item.addEventListener('click', () => (state.legend === 'click' ? pick(p.id) : null));
      legend.append(item);
    }
  }

  function cycleColor() {
    const n = Math.max(1, vm.paths.length - 1);
    const index = new Map(vm.paths.map((p, i) => [p.id, i]));
    return (p) => d3.interpolateTurbo(0.08 + 0.84 * (index.get(p.id) / n));
  }

  function draw() {
    mode.set(state.mode);
    legendMode.set(state.legend);
    if (!vm) return;
    display.set(vm.display);
    syncFields(vm.fields);
    success.textContent = vm.success.text;
    note.textContent = vm.noteAccumulating ?? '';
    note.hidden = !vm.noteAccumulating;
    foot.textContent = `${vm.dataNote}。金額為${vm.display === 'real' ? '扣除通膨後的今天購買力' : '名目金額'}。`;

    const W = Math.max(320, stage.clientWidth || 860);
    const narrow = W < 560;
    const H = narrow ? 300 : 420;
    const histW = narrow ? 70 : 150;
    const m = { top: 14, right: 10, bottom: 40, left: 64 };
    const plotW = W - m.left - m.right - histW - 16;
    const plotH = H - m.top - m.bottom;

    const x = d3.scaleLinear().domain([vm.startAge, vm.endAge]).range([0, plotW]);
    const showLines = state.mode === 'cycles';
    const yMax = showLines
      ? d3.max(vm.paths, (p) => d3.max(p.values)) ?? 1
      : d3.max(vm.lines[0].values) ?? 1;
    const y = d3.scaleLinear().domain([0, Math.max(1, yMax) * 1.04]).nice().range([plotH, 0]);

    const svg = d3.create('svg').attr('width', W).attr('height', H).attr('class', 'va-svg').attr('role', 'img')
      .attr('aria-label', showLines ? '每個歷史循環的資產變化' : '資產的百分位數');
    const clipId = 'va-clip';
    svg.append('defs').append('clipPath').attr('id', clipId).append('rect').attr('width', plotW).attr('height', plotH);
    const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`);

    // grid + axes
    g.append('g').attr('class', 'va-grid').call(d3.axisLeft(y).ticks(6).tickSize(-plotW).tickFormat(''))
      .call((s) => s.select('.domain').remove()).selectAll('line').attr('stroke', COLORS.grid);
    g.append('g').attr('transform', `translate(0,${plotH})`).call(d3.axisBottom(x).ticks(Math.min(10, vm.endAge - vm.startAge)).tickFormat((d) => `${d}`));
    g.append('g').call(d3.axisLeft(y).ticks(6).tickFormat((v) => (v === 0 ? '0' : vm.compact(v))));
    g.append('text').attr('class', 'va-axis-title').attr('x', plotW / 2).attr('y', plotH + 34).attr('text-anchor', 'middle').text('年齡');
    g.append('text').attr('class', 'va-axis-title').attr('transform', `translate(${-50},${plotH / 2}) rotate(-90)`).attr('text-anchor', 'middle').text('資產');

    if (vm.accumulating && vm.retireAge > vm.startAge) {
      g.append('line').attr('x1', x(vm.retireAge)).attr('x2', x(vm.retireAge)).attr('y1', 0).attr('y2', plotH)
        .attr('stroke', COLORS.quiet).attr('stroke-dasharray', '4 3');
      g.append('text').attr('class', 'va-mark').attr('x', x(vm.retireAge) + 4).attr('y', 12).text('退休');
    }

    const plot = g.append('g').attr('clip-path', `url(#${clipId})`);
    const line = d3.line().x((_, t) => x(vm.ages[t])).y((v) => y(v));
    const color = cycleColor();

    const cycles = plot.append('g').attr('class', 'va-cycles');
    cycles.selectAll('path').data(vm.paths, (p) => p.id).join('path')
      .attr('d', (p) => line(p.values)).attr('fill', 'none')
      .attr('stroke', (p) => color(p)).attr('stroke-width', 1.1).attr('opacity', showLines ? 0.75 : 0)
      .attr('data-id', (p) => p.id);

    const pct = plot.append('g').attr('class', 'va-pct').attr('display', showLines ? 'none' : null);
    pct.selectAll('path').data(vm.lines).join('path').attr('d', (l) => line(l.values)).attr('fill', 'none')
      .attr('stroke', (l) => PCT_COLORS[l.q]).attr('stroke-width', 2.2);
    const pctLabels = g.append('g').attr('display', showLines ? 'none' : null);
    // labels sit just above each line's end, pushed apart so two close lines stay readable
    const labelY = [];
    vm.lines.forEach((l, i) => {
      let ly = Math.max(10, y(l.values.at(-1)) - 4);
      if (i > 0) ly = Math.max(ly, labelY[i - 1] + 13);
      labelY.push(ly);
    });
    pctLabels.selectAll('text').data(vm.lines).join('text').attr('class', 'va-pct-label')
      .attr('x', plotW - 4).attr('y', (_, i) => Math.min(plotH - 2, labelY[i])).attr('text-anchor', 'end')
      .attr('fill', (l) => PCT_COLORS[l.q]).text((l) => l.label);

    const hi = plot.append('path').attr('class', 'va-hi').attr('fill', 'none').attr('stroke', COLORS.ink).attr('stroke-width', 2.6).attr('display', 'none');

    // ending-balance histogram, sharing the balance axis
    const hx0 = m.left + plotW + 16;
    const hg = svg.append('g').attr('transform', `translate(${hx0},${m.top})`);
    const hmax = d3.max(vm.histogram.bins, (b) => b.count) ?? 1;
    const hx = d3.scaleLinear().domain([0, hmax]).range([0, histW - 6]);
    hg.append('clipPath').attr('id', 'va-hclip').append('rect').attr('width', histW).attr('height', plotH);
    hg.append('g').attr('clip-path', 'url(#va-hclip)').selectAll('rect').data(vm.histogram.bins.filter((b) => b.count > 0)).join('rect')
      .attr('x', 0).attr('y', (b) => y(b.x1)).attr('height', (b) => Math.max(1, y(b.x0) - y(b.x1) - 1))
      .attr('width', (b) => hx(b.count)).attr('fill', (b) => GROUP_COLORS[b.group])
      .attr('stroke', '#fff').attr('stroke-width', 0.5)
      .on('mousemove', (e, b) => showTooltip(e, `期末資產 ${escapeHtml(vm.compact(b.x0))}–${escapeHtml(vm.compact(b.x1))}<br>${b.count} 個循環`))
      .on('mouseleave', hideTooltip);
    hg.append('line').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', plotH).attr('stroke', COLORS.axis);
    hg.append('text').attr('class', 'va-axis-title').attr('x', (histW - 6) / 2).attr('y', plotH + 34).attr('text-anchor', 'middle').text('期末資產（個數）');
    const above = vm.paths.filter((p) => p.ending > y.domain()[1]).length;
    if (above) hg.append('text').attr('class', 'va-mark').attr('x', histW - 8).attr('y', 10).attr('text-anchor', 'end').text(`↑ ${above} 個更高`);
    const hiEnd = hg.append('line').attr('x1', 0).attr('x2', histW - 6).attr('stroke', COLORS.ink).attr('stroke-width', 2).attr('display', 'none');

    // hover layer
    const rule = g.append('line').attr('y1', 0).attr('y2', plotH).attr('stroke', COLORS.axis).attr('display', 'none');
    const overlay = g.append('rect').attr('width', plotW).attr('height', plotH).attr('fill', 'transparent').style('cursor', 'crosshair');

    const tIndex = (mx) => Math.max(0, Math.min(vm.ages.length - 1, Math.round(x.invert(mx) - vm.startAge)));
    const nearest = (t, my) => {
      const target = y.invert(my);
      let best = null;
      let bestD = Infinity;
      for (const p of vm.paths) {
        const d = Math.abs(p.values[t] - target);
        if (d < bestD) { bestD = d; best = p.id; }
      }
      return best;
    };
    const pathTip = (p, t) => {
      const age = vm.ages[t];
      const ruin = p.ruinAge !== null ? `<br>${p.ruinAge} 歲用完錢` : '';
      return `<strong>${escapeHtml(p.label)} 年開始</strong><br>${age} 歲：${escapeHtml(vm.money(p.values[t]))}${ruin}<br>期末：${escapeHtml(vm.money(p.ending))}`;
    };

    overlay
      .on('mousemove', (e) => {
        const [mx, my] = d3.pointer(e);
        const t = tIndex(mx);
        if (state.mode === 'percentiles') {
          rule.attr('display', null).attr('x1', x(vm.ages[t])).attr('x2', x(vm.ages[t]));
          const rows = vm.lines.map((l) => `<span style="color:${PCT_COLORS[l.q]}">●</span> ${l.label}：${escapeHtml(vm.money(l.values[t]))}`).join('<br>');
          showTooltip(e, `<strong>${vm.ages[t]} 歲</strong><br>${rows}`);
          return;
        }
        const id = nearest(t, my);
        if (state.legend === 'hover') setHover(id);
        const p = vm.paths.find((q) => q.id === (state.legend === 'hover' ? id : active() ?? id));
        if (p) showTooltip(e, pathTip(p, t));
      })
      .on('mouseleave', () => { rule.attr('display', 'none'); hideTooltip(); setHover(null); })
      .on('click', (e) => {
        if (state.mode !== 'cycles' || state.legend !== 'click') return;
        const [mx, my] = d3.pointer(e);
        pick(nearest(tIndex(mx), my));
      });

    emphasise = () => {
      const id = active();
      const p = id === null ? null : vm.paths.find((q) => q.id === id);
      cycles.selectAll('path').attr('opacity', (q) => (!showLines ? 0 : id === null ? 0.75 : q.id === id ? 0 : 0.12));
      if (p) {
        hi.attr('display', null).attr('d', line(p.values)).attr('stroke', state.mode === 'cycles' ? COLORS.ink : '#555');
        hiEnd.attr('display', null).attr('y1', y(p.ending)).attr('y2', y(p.ending));
      } else {
        hi.attr('display', 'none');
        hiEnd.attr('display', 'none');
      }
      legend.querySelectorAll('.va-leg').forEach((b) => {
        const on = id !== null && Number(b.dataset.id) === id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
        if (on && state.picked !== null) b.scrollIntoView({ block: 'nearest' });
      });
    };

    stage.replaceChildren(svg.node());
    drawLegend();
    emphasise();

    keyRow.replaceChildren(
      el('span', { class: 'va-key-title', text: '期末資產顏色：' }),
      ...vm.groups.map((gr) => {
        const s = el('span', { class: 'va-key-item' }, el('span', { class: 'va-swatch' }), document.createTextNode(gr.label));
        s.querySelector('.va-swatch').style.background = GROUP_COLORS[gr.id];
        return s;
      }),
    );
  }

  return {
    update(pageVm) {
      if (!pageVm || pageVm.error) return;
      inputs = pageVm.inputs;
      vm = present(pageVm);
      if (state.picked !== null && !vm.paths.some((p) => p.id === state.picked)) state.picked = null;
      if (!root.hidden) draw();
    },
    redraw() {
      if (!root.hidden) draw();
    },
  };
}
