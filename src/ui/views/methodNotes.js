/**
 * 「方法與來源」 tab: plain-language notes on the data, the formulas and the
 * simulation methods. Static between updates, so it renders only when the
 * notes change. Every string is set as text, never as HTML.
 */
export function createMethodNotes(root) {
  let last = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function table({ head, rows }) {
    const wrap = el('div', 'method-table-wrap');
    const t = el('table', 'method-table');
    const thead = el('thead');
    const hr = el('tr');
    head.forEach((h) => hr.append(el('th', null, h)));
    thead.append(hr);
    const tbody = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr');
      r.forEach((c, i) => {
        const cell = el(i === 0 ? 'th' : 'td', null, c);
        cell.dataset.label = head[i]; // phone layout shows it before each value
        tr.append(cell);
      });
      tbody.append(tr);
    });
    t.append(thead, tbody);
    wrap.append(t);
    return wrap;
  }

  function section(s) {
    const sec = el('section', 'method-section');
    sec.id = `method-${s.id}`;
    sec.append(el('h4', null, s.title));
    (s.paras ?? []).forEach((p) => sec.append(el('p', null, p)));
    if (s.table) sec.append(table(s.table));
    if (s.list) {
      const ul = el('ul');
      s.list.forEach((li) => ul.append(el('li', null, li)));
      sec.append(ul);
    }
    (s.paras2 ?? []).forEach((p) => sec.append(el('p', null, p)));
    if (s.formula) {
      const d = el('details', 'method-formula');
      d.append(el('summary', null, '給想看公式的人'));
      s.formula.forEach((f) => d.append(el('code', null, f)));
      sec.append(d);
    }
    return sec;
  }

  return {
    update(vm) {
      const notes = vm.methodNotes;
      if (!notes || notes === last) return;
      last = notes;
      const head = el('div', 'card-head');
      head.append(el('div', 'eyebrow', '方法與來源'), el('h3', null, '這些數字怎麼來的？白話說明'));
      const intro = el('p', 'hint', notes.intro);
      const refs = el('section', 'method-section method-refs');
      refs.append(el('h4', null, '資料與參考來源'));
      const ol = el('ol');
      notes.refs.forEach((r) => {
        const li = el('li');
        const a = el('a', null, r.label);
        a.href = r.url;
        a.target = '_blank';
        a.rel = 'noopener';
        li.append(a);
        ol.append(li);
      });
      refs.append(ol);
      root.replaceChildren(head, intro, ...notes.sections.map(section), refs);
    },
  };
}
