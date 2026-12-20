import * as d3 from 'd3';
import { COLORS, MARGIN, ageAxis, markStale } from './common.js';
import { showTooltip, hideTooltip } from '../tooltip.js';

/**
 * V11: the saving plan from today. The monthly answer and its breakdown come
 * with the main charts; the levers, the mix comparison and the milestone
 * safety line follow in the second computation step.
 */
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export function createSavingsPlan(root, controller) {
  return {
    update(vm) {
      if (root.offsetParent === null) return;
      const s = vm.savings;
      root.innerHTML = '';
      root.append(el('div', 'eyebrow', 'V11　從現在開始的存錢計畫'), el('h3', null, s.title));
      if (!s.active) {
        root.classList.remove('stale');
        root.append(el('p', 'hint', s.hint));
        return;
      }
      root.append(el('p', 'hint', s.hint));
      if (s.tiles.length) {
        const tiles = el('div', 'tiles');
        for (const t of s.tiles) {
          const box = el('div', 'tile');
          box.append(el('small', null, t.label), el(t.strong ? 'strong' : 'span', t.tone ? `tone-${t.tone}` : null, t.value));
          tiles.append(box);
        }
        root.append(tiles);
      }
      root.append(el('p', `status tone-${s.status.tone}`, s.status.text));
      if (s.incomeNote) root.append(el('p', 'hint', s.incomeNote));
      root.append(el('p', 'hint', s.retireLine));
      root.append(el('p', 'habit', s.habit));

      const ex = vm.explore?.savingsPlan;
      markStale(root, !vm.explore);
      if (!vm.explore) {
        root.append(el('p', 'hint', '安全線、資產配置比較與怎麼少存一點：計算中…'));
        return;
      }
      if (!ex) {
        root.append(el('p', 'hint', '這個設定下算不出安全線與資產配置比較。'));
        return;
      }
      if (ex.levers.length) levers(root, ex.levers, controller);
      if (ex.milestones) milestones(root, ex.milestones, vm);
      if (ex.alloc) allocation(root, ex.alloc, vm, controller);
    },
  };
}

function levers(root, list, controller) {
  root.append(el('h4', null, '怎麼讓每月少存一點（按一下就套用）'));
  const box = el('div', 'whatifs');
  for (const l of list) {
    const b = el('button', 'whatif');
    b.type = 'button';
    b.append(el('strong', null, l.label), el('span', l.saves > 0 ? 'tone-goal' : null, l.text));
    b.addEventListener('click', () => controller.update(l.patch));
    box.append(b);
  }
  root.append(box);
}

