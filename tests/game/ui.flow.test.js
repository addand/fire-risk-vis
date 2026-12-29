// @vitest-environment happy-dom
/**
 * 不用瀏覽器的「手動玩一局」：在 happy-dom 裡照 e2e/game.spec.js 的流程，用 data-testid 點：
 * 表單 → 我現在就退休 → 通知單 → 開始退休 → 小事件／對話框 → 結局頁（?seed=42&speed=max&test=1）。
 * 讓 E2E 的流程在本機（沒有 Chromium）也先驗證一次。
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
  window.history.replaceState({}, '', '/game/?seed=42&speed=max&test=1');
  globalThis.fetch = fileFetch;
  window.fetch = fileFetch;
  await import('../../game/src/main.js');
  await waitFor(() => document.body.dataset.phase === 'entry' && q('entry-page'), 10000, 'entry page');
}, 20000);

describe('happy-dom：用 data-testid 從表單玩到結局', () => {
  it('表單 → 通知單', async () => {
    for (const id of ['input-age', 'input-retire-age', 'input-assets', 'input-home', 'input-loan-balance', 'input-loan-monthly', 'input-spend', 'input-insurance', 'input-family', 'input-portfolio', 'btn-retire-now', 'btn-random-life', 'assumptions-toggle']) {
      expect(q(id), id).toBeTruthy();
    }
    setValue('input-age', 58);
    setValue('input-retire-age', 60);
    setValue('input-assets', 1200);
    setValue('input-home', 'own');
    setValue('input-loan-balance', 0);
    setValue('input-loan-monthly', 0);
    setValue('input-spend', 40000);
    setValue('input-insurance', 'yes');
    setValue('input-family', 'partner_kids');
    q('btn-retire-now').click();
    await waitFor(() => document.body.dataset.phase === 'notice', 5000, 'notice page');
    for (const id of ['notice-page', 'notice-number', 'notice-codename', 'notice-summary', 'notice-chart', 'btn-start']) expect(q(id), id).toBeTruthy();
    expect(q('notice-number').textContent).toMatch(/\?{4}/);
    expect(q('bar-wealth')).toBeFalsy();
    const s = window.__game.getState();
    expect(s.inputs).toMatchObject({ age: 58, retireAge: 60, assets: 1200, home: 'own', family: 'partner_kids', insurance: true, monthlySpend: 40000 });
    expect(s.seed).toBe(42);
  });

  it('開始退休 → 一路選到結局頁', async () => {
    q('btn-start').click();
    await waitFor(() => document.body.dataset.phase !== 'notice', 5000, 'year page');
    let clicks = 0;
    for (let i = 0; i < 3000 && document.body.dataset.phase !== 'ending'; i++) {
      const cont = q('btn-continue');
      if (visible(cont)) { cont.click(); clicks++; await sleep(0); continue; }
      const dlg = q('decision-dialog');
      const dlgOpts = dlg ? qa('decision-option', dlg).filter((b) => !b.disabled) : [];
      if (visible(dlg) && dlgOpts.length) { dlgOpts[clicks % dlgOpts.length].click(); clicks++; await sleep(0); continue; }
      const inl = qa('inline-choice').flatMap((c) => qa('decision-option', c)).filter((b) => !b.disabled && visible(b));
      if (inl.length) { inl[clicks % inl.length].click(); clicks++; await sleep(0); continue; }
      const next = q('btn-next-year');
      if (visible(next) && !next.disabled && window.__game.getState().phase === 'running') next.click();
      await sleep(5);
    }
    expect(document.body.dataset.phase, JSON.stringify(window.__game.getRecord())).toBe('ending');
    const s = window.__game.getState();
    expect(s.phase).toBe('over');
    expect(clicks).toBeGreaterThan(0);
    expect(s.decisions.length).toBeGreaterThan(0);
    expect(q('ending-type').getAttribute('data-type')).toBe(s.ending.type);
    for (const id of ['ending-card', 'ending-number', 'ending-story', 'ending-reflection', 'ending-averages', 'ending-grid', 'ending-decisions', 'btn-redraw', 'btn-relive', 'btn-full-analysis']) expect(q(id), id).toBeTruthy();
  });

  it('紀錄可以在引擎重播（畫面上的選擇＝引擎紀錄）', async () => {
    const { loadAll } = await import('../../game/sim.js');
    const ctx = await loadAll();
    const rec = window.__game.getRecord();
    const replayed = ctx.engine.replay(JSON.parse(JSON.stringify(rec)), { library: ctx.library, market: ctx.market }).getState();
    expect(replayed.ending).toEqual(window.__game.getState().ending);
  });

  it('重活這一生：同一個世界（死亡年齡、代號不變）', async () => {
    const before = window.__game.getState();
    q('btn-relive').click();
    await waitFor(() => document.body.dataset.phase !== 'ending', 5000, 'relive');
    const s = window.__game.getState();
    expect(s.seed).toBe(before.seed);
    expect(s.fate.deathAge).toBe(before.fate.deathAge);
    expect(s.codename).toBe(before.codename);
    expect(s.yearIndex).toBe(0);
  });
});
