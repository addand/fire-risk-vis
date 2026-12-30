// Page 4: ending. Order per design doc §7: card → 100 squares → red line reveal → (below the fold)
// Sankey → scatter → 如果當初 → decisions recap → buttons.
import { h } from '../shared/dom.js';
import { averageBars } from '../components/bars.js';
import { endingGrid, gridTypes } from '../charts/grid.js';
import { drawRevealChart } from '../charts/revealChart.js';
import { drawSankey } from '../charts/sankey.js';
import { drawScatter } from '../charts/scatter.js';
import { whatIfView } from '../charts/whatIf.js';
import { SEVERITY_LABELS, INDEX_KEYS, INDEX_NAMES, int } from '../shared/format.js';
import { endingPalette } from '../shared/palette.js';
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

/** 結局卡上的年齡：退休幾歲、幾歲過世（健康歸零寫死因）或幾歲起靠別人過日子。 */
export function agesText(state, ending) {
  const end = ending.deathAge ?? '?';
  if (ending.deathCause === 'bankrupt') return `${state.inputs.retireAge} 歲退休・${end} 歲起靠別人過日子`;
  if (ending.deathCause === 'health') return `${state.inputs.retireAge} 歲退休・${end} 歲因為${ending.disease || '重病'}過世`;
  return `${state.inputs.retireAge} 歲退休・${end} 歲過世`;
}

/** 錢用完之後的日子：平均每月能花多少，以及少花一點、晚兩年退休能撐到幾歲。 */
export function afterMoneyView(state, lasts) {
  const a = state.ending?.afterMoneyOut;
  if (!a) return null;
  const wan = (x) => (x >= 1 ? `${(Math.round(x * 10) / 10).toLocaleString('en-US')} 萬` : `${Math.round(x * 10000).toLocaleString('en-US')} 元`);
  const lastText = (r) => {
    if (!r) return '算不出來';
    if (r.moneyOutAge == null) return r.cause === 'health' ? `錢一直夠用，${r.endAge} 歲過世` : `錢夠用到 ${r.endAge} 歲過世`;
    return `${r.moneyOutAge} 歲錢用完`;
  };
  return h(
    'div',
    { class: 'after-money' },
    h(
      'p',
      { class: 'after-headline', testid: 'after-money-headline' },
      `你 ${a.age} 歲錢用完，之後 ${a.years} 年平均每月只有 ${wan(a.monthly)}可以花${a.neededMonthly > a.monthly + 0.005 ? `（原本要 ${wan(a.neededMonthly)}）` : ''}。`,
    ),
    a.borrowed > 0.5 ? h('p', { class: 'quiet' }, `這段時間一共借了 ${Math.round(a.borrowed)} 萬${a.debt > 0.5 ? `，到最後還欠 ${Math.round(a.debt)} 萬` : ''}。`) : null,
    lasts
      ? h(
          'ul',
          { class: 'after-compare', testid: 'after-money-compare' },
          h('li', {}, h('strong', {}, '照你這樣過：'), lastText(lasts.mine)),
          h('li', {}, h('strong', {}, `每年少花 ${Math.round((lasts.spendLess.cut || 0.1) * 100)}%：`), lastText(lasts.spendLess)),
          lasts.retireLater.years > 0 ? h('li', {}, h('strong', {}, `晚 ${lasts.retireLater.years} 年退休：`), lastText(lasts.retireLater)) : null,
        )
      : null,
    lasts ? h('p', { class: 'quiet small' }, '同一組市場、壽命和骰子重跑；晚退休假設那兩年收支打平、資產不變。') : null,
  );
}