function milestones(root, m, vm) {
  root.append(el('h4', null, '資產里程碑：每年檢查一次'));
  if (m.todayText) root.append(el('p', m.todayText.includes('落後') ? 'status tone-ruin' : 'status tone-goal', m.todayText));
  root.append(el('p', 'hint', m.rule));

  // chart: expected balance (P25–P75 band and median) against the safety line
  const bands = vm.fan.bands.filter((b) => b.age <= vm.inputs.retireAge);
  const W = Math.max(280, root.clientWidth - 32);
  const H = 240;
  const svg = d3.select(root).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', '資產里程碑與安全線');
  const iw = W - MARGIN.left - MARGIN.right;
  const ih = H - MARGIN.top - MARGIN.bottom;
  const g = svg.append('g').attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
  const x = d3.scaleLinear().domain([vm.inputs.currentAge, vm.inputs.retireAge]).range([0, iw]);
  const yMax = d3.max([...bands.map((b) => b.p75), ...m.rows.map((r) => r.required), vm.inputs.savings]) || 1;
  const y = d3.scaleLinear().domain([0, yMax * 1.14]).nice().range([ih, 0]);
  g.append('g').attr('class', 'grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
  g.append('path').datum(bands).attr('fill', COLORS.blueMid).attr('opacity', 0.6)
    .attr('d', d3.area().x((d) => x(d.age)).y0((d) => y(d.p25)).y1((d) => y(d.p75)));
  g.append('path').datum(bands).attr('fill', 'none').attr('stroke', COLORS.blue).attr('stroke-width', 2.5)
    .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(d.p50)));
  g.append('path').datum(m.rows).attr('fill', 'none').attr('stroke', COLORS.goal).attr('stroke-width', 2).attr('stroke-dasharray', '6 4')
    .attr('d', d3.line().x((d) => x(d.age)).y((d) => y(d.required)));
  g.selectAll('circle.ms').data(m.rows).join('circle').attr('class', 'ms')
    .attr('cx', (d) => x(d.age)).attr('cy', (d) => y(d.required)).attr('r', 5).attr('fill', COLORS.goal)
    .on('mouseenter', (e, d) => showTooltip(e, `<strong>${d.age} 歲</strong><br>安全線 ${vm.money(d.required)}${d.p50 !== undefined ? `<br>照目前存法：中位數 ${vm.money(d.p50)}<br>較差 25% 低於 ${vm.money(d.p25)}` : ''}`))
    .on('mouseleave', hideTooltip);
  // label the line at its first point, away from the median label at the right end
  const first = m.rows[0];
  g.append('text').attr('x', x(first.age) + 8).attr('y', y(first.required) - 8).attr('font-size', 11).attr('fill', COLORS.goal).text('安全線（至少要有）');
  const lb = bands.at(-1);
  if (lb) g.append('text').attr('x', x(lb.age) - 6).attr('y', y(lb.p50) - 8).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', COLORS.blue).text('照目前存法的中位數');
  // today: what you have
  g.append('circle').attr('cx', x(vm.inputs.currentAge)).attr('cy', y(vm.inputs.savings)).attr('r', 6)
    .attr('fill', '#fff').attr('stroke', COLORS.ink).attr('stroke-width', 2);
  g.append('text').attr('x', x(vm.inputs.currentAge) + 9).attr('y', y(vm.inputs.savings) + 4).attr('font-size', 11).attr('fill', COLORS.ink).text('你現在');
  ageAxis(g, x, ih);
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(vm.compact));

  // table: one row per check-up age
  const wrap = el('div', 'table-scroll');
  const t = el('table', 'compare milestones');
  const head = t.createTHead().insertRow();
  for (const h of ['年齡', '安全線（至少要有）', '照目前存法：中位數', '照目前存法：較差 25%', '狀態']) {
    const th = el('th', null, h);
    th.scope = 'col';
    head.append(th);
  }
  const STATUS = { safe: ['大多會在線上', 'goal'], edge: ['一半機會在線上', null], behind: ['多半會落後', 'ruin'] };
  const body = t.createTBody();
  for (const r of m.rows) {
    const tr = body.insertRow();
    const th = el('th', null, `${r.age} 歲${r.isToday ? '（今天）' : r.isRetire ? '（退休）' : ''}`);
    th.scope = 'row';
    tr.append(th);
    tr.insertCell().append(el('strong', null, vm.money(r.required)));
    if (r.isToday) {
      tr.insertCell().append(el('span', null, `你有 ${vm.money(vm.inputs.savings)}`));
      tr.insertCell().append(el('span', null, '—'));
      const ok = vm.inputs.savings >= r.required;
      tr.insertCell().append(el('span', ok ? 'tone-goal' : 'tone-ruin', ok ? '領先' : '落後'));
    } else {
      tr.insertCell().append(el('span', null, r.p50 === undefined ? '—' : vm.money(r.p50)));
      tr.insertCell().append(el('span', null, r.p25 === undefined ? '—' : vm.money(r.p25)));
      const [text, tone] = STATUS[r.status] ?? ['—', null];
      tr.insertCell().append(el('span', tone ? `tone-${tone}` : null, text));
    }
  }
  wrap.append(t);
  root.append(wrap);
}

