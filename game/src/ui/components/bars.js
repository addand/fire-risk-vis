// Three index bars (財富／健康／幸福). Red below 30, flashes when crossing 30.
import { h } from '../shared/dom.js';
import { INDEX_KEYS, INDEX_NAMES, int } from '../shared/format.js';

const LOW = 30;

export function createBars({ compact = false } = {}) {
  const rows = {};
  const root = h('div', { class: `bars${compact ? ' bars-row' : ''}`, role: 'group', 'aria-label': '三個指標' });
  for (const key of INDEX_KEYS) {
    const fill = h('span', { class: `bar-fill bar-${key}` });
    const val = h('span', { class: 'bar-value' });
    const row = h(
      'div',
      { class: 'bar-row', testid: `bar-${key}`, 'data-value': '0', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': INDEX_NAMES[key] },
      h('span', { class: 'bar-name' }, INDEX_NAMES[key]),
      h('span', { class: 'bar-track' }, fill),
      val,
    );
    rows[key] = { row, fill, val, prev: null };
    root.append(row);
  }

  function update(indices = {}) {
    for (const key of INDEX_KEYS) {
      const r = rows[key];
      const v = Math.max(0, Math.min(100, int(indices[key])));
      r.row.setAttribute('data-value', String(v));
      r.row.setAttribute('aria-valuenow', String(v));
      r.fill.style.width = `${v}%`;
      r.val.textContent = String(v);
      r.row.classList.toggle('low', v < LOW);
      if (r.prev !== null && (r.prev < LOW) !== (v < LOW)) {
        r.row.classList.remove('flash');
        void r.row.offsetWidth; // restart animation
        r.row.classList.add('flash');
      }
      r.prev = v;
    }
  }
  return { el: root, update };
}

/** Static lifetime-average bars with a 50 line (ending card). */
export function averageBars(averages = {}) {
  return h(
    'div',
    { class: 'avg-bars', testid: 'ending-averages' },
    INDEX_KEYS.map((key) => {
      const v = Math.max(0, Math.min(100, int(averages[key])));
      return h(
        'div',
        { class: `bar-row${v < 50 ? ' below' : ''}`, 'data-index': key, 'data-value': String(v) },
        h('span', { class: 'bar-name' }, INDEX_NAMES[key]),
        h('span', { class: 'bar-track' }, h('span', { class: `bar-fill bar-${key}`, style: { width: `${v}%` } }), h('span', { class: 'mid-line', title: '50' })),
        h('span', { class: 'bar-value' }, String(v)),
      );
    }),
    h('p', { class: 'quiet small' }, '一生平均，中間的線是 50'),
  );
}