/** 結局怎麼判斷的（Alex 2026-12-30）：一生平均 50 以上算 ✓，例如「財富 ✓ 68・健康 ✗ 42・幸福 ✓ 57」。 */
function verdictLine(type, averages = {}) {
  if (type === 'dependent') {
    return h('p', { class: 'ending-verdict', testid: 'ending-verdict', 'data-type': type }, '這個結局不看三個指標：錢和退路都用完了，之後要靠別人照顧。');
  }
  const parts = INDEX_KEYS.map((k) => {
    const raw = averages[k] ?? 0;
    const ok = raw >= 50; // 跟 endingType 同一個門檻，看原始平均，不看四捨五入後
    const v = ok ? Math.max(50, int(raw)) : Math.min(49, int(raw));
    return h('span', { class: `verdict-item ${ok ? 'ok' : 'low'}`, 'data-index': k, 'data-ok': String(ok) }, `${INDEX_NAMES[k]} ${ok ? '✓' : '✗'} ${v}`);
  });
  const joined = parts.flatMap((p, i) => (i ? ['・', p] : [p]));
  return h('p', { class: 'ending-verdict', testid: 'ending-verdict', 'data-type': type }, ...joined, h('span', { class: 'verdict-note' }, '（一生平均 50 以上算 ✓）'));
}

export function renderEnding(root, { state, lives, band, names, getWhatIf, getMoneyLasts, eventTitle, handlers, fullAnalysisHref }) {
  const ending = state.ending || {};
  const type = ending.type || 'impermanence';
  // 這一頁的結局分類色：你的結局＋最多的 3 種，其餘灰色（100 格、散點圖、如果當初共用同一份）
  const palette = endingPalette(gridTypes(lives, state.pathNo, type), type);
  const card = h(
    'section',
    { class: 'card ending-card', testid: 'ending-card', style: { '--ending-color': palette.colorOf(type) } },
    h('p', { class: 'eyebrow' }, '退休人生結算'),
    h('div', { class: 'ending-story', testid: 'ending-story' }, (ending.story || []).map((s) => h('p', {}, s))),
    h(
      'p',
      { class: 'ending-meta' },
      h('span', { class: 'mono', testid: 'ending-number' }, `No. ${state.noticeNo}`),
      '・',
      h('span', {}, state.codename),
    ),
    h('p', { class: 'ending-ages', testid: 'ending-ages', 'data-cause': ending.deathCause || 'table' }, agesText(state, ending)),
    // 過世原因（Alex 2026-12-30：黑色幽默，從這一生的經歷挑一句）
    ending.deathLine ? h('p', { class: 'ending-death', testid: 'ending-death', 'data-line': ending.deathLine.id }, ending.deathLine.text) : null,
    h('p', { class: 'ending-type', testid: 'ending-type', 'data-type': type }, ending.name || names[type] || type),
    verdictLine(type, ending.averages),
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
    whatIfNode = whatIfView(getWhatIf(), state, names, palette.colorOf);
  } catch (err) {
    whatIfNode = h('p', { class: 'quiet' }, '「如果當初」這次算不出來。');
    console.warn('whatIf failed', err);
  }

  let afterNode = null;
  if (ending.afterMoneyOut) {
    let lasts = null;
    try {
      lasts = getMoneyLasts ? getMoneyLasts() : null;
    } catch (err) {
      console.warn('moneyLasts failed', err);
    }
    afterNode = afterMoneyView(state, lasts);
  }

  const page = h(
    'section',
    { class: 'page ending-page', testid: 'ending-page', 'aria-label': '結局' },
    card,
    section('ending-grid', '100 個平行的你', endingGrid({ lives, pathNo: state.pathNo, myType: type, names, palette })),
    section('ending-reveal-chart', '揭曉：你是哪一條線', reveal, h('p', { class: 'quiet small' }, '紅線是你，灰線是其他 99 個平行的你。')),
    h('p', { class: 'fold-note' }, '往下看：為什麼是這個結局'),
    section('ending-sankey', '一生的錢從哪來、去了哪', sankey),
    section('ending-scatter', '運氣：退休頭 10 年的大盤報酬', h('p', { class: 'scatter-caption' }), scatter),
    afterNode ? section('ending-after-money', '錢用完之後的日子', afterNode) : null,
    section('ending-whatif', '如果當初', whatIfNode),
    section('ending-decisions', '你做過的決定', decisionsRecap(state, eventTitle)),
    buttons,
  );
  root.append(page);
  drawRevealChart(reveal, { lives, band, state });
  drawSankey(sankey, state.flows);
  drawScatter(scatter, { lives, pathNo: state.pathNo, state, colorOf: palette.colorOf });
}
