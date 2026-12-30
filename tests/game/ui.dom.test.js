// @vitest-environment happy-dom
/**
 * 畫面冒煙測試（不需要瀏覽器）：在 happy-dom 裡掛上 game/index.html 和 game/src/main.js，
 * 用 ?seed=42&speed=max&autoplay=neutral&test=1 自動跑完一局，檢查結局頁和 data-testid。
 * vitest 走 Vite 的轉換，所以 main.js 的 JSON／CSS import 一樣能用；fetch 改成讀 repo 裡的檔案。
 * 真瀏覽器的版面、動畫、截圖在 e2e/（Playwright，只在 GitHub Actions 跑）。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const ENDING_TYPES = ['full', 'poor_happy', 'rich_quiet', 'memories', 'laughing', 'long_road', 'kept_money', 'impermanence', 'dependent'];

/** fetch('/data/x.json')、fetch('data/events.json') 之類 → 讀 public/ 或 repo 根目錄的檔案。 */
function fileFetch(input) {
  const href = typeof input === 'string' ? input : input.url;
  const url = new URL(href, window.location.href);
  let p = decodeURIComponent(url.pathname).replace(/^\/fire-risk-vis\//, '/');
  const candidates = [path.join(ROOT, 'public', p), path.join(ROOT, p)];
  for (const c of candidates) {
    if (c.startsWith(ROOT) && fs.existsSync(c) && fs.statSync(c).isFile()) {
      const body = fs.readFileSync(c, 'utf8');
      const type = c.endsWith('.json') ? 'application/json' : 'text/plain';
      return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': type } }));
    }
  }
  return Promise.resolve(new Response('not found', { status: 404 }));
}

async function waitFor(cond, ms = 20000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`timed out waiting for ${label}; body data-phase=${document.body.dataset.phase}`);
}

const q = (id) => document.querySelector(`[data-testid="${id}"]`);

beforeAll(async () => {
  const html = fs.readFileSync(path.join(ROOT, 'game', 'index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach((s) => s.remove());
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
  for (const a of doc.body.attributes) document.body.setAttribute(a.name, a.value);
  window.history.replaceState({}, '', '/game/?seed=42&speed=max&autoplay=neutral&test=1');
  globalThis.fetch = fileFetch;
  window.fetch = fileFetch;
  await import('../../game/src/main.js');
  await waitFor(() => document.body.dataset.phase === 'ending' && q('ending-page'), 20000, 'ending page');
}, 30000);

describe('autoplay 跑到結局頁', () => {
  it('body data-phase = ending，window.__game 已開放', () => {
    expect(document.body.dataset.phase).toBe('ending');
    expect(window.__game?.ready).toBe(true);
    const s = window.__game.getState();
    expect(s.phase).toBe('over');
    expect(s.seed).toBe(42);
  });

  it('結局頁的 data-testid 都在', () => {
    for (const id of ['ending-page', 'ending-card', 'ending-number', 'ending-type', 'ending-story', 'ending-reflection', 'ending-averages',
      'ending-grid', 'ending-reveal-chart', 'ending-sankey', 'ending-scatter', 'ending-whatif', 'ending-decisions', 'btn-redraw', 'btn-relive', 'btn-full-analysis']) {
      expect(q(id), id).toBeTruthy();
    }
  });

  it('畫面數字來自 getState()：結局類型、揭曉編號', () => {
    const s = window.__game.getState();
    const type = q('ending-type').getAttribute('data-type');
    expect(ENDING_TYPES).toContain(type);
    expect(type).toBe(s.ending.type);
    expect(q('ending-number').textContent).toContain(String(s.pathNo).padStart(4, '0'));
    expect(q('ending-story').textContent.trim().length).toBeGreaterThan(5);
  });

  it('__game.reset + runToEnd 同步更新畫面', async () => {
    const s0 = window.__game.reset(7);
    expect(s0.seed).toBe(7);
    expect(s0.phase).not.toBe('over');
    const end = window.__game.runToEnd('frugal');
    expect(end.phase).toBe('over');
    await waitFor(() => document.body.dataset.phase === 'ending' && q('ending-type')?.getAttribute('data-type') === end.ending.type, 10000, 'ending after reset');
    expect(window.__game.getRecord().seed).toBe(7);
  });
});
