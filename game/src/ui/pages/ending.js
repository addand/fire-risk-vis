// Page 4: ending. Order per design doc §7: card → 100 squares → red line reveal → (below the fold)
// Sankey → scatter → 如果當初 → decisions recap → buttons.
import { h } from '../shared/dom.js';
import { averageBars } from '../components/bars.js';
import { endingGrid } from '../charts/grid.js';
import { drawRevealChart } from '../charts/revealChart.js';
import { drawSankey } from '../charts/sankey.js';
import { drawScatter } from '../charts/scatter.js';
import { whatIfView } from '../charts/whatIf.js';
import { SEVERITY_LABELS, ENDING_COLORS } from '../shared/format.js';
import { diceChipText, diceTone } from '../components/dice.js';

function section(testid, title, ...children) {
  return h('section', { class: 'card ending-section', 'aria-label': title }, h('h2', {}, title), h('div', { testid, class: 'section-body' }, children));
}

function decisionsRecap(state, eventTitle) {
  const byKey = new Map();
  for (const e of state.log || []) if (e.kind === 'decision') byKey.set(`${e.yearIndex}|${e.eventId}`, e);
  const item = (d) => {
    const e = byKey.get(`${d.yearIndex}|${d.eventId}`);
    const dice = d.dice || e?.dice;
    return h(
      'li',
      { class: `recap-item sev-${d.severity}`, 'data-severity': d.severity, 'data-event-id': d.eventId },
      h('span', { class: 'recap-age' }, `${d.age} 歲`),
      h(
        'span',
        { class: 'recap-body' },
        h('strong', {}, eventTitle(d.eventId) || e?.text || d.eventId),
        h('span', { class: 'recap-choice' }, `你選了：${e?.choice?.label ?? d.optionId}`),
        dice ? h('span', { class: `dice-chip tone-${diceTone(dice)}` }, diceChipText(dice)) : null,
      ),
    );
  };
  const all = state.decisions || [];
  const big = all.filter((d) => d.severity === 'big');
  const rest = all.filter((d) => d.severity !== 'big');
  if (!all.length) return h('p', { class: 'quiet' }, '這一生你沒有做任何決定，日子就這樣過去了。');
  return h(
    'div',
    {},
    big.length ? h('ol', { class: 'recap-list big' }, big.map(item)) : h('p', { class: 'quiet' }, '這一生沒有遇到大事件。'),
    rest.length
      ? h(
          'details',
          { class: 'recap-more' },
          h('summary', {}, `其他 ${rest.length} 個決定（${['medium', 'small'].map((s) => `${SEVERITY_LABELS[s]} ${rest.filter((d) => d.severity === s).length}`).join('、')}）`),
          h('ol', { class: 'recap-list' }, rest.map(item)),
        )
      : null,
  );
}

export function renderEnding(root, { state, lives, band, names, getWhatIf, eventTitle, handlers, fullAnalysisHref }) {
  const ending = state.ending || {};
  const type = ending.type || 'impermanence';
  const card = h(
    'section',
    { class: 'card ending-card', testid: 'ending-card', style: { '--ending-color': ENDING_COLORS[type] || '#868e96' } },
    h('p', { class: 'eyebrow' }, '退休人生結算'),
    h('div', { class: 'ending-story', testid: 'ending-story' }, (ending.story || []).map((s) => h('p', {}, s))),
    h(
      'p',
      { class: 'ending-meta' },
      h('span', { class: 'mono', testid: 'ending-number' }, `No. ${state.noticeNo}`),
      '・',
      h('span', {}, state.codename),
    ),
    h('p', { class: 'ending-ages', testid: 'ending-ages', 'data-cause': ending.deathCause || 'table' }, `${state.inputs.retireAge} 歲退休・${ending.deathAge ?? '?'} 歲離開${ending.deathCause === 'health' ? '（健康耗盡）' : ''}`),
    h('p', { class: 'ending-type', testid: 'ending-type', 'data-type': type }, ending.name || names[type] || type),
    h('p', { class: 'ending-reflection', testid: 'ending-reflection' }, ending.reflection || ''),
    averageBars(ending.averages),
  );

  const reveal = h('div', { class: 'chart' });
  const sankey = h('div', { class: 'chart' });
  const scatter = h('div', { class: 'chart' });

  const buttons = h(
    'div',
    { class: 'ending-buttons' },
    h('button', { type: 'button', class: 'btn primary', testid: 'btn-redraw', on: { click: handlers.onRedraw } }, '再抽一個人生'),
    h('button', { type: 'button', class: 'btn secondary', testid: 'btn-relive', on: { click: handlers.onRelive } }, '重活這一生'),
    h('a', { class: 'btn ghost', testid: 'btn-full-analysis', href: fullAnalysisHref }, '看完整的退休風險分析'),
  );

  let whatIfNode;
  try {
    whatIfNode = whatIfView(getWhatIf(), state, names);
  } catch (err) {
    whatIfNode = h('p', { class: 'quiet' }, '「如果當初」這次算不出來。');
    console.warn('whatIf failed', err);
  }

  const page = h(
    'section',
    { class: 'page ending-page', testid: 'ending-page', 'aria-label': '結局' },
    card,
    section('ending-grid', '100 個平行的你', endingGrid({ lives, pathNo: state.pathNo, myType: type, names })),
    section('ending-reveal-chart', '揭曉：你是哪一條線', reveal, h('p', { class: 'quiet small' }, '紅線是你，灰線是其他 99 個平行的你。')),
    h('p', { class: 'fold-note' }, '往下看：為什麼是這個結局'),
    section('ending-sankey', '一生的錢從哪來、去了哪', sankey),
    section('ending-scatter', '運氣：退休頭 10 年的大盤報酬', h('p', { class: 'scatter-caption' }), scatter),
    section('ending-whatif', '如果當初', whatIfNode),
    section('ending-decisions', '你做過的決定', decisionsRecap(state, eventTitle)),
    buttons,
  );
  root.append(page);
  drawRevealChart(reveal, { lives, band, state });
  drawSankey(sankey, state.flows);
  drawScatter(scatter, { lives, pathNo: state.pathNo, state });
}
