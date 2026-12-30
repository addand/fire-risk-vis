// @vitest-environment happy-dom
/**
 * 有動畫的兩拍（Alex 2026-12-30）：?speed=4、不是測試模式。只點對話框裡的選項和「看今年結算 →」，
 * 確認事件拍的年紀是事件那一年、結算條有跳出來、最後一定走到結局頁。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const q = (id, root = document) => root.querySelector(`[data-testid="${id}"]`);
const qa = (id, root = document) => [...root.querySelectorAll(`[data-testid="${id}"]`)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fileFetch(input) {
  const url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
  const p = decodeURIComponent(url.pathname).replace(/^\/fire-risk-vis\//, '/');
  for (const c of [path.join(ROOT, 'public', p), path.join(ROOT, p)]) {
    if (c.startsWith(ROOT) && fs.existsSync(c) && fs.statSync(c).isFile()) {
      return Promise.resolve(new Response(fs.readFileSync(c, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
  }
  return Promise.resolve(new Response('not found', { status: 404 }));
}

async function waitFor(cond, ms = 10000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (cond()) return;
    await sleep(20);
  }
  throw new Error(`timed out waiting for ${label}; data-phase=${document.body.dataset.phase}`);
}

function setValue(testid, value) {
  const el = q(testid);
  expect(el, testid).toBeTruthy();
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

const visible = (el) => !!el && !el.closest('[hidden]');

beforeAll(async () => {
  const html = fs.readFileSync(path.join(ROOT, 'game', 'index.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach((s) => s.remove());
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
  window.history.replaceState({}, '', '/game/?seed=7&entry=random&speed=4');
  globalThis.fetch = fileFetch;
  window.fetch = fileFetch;
  await import('../../game/src/main.js');
  await waitFor(() => document.body.dataset.phase === 'notice' && q('btn-start'), 10000, 'notice page');
}, 20000);

describe('兩拍：事件拍 → 結算拍 → 下一年（有動畫）', () => {
  it('只點選項和看今年結算，也會走到結局頁', async () => {
    q('btn-start').click();
    await waitFor(() => document.body.dataset.phase === 'year', 5000, 'year page');
    let settleSeen = 0;
    let decisions = 0;
    const t0 = Date.now();
    while (document.body.dataset.phase === 'year' && Date.now() - t0 < 90000) {
      const bar = q('settle-bar');
      if (visible(bar) && bar.dataset.active === 'true') {
        settleSeen++;
        // 結算中，上方年紀是結算的那一年，不是下一年
        expect(q('year-beat').textContent).toBe(`${q('year-age').textContent} 歲結算中`);
      }
      const cont = q('btn-continue');
      if (cont) {
        await sleep(200); // 等開獎（4 倍速 0.15 秒）
        q('btn-continue')?.click();
        continue;
      }
      const dlg = q('decision-dialog');
      if (dlg) {
        // 事件拍：上方年紀 = 對話框上的年紀，標「進行中」
        const chip = dlg.querySelector('.chip-age')?.textContent || '';
        expect(chip).toBe(`${q('year-age').textContent} 歲`);
        expect(q('year-beat').textContent).toBe(`● ${q('year-age').textContent} 歲進行中`);
        const opt = qa('decision-option', dlg).find((b) => !b.disabled);
        decisions++;
        opt.click();
        // 同一個框原地變形：外框還是同一個元素
        expect(q('decision-dialog')).toBe(dlg);
        continue;
      }
      await sleep(40);
    }
    expect(document.body.dataset.phase).toBe('ending');
    expect(decisions).toBeGreaterThan(3);
    expect(settleSeen).toBeGreaterThan(5);
  }, 100000);
});
