import { createIconArray } from './common.js';

/**
 * V0: Goal-aware conclusion with a 10×10 natural-frequency Icon Array,
 * historical-vs-forward table, one-click what-ifs, and pinned comparison.
 * Method notes are cleanly tucked into a collapsible details drawer to avoid
 * visual text-wall fatigue.
 */
export function renderSummary(root, vm, actions = null) {
  root.innerHTML = '';

  const hero = document.createElement('div');
  hero.className = 'v0-hero';

  // Visual natural-frequency 10×10 Icon Array
  const failOutOf100 = Math.round((1 - vm.successRate) * 100);
  const tolOutOf100 = Math.round((1 - vm.inputs.target) * 100);
  const waffleWrap = document.createElement('div');
  waffleWrap.className = 'v0-waffle';
  waffleWrap.append(createIconArray({ failOutOf100, targetFailOutOf100: tolOutOf100, cell: 9, gap: 2 }));
  const cap = document.createElement('div');
  cap.className = 'v0-waffle-cap';
  const met = vm.successRate >= vm.inputs.target;
  cap.innerHTML =
    `<strong class="${met ? 'tone-goal' : 'tone-ruin'}">${100 - failOutOf100} / 100 撐過全期</strong>` +
    `<span>${failOutOf100} 個錢先用完（容許上限 ${tolOutOf100}）</span>`;
  waffleWrap.append(cap);

  const textCol = document.createElement('div');
  textCol.className = 'v0-text';
  const cmp = vm.summary.compare;
  if (cmp) {
    const lead = document.createElement('p');
    lead.className = 'lead';
    lead.textContent = cmp.conclusion;
    textCol.append(lead);
  }
  if (vm.summary.lines.length) {
    const ul = document.createElement('ul');
    ul.className = 'v0-bullets';
    for (const line of vm.summary.lines) {
      const li = document.createElement('li');
      for (const seg of line) {
        const node = seg.strong ? document.createElement('strong') : document.createElement('span');
        if (seg.tone) node.className = `tone-${seg.tone}`;
        node.textContent = seg.text;
        li.append(node);
      }
      ul.append(li);
    }
    textCol.append(ul);
  }

  hero.append(waffleWrap, textCol);
  root.append(hero);

  if (cmp) root.append(compareTable(cmp, actions?.apply));

  // Tuck all methodological & tax notes into one clean expandable drawer
  const notes = document.createElement('details');
  notes.className = 'caveat-box';
  const sum = document.createElement('summary');
  sum.textContent = vm.summary.compare && vm.summary.why ? `${vm.summary.why}（展開方法對照與限制）` : '展開計算假設、模型對照與稅務提醒';
  notes.append(sum);
  for (const text of [vm.explore?.forwardSources?.text, vm.summary.method, vm.summary.overseas]) {
    if (!text) continue;
    const p = document.createElement('p');
    p.className = 'method-note';
    p.textContent = text;
    notes.append(p);
  }
  const c = document.createElement('p');
  c.className = 'caveat';
  c.textContent = vm.summary.caveat;
  notes.append(c);
  root.append(notes);

  if (actions) root.append(explorePart(vm, actions));
}

function explorePart(vm, actions) {
  const box = document.createElement('div');
  box.className = 'explore';
  const w = vm.explore?.whatIfs;
  const h = document.createElement('p');
  h.className = 'explore-head';
  h.textContent = w ? w.heading : vm.explore ? '換個做法會怎樣：這個設定下算不出來' : '換個做法會怎樣：計算中…';
  box.append(h);
  if (w) {
    const list = document.createElement('div');
    list.className = 'whatifs';
    for (const it of w.items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'whatif';
      const t = document.createElement('strong');
      t.textContent = it.label;
      const r = document.createElement('span');
      r.textContent = it.rate;
      if (it.tone) r.className = `tone-${it.tone}`;
      const m = document.createElement('small');
      m.textContent = it.max;
      b.append(t, r, m);
      b.addEventListener('click', () => actions.apply(it.patch));
      list.append(b);
    }
    box.append(list);
    if (w.note) {
      const n = document.createElement('p');
      n.className = 'caveat';
      n.textContent = w.note;
      box.append(n);
    }
  }
  const pinRow = document.createElement('p');
  pinRow.className = 'pin-row';
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'seg pin';
  pin.textContent = '釘選目前方案';
  pin.disabled = !actions.canPin;
  pin.addEventListener('click', actions.pin);
  pinRow.append(pin, actions.canPin ? ' 先釘選，再調整設定並排比較（最多 3 個）。' : ' 已釘選 3 個方案。');
  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'seg share';
  share.textContent = '複製方案連結';
  share.addEventListener('click', () => copyLink(share));
  pinRow.append(' ', share);
  box.append(pinRow);
  if (actions.pins) {
    const wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    wrap.append(pinsTable(actions.pins, actions.unpin));
    box.append(wrap);
  }
  return box;
}

function pinsTable(p, unpin) {
  const t = document.createElement('table');
  t.className = 'compare pins';
  const head = t.createTHead().insertRow();
  head.append(document.createElement('th'));
  p.headers.forEach((h, i) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = h;
    if (i < p.headers.length - 1) {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'unpin';
      x.textContent = '×';
      x.setAttribute('aria-label', `移除${h}`);
      x.addEventListener('click', () => unpin(i));
      th.append(x);
    }
    head.append(th);
  });
  const body = t.createTBody();
  for (const r of p.rows) {
    const tr = body.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = r.label;
    tr.append(th);
    for (const c of r.cells) {
      const td = tr.insertCell();
      const v = document.createElement(r.strong ? 'strong' : 'span');
      v.textContent = c;
      td.append(v);
    }
  }
  return t;
}

function compareTable(cmp, onApply = null) {
  const t = document.createElement('table');
  t.className = 'compare';
  const head = t.createTHead().insertRow();
  head.append(document.createElement('th'));
  for (const h of cmp.headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    const titleLine = document.createElement('div');
    titleLine.className = 'cmp-head-title';
    titleLine.append(document.createTextNode(h.label));
    if (h.active) {
      const tag = document.createElement('span');
      tag.className = 'active-tag';
      tag.textContent = '圖表使用中';
      titleLine.append(tag);
    } else if (onApply && h.mode) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'switch-mode-btn';
      sw.textContent = '切換用這組';
      sw.addEventListener('click', () => onApply({ returnMode: h.mode }));
      titleLine.append(sw);
    }
    th.append(titleLine);
    if (h.sub) {
      const sub = document.createElement('small');
      sub.className = 'cmp-head-sub';
      sub.textContent = h.sub;
      th.append(sub);
    }
    head.append(th);
  }
  const body = t.createTBody();
  for (const r of cmp.rows) {
    const tr = body.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = r.label;
    tr.append(th);
    for (const c of r.cells) {
      const td = tr.insertCell();
      const v = document.createElement(c.strong ? 'strong' : 'span');
      if (c.tone) v.className = `tone-${c.tone}`;
      v.textContent = c.text;
      td.append(v);
      if (c.sub) {
        const sub = document.createElement('small');
        sub.textContent = c.sub;
        td.append(sub);
      }
    }
  }
  return t;
}

async function copyLink(btn) {
  const url = window.location.href;
  let ok = false;
  try {
    await navigator.clipboard.writeText(url);
    ok = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  const old = btn.textContent;
  btn.textContent = ok ? '已複製連結' : '無法複製，請直接複製網址列';
  setTimeout(() => { btn.textContent = old; }, 2000);
}
