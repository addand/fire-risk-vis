/** V0: conclusion, historical-vs-forward table, then the headline sentences. */
export function renderSummary(root, vm) {
  root.innerHTML = '';
  const cmp = vm.summary.compare;
  if (cmp) {
    const lead = document.createElement('p');
    lead.className = 'lead';
    lead.textContent = cmp.conclusion;
    root.append(lead);
    root.append(compareTable(cmp));
  }
  for (const line of vm.summary.lines) {
    const p = document.createElement('p');
    for (const seg of line) {
      const node = seg.strong ? document.createElement('strong') : document.createElement('span');
      if (seg.tone) node.className = `tone-${seg.tone}`;
      node.textContent = seg.text;
      p.append(node);
    }
    root.append(p);
  }
  const c = document.createElement('p');
  c.className = 'caveat';
  c.textContent = vm.summary.caveat;
  root.append(c);
}

function compareTable(cmp) {
  const t = document.createElement('table');
  t.className = 'compare';
  const head = t.createTHead().insertRow();
  head.append(document.createElement('th'));
  for (const h of cmp.headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = h.label;
    if (h.active) {
      const tag = document.createElement('span');
      tag.className = 'active-tag';
      tag.textContent = '圖表使用中';
      th.append(tag);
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
