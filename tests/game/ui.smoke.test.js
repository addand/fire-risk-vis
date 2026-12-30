// @vitest-environment happy-dom
/**
 * 畫面組的互動冒煙測試（不需要瀏覽器）：直接掛 game/src/ui/app.js 與真引擎，
 * 走表單驗證 → 通知單 → 一年一畫面（__game 逐年、點選項、對話框）→ 結局 → 重活／再抽，
 * 以及用假計時器跑 4× autoplay。ui.dom.test.js 則測 main.js 的 speed=max 自動跑完。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../../game/src/engine/index.js';
import events from '../../game/data/events.json';
import gray from '../../game/data/gray.json';
import codenames from '../../game/data/codenames.json';
import story from '../../game/data/story.json';
import { createApp } from '../../game/src/ui/app.js';

const ROOT = path.resolve(__dirname, '..', '..');
const RAW = { events, gray, codenames, story };
const LIB = E.loadLibrary(RAW);
const MARKET = E.prepareMarket(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/tw_investor_annual.json'), 'utf8')));

const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const qa = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)];

function mount(over = {}) {
  document.body.innerHTML = '<main id="app"></main>';
  const params = { seed: 42, seedGiven: true, entry: 'form', entryExplicit: false, speed: 1, autoplay: null, test: true, ...over };
  const app = createApp({
    root: document.getElementById('app'), engine: E, library: LIB, market: MARKET, raw: RAW, params,
    currentYear: 2026, assumptions: E.ASSUMPTIONS, baseUrl: '/',
  });
  app.boot();
  return app;
}

afterEach(() => vi.useRealTimers());

describe('第 1、2 頁', () => {
  it('表單有必要的 testid、會擋不合理的輸入、送出後到通知單', () => {
    mount();
    expect(document.body.dataset.phase).toBe('entry');
    for (const id of ['entry-page', 'input-age', 'input-retire-age', 'input-assets', 'input-home', 'input-loan-balance', 'input-loan-monthly',
      'input-spend', 'input-insurance', 'input-family', 'input-portfolio', 'btn-retire-now', 'btn-random-life', 'assumptions-toggle']) {
      expect(q(id), id).toBeTruthy();
    }
    q('assumptions-toggle').click();
    expect(q('assumptions-panel').hidden).toBe(false);
    expect(q('assumptions-panel').querySelectorAll('li').length).toBeGreaterThan(10);

    q('input-age').value = '90';
    q('btn-retire-now').click();
    expect(document.body.dataset.phase).toBe('entry');
    expect(q('input-age').getAttribute('aria-invalid')).toBe('true');
    q('input-age').value = '55';
    q('input-retire-age').value = '50';
    q('btn-retire-now').click();
    expect(document.body.dataset.phase).toBe('entry');
    q('input-retire-age').value = '60';
    q('input-family').value = 'single';
    q('btn-retire-now').click();

    expect(document.body.dataset.phase).toBe('notice');
    for (const id of ['notice-page', 'notice-number', 'notice-codename', 'notice-summary', 'notice-chart', 'btn-start']) expect(q(id), id).toBeTruthy();
    expect(q('notice-number').textContent).toMatch(/TW-\d{4}-\?\?\?\?/);
    expect(q('notice-chart').querySelectorAll('path.gray-line').length).toBe(100);
    expect(q('bar-wealth')).toBeNull(); // 通知單不放三個指標
    expect(window.__game).toBeUndefined(); // createApp 不自己掛 __game（main.js 才掛）
  });
});

describe('第 3、4 頁', () => {
  it('__game 逐年推進、點選項、對話框，畫面跟著 getState()', () => {
    const app = mount({ entry: 'random' });
    expect(document.body.dataset.phase).toBe('notice');
    q('btn-start').click();
    expect(document.body.dataset.phase).toBe('year');
    app.api.reset(42);
    for (const id of ['year-page', 'year-age', 'year-calendar', 'year-assets', 'bar-wealth', 'bar-health', 'bar-happiness', 'year-chart', 'year-log',
      'btn-pause', 'btn-speed-1', 'btn-speed-2', 'btn-speed-4', 'btn-next-year']) {
      expect(q(id), id).toBeTruthy();
    }
    const seen = new Set();
    for (let guard = 0; guard < 300 && document.body.dataset.phase === 'year'; guard++) {
      const s = app.api.getState();
      if (s.phase === 'decision') {
        seen.add(s.pending.severity);
        if (s.pending.severity === 'small') expect(q('inline-choice')).toBeTruthy();
        else {
          const d = q('decision-dialog');
          expect(d.getAttribute('role')).toBe('dialog');
          expect(d.getAttribute('data-severity')).toBe(s.pending.severity);
          expect(document.activeElement).toBe(d);
        }
        const opts = qa('decision-option');
        expect(opts.map((o) => o.getAttribute('data-option-id'))).toEqual(s.pending.options.map((o) => o.id));
        opts.at(-1).click();
        if (document.body.dataset.phase !== 'year') break;
        expect(q('decision-result')).toBeTruthy();
        q('btn-continue')?.click();
      } else if (s.phase === 'running') {
        q('btn-next-year').click();
        if (document.body.dataset.phase !== 'year') break;
        const now = app.api.getState();
        expect(q('year-age').textContent).toBe(String(now.age));
        expect(q('year-calendar').textContent).toBe(String(now.calendarYear));
        for (const k of ['wealth', 'health', 'happiness']) expect(q(`bar-${k}`).getAttribute('data-value')).toBe(String(Math.round(now.indices[k])));
        for (const el of qa('log-entry')) expect(el.getAttribute('data-kind')).toBeTruthy();
      } else break;
    }
    expect(seen.size).toBeGreaterThan(0);
    if (document.body.dataset.phase !== 'ending') app.api.runToEnd('neutral');
    expect(document.body.dataset.phase).toBe('ending');
    const s = app.api.getState();
    expect(q('ending-type').getAttribute('data-type')).toBe(s.ending.type);
    expect(q('ending-number').textContent).toContain(s.noticeNo);
    expect(q('ending-grid').querySelectorAll('.sq').length).toBe(100);
    expect(q('ending-grid').querySelectorAll('.sq.mine').length).toBe(1);
    expect(q('ending-reveal-chart').querySelector('path.own-line')).toBeTruthy();
    expect(q('ending-sankey').querySelectorAll('path.sk-link').length).toBeGreaterThan(1);
    expect(q('ending-scatter').querySelector('circle.mine')).toBeTruthy();
    expect(q('btn-full-analysis').getAttribute('href')).toBe('/');

    q('btn-relive').click();
    expect(document.body.dataset.phase).toBe('year');
    expect(app.api.getState().seed).toBe(42);
    expect(app.api.getState().history.length).toBe(0);
    app.api.runToEnd('frugal');
    q('btn-redraw').click();
    expect(document.body.dataset.phase).toBe('entry');
    expect(app.api.getState()).toBeNull();
  });

  it('autoplay 4× 用假計時器跑到結局', () => {
    vi.useFakeTimers();
    const app = mount({ entry: 'random', autoplay: 'random', speed: 4 });
    expect(document.body.dataset.phase).toBe('notice');
    for (let i = 0; i < 2000 && document.body.dataset.phase !== 'ending'; i++) vi.advanceTimersByTime(400);
    expect(document.body.dataset.phase).toBe('ending');
    expect(app.api.getState().phase).toBe('over');
  });

  it('autoplay + speed=max 直接到結局，結果和引擎 runToEnd 一致', () => {
    const app = mount({ entry: 'random', autoplay: 'neutral', speed: 'max' });
    expect(document.body.dataset.phase).toBe('ending');
    const g = E.createGame({ inputs: E.randomInputs(42, 2026), seed: 42, library: LIB, market: MARKET });
    const ref = E.runToEnd(g, E.BOTS.neutral);
    expect(app.api.getState().ending).toEqual(ref.ending);
  });
});
