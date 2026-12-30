// 載入失敗的畫面（資料或引擎有問題）。
import { h, clear } from '../shared/dom.js';

export function renderError(root, err) {
  document.body.dataset.phase = 'error';
  clear(root);
  root.append(
    h(
      'section',
      { class: 'page card', testid: 'load-error', role: 'alert' },
      h('h1', {}, '遊戲載入失敗'),
      h('p', {}, '資料或引擎有問題，請重新整理再試一次。'),
      h('pre', { class: 'err-detail' }, String(err?.message || err)),
    ),
  );
}