function allocation(root, a, vm, controller) {
  root.append(el('h4', null, '資產配置：哪個組合要存的錢最少'));
  root.append(el('p', 'status', a.conclusion));
  root.append(el('p', 'hint', `${a.caveat} 按一列就改用那個組合。`));
  const rows = a.items;
  if (!rows.length) return;
  const W = Math.max(280, root.clientWidth - 32);
  const narrow = true; // the label sits above its bar: mix texts are too long for a side column
  const labelW = narrow ? 0 : 230;
  const rowH = narrow ? 52 : 34;
  const top = 8;
  const H = top + rows.length * rowH + 44;
  const svg = d3.select(root).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', '各資產配置每月要存的金額');
  const iw = W - labelW - 150; // room for the amount after the longest bar
  const g = svg.append('g').attr('transform', `translate(${labelW},${top})`);
  const reach = rows.filter((r) => r.reachable);
  const x = d3.scaleLinear().domain([0, d3.max(reach, (r) => r.monthly) * 1.08 || 1]).nice().range([0, iw]);
  g.append('g').attr('class', 'grid').attr('transform', `translate(0,${rows.length * rowH})`).call(d3.axisBottom(x).ticks(4).tickSize(-rows.length * rowH).tickFormat(''));
  const barY = (i) => i * rowH + (narrow ? 24 : 6);
  const barH = narrow ? 20 : 22;
  const row = g.selectAll('g.mix').data(rows).join('g').attr('class', 'mix').style('cursor', 'pointer')
    .on('mouseenter', (e, d) => showTooltip(e, `<strong>${d.label}</strong>：${d.mixText}<br>${d.note}<br>每月要存 ${d.reachable ? vm.money(d.monthly) : '達不到目標'}<br>照目前每月存 ${vm.money(vm.inputs.monthlySave)}，成功率 ${(d.successRate * 100).toFixed(1)}%`))
    .on('mouseleave', hideTooltip)
    .on('click', (e, d) => controller.update(d.patch));
  row.append('rect').attr('x', narrow ? 0 : -labelW).attr('y', (d, i) => i * rowH).attr('width', W).attr('height', rowH).attr('fill', 'transparent');
  row.append('text').attr('x', narrow ? 0 : -8).attr('y', (d, i) => (narrow ? i * rowH + 15 : barY(i) + 11)).attr('text-anchor', narrow ? 'start' : 'end')
    .attr('dominant-baseline', 'middle').attr('font-size', 12).attr('font-weight', (d) => (d.current ? 700 : 400)).attr('fill', COLORS.ink)
    .text((d) => `${d.current ? '● ' : ''}${d.label}　${d.mixText}`);
  row.append('rect').attr('x', 0).attr('y', (d, i) => barY(i)).attr('height', barH)
    .attr('width', (d) => (d.reachable ? Math.max(2, x(d.monthly)) : iw))
    .attr('fill', (d) => (!d.reachable ? COLORS.ruin : d === a.best ? COLORS.goal : d.current ? COLORS.ink : COLORS.blue))
    .attr('fill-opacity', (d) => (d.reachable ? 0.85 : 0.2));
  row.append('text').attr('x', (d) => (d.reachable ? x(d.monthly) + 6 : 6)).attr('y', (d, i) => barY(i) + barH / 2).attr('dominant-baseline', 'middle')
    .attr('font-size', 11.5).attr('fill', (d) => (d === a.best ? COLORS.goal : COLORS.ink))
    .text((d) => (d.reachable ? `${vm.money(d.monthly)}${d === a.best ? '（最少）' : ''}` : '達不到目標'));
  if (vm.inputs.monthlySave > 0 && vm.inputs.monthlySave < x.domain()[1]) {
    g.append('line').attr('x1', x(vm.inputs.monthlySave)).attr('x2', x(vm.inputs.monthlySave)).attr('y1', 0).attr('y2', rows.length * rowH)
      .attr('stroke', COLORS.ink).attr('stroke-dasharray', '2 4').attr('stroke-opacity', 0.6);
  }
  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${rows.length * rowH})`).call(d3.axisBottom(x).ticks(4).tickFormat((v) => (v === 0 ? '0' : vm.compact(v))))
    .call((s) => s.append('text').attr('x', iw).attr('y', 38).attr('fill', COLORS.quiet).attr('text-anchor', 'end')
      .text(vm.inputs.monthlySave > 0 ? `每月要存（虛線 = 目前每月存 ${vm.compact(vm.inputs.monthlySave)}）` : '每月要存'));
}
