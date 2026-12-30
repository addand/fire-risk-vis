// @vitest-environment happy-dom
/**
 * 畫面組的互動冒煙測試（不需要瀏覽器）：直接掛 game/src/ui/app/app.js 與真引擎，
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
import { createApp } from '../../game/src/ui/app/app.js';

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
    for (const id of ['entry-page', 'entry-cover', 'cover-chart', 'btn-random-life', 'btn-own-conditions', 'entry-form', 'input-retire-age', 'input-assets', 'input-spend',
      'opt-home-own', 'opt-home-rent', 'opt-home-family', 'opt-mortgage-paid', 'opt-mortgage-paying', 'opt-partner-yes', 'opt-partner-no', 'opt-kids-yes', 'opt-kids-no',
      'opt-insurance-yes', 'opt-insurance-no', 'input-premium', 'opt-portfolio-conservative', 'opt-portfolio-balanced', 'opt-portfolio-aggressive',
      'monthly-summary', 'btn-retire-now', 'assumptions-toggle']) {
      expect(q(id), id).toBeTruthy();
    }
    // 封面：抽人生按鈕在表單前面，表單預設收起，封面的 100 條線是示意
    const btns = [...document.querySelectorAll('[data-testid="btn-random-life"], [data-testid="btn-own-conditions"], [data-testid="btn-retire-now"]')].map((b) => b.dataset.testid);
    expect(btns).toEqual(['btn-random-life', 'btn-own-conditions', 'btn-retire-now']);
    expect(q('entry-form').hidden).toBe(true);
    expect(q('cover-chart').querySelectorAll('path.gray-line').length).toBe(100);
    q('btn-own-conditions').click();
    expect(q('entry-form').hidden).toBe(false);
    expect(q('btn-own-conditions').getAttribute('aria-expanded')).toBe('true');
    expect(q('btn-retire-now').textContent).toBe('退休！');

    q('assumptions-toggle').click();
    expect(q('assumptions-panel').hidden).toBe(false);
    expect(q('assumptions-panel').querySelectorAll('li').length).toBeGreaterThan(10);

    // 選了才展開：租屋 → 月租金；自有房還在繳 → 每月繳、還剩幾年、幾歲繳完；選中的有 ✓
    q('opt-home-rent').click();
    expect(q('input-rent')).toBeTruthy();
    expect(q('opt-mortgage-paid')).toBeNull();
    expect(q('opt-home-rent').getAttribute('aria-checked')).toBe('true');
    expect(q('opt-home-rent').textContent).toContain('✓');
    q('opt-home-family').click();
    expect(q('input-rent')).toBeNull();
    q('opt-home-own').click();
    q('opt-mortgage-paying').click();
    expect(q('input-mortgage-monthly')).toBeTruthy();
    q('input-mortgage-years').value = '8';
    q('input-mortgage-years').dispatchEvent(new Event('input'));
    expect(q('mortgage-end-note').textContent).toBe('預計 67 歲繳完房貸');
    expect(q('monthly-summary').textContent).toContain('房貸');
    q('opt-insurance-no').click();
    expect(q('input-premium')).toBeNull();
    q('opt-portfolio-aggressive').click();
    expect(q('portfolio-note').textContent).toContain('起伏很大');

    q('input-retire-age').value = '90';
    q('btn-retire-now').click();
    expect(document.body.dataset.phase).toBe('entry');
    expect(q('input-retire-age').getAttribute('aria-invalid')).toBe('true');
    q('input-retire-age').value = '60';
    q('opt-partner-no').click();
    q('opt-kids-no').click();
    q('btn-retire-now').click();

    expect(document.body.dataset.phase).toBe('notice');
    for (const id of ['notice-page', 'notice-number', 'notice-codename', 'notice-summary', 'notice-chart', 'btn-start']) expect(q(id), id).toBeTruthy();
    expect(q('notice-number').textContent).toMatch(/TW-\d{4}-\?\?\?\?/);
    expect(q('notice-chart').querySelectorAll('path.gray-line').length).toBe(100);
    expect(q('bar-wealth')).toBeNull(); // 通知單不放三個指標
    expect(window.__game).toBeUndefined(); // createApp 不自己掛 __game（main.js 才掛）
  });
});

/** 年底結算畫面（Alex 2026-12-30）：1× 停下來等按；數字和引擎一樣，年初 + 各列 = 年底。按了才往下。 */
function pressSettle(state, yi) {
  const c = q('settle-card');
  expect(c, `settle card for year ${yi}`).toBeTruthy();
  expect(c.dataset.yearIndex).toBe(String(yi));
  const h = state.history.find((x) => x.yearIndex === yi);
  expect(q('settle-card-start').textContent).toBe(`${Math.round(h.ledger.start).toLocaleString('en-US')} 萬`);
  expect(q('settle-card-end').textContent).toBe(`${Math.round(h.assets).toLocaleString('en-US')} 萬`);
  const sum = qa('settle-card-ledger').length ? [...q('settle-card-ledger').querySelectorAll('li[data-value]')].reduce((a, el) => a + Number(el.dataset.value), 0) : 0;
  expect(Math.abs(h.ledger.start + sum - h.assets)).toBeLessThan(1e-6);
  expect(q('btn-next-year').disabled).toBe(true);
  // 點卡片本身只跳到結果，不會往下一年
  c.click();
  expect(q('settle-card')).toBeTruthy();
  q('btn-settle-next').click();
  expect(q('settle-card')).toBeNull();
}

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
    let diceSeen = 0;
    let cards = 0;
    for (let guard = 0; guard < 300 && document.body.dataset.phase === 'year'; guard++) {
      const s = app.api.getState();
      if (s.phase === 'decision') {
        seen.add(s.pending.severity);
        // 小事件也是對話框（Alex 2026-12-30）
        expect(q('inline-choice')).toBeNull();
        const d = q('decision-dialog');
        expect(d.getAttribute('role')).toBe('dialog');
        expect(d.getAttribute('data-severity')).toBe(s.pending.severity);
        if (s.pending.severity === 'small') expect(d.classList.contains('dialog-small')).toBe(true);
        expect(document.activeElement).toBe(d);
        const all = qa('decision-option');
        expect(all.map((o) => o.getAttribute('data-option-id'))).toEqual(s.pending.options.map((o) => o.id));
        // 付不起的選項是停用的
        for (const o of s.pending.options) expect(all.find((b) => b.getAttribute('data-option-id') === o.id).disabled).toBe(!!o.disabled);
        const opts = all.filter((b) => !b.disabled);
        const chosen = opts.at(-1).getAttribute('data-option-id');
        opts.at(-1).click();
        if (document.body.dataset.phase !== 'year') break;
        expect(q('decision-result')).toBeTruthy();
        // 有擲骰的選項：結果畫面有風險檢定條、指針上的點數和大字結果
        const card = events.events.find((e) => e.id === s.pending.eventId);
        if (card?.options.find((o) => o.id === chosen)?.dice) {
          diceSeen++;
          expect(q('dice-block')).toBeTruthy();
          expect(q('dice-roll').textContent).toMatch(/^\d{1,3}$/);
          expect(q('dice-headline').textContent.length).toBeGreaterThan(0);
        }
        q('btn-continue')?.click();
        if (q('settle-card')) pressSettle(app.api.getState(), s.pending.yearIndex);
        if (document.body.dataset.phase !== 'year') break;
        // 收起以後跑完年底結算：結算條寫的是事件那一年，數字加得起來；上方換成下一年
        const after = app.api.getState();
        const hy = after.history.find((x) => x.yearIndex === s.pending.yearIndex);
        expect(q('settle-bar').dataset.yearIndex).toBe(String(hy.yearIndex));
        expect(q('settle-stock').textContent).toContain(`${Math.abs(Math.round(hy.stockReturn * 100))}%`);
        expect(q('settle-split').textContent).toContain('事件與生活');
        expect(q('year-age').textContent).toBe(String(after.age));
        for (const k of ['wealth', 'health', 'happiness']) expect(q(`bar-${k}`).getAttribute('data-value')).toBe(String(Math.round(after.indices[k])));
      } else if (s.phase === 'running') {
        q('btn-next-year').click();
        if (document.body.dataset.phase !== 'year') break;
        const now = app.api.getState();
        if (now.phase !== 'decision') {
          cards++;
          pressSettle(now, now.history.at(-1).yearIndex);
          if (document.body.dataset.phase !== 'year') break;
        }
        // 事件拍：上方年紀是事件那一年，資產、股債和三個指標是那一年年初的數字，不偷跑（Alex 2026-12-30）
        const ev = now.phase === 'decision';
        const at = ev ? now.pending : now;
        const hy = ev ? now.history.find((x) => x.yearIndex === now.pending.yearIndex) : null;
        const shownIdx = ev ? hy.start : now.indices;
        const shownAssets = ev ? hy.start.assets : now.assets;
        expect(q('year-age').textContent).toBe(String(at.age));
        expect(q('year-calendar').textContent).toBe(String(at.calendarYear));
        expect(q('year-assets').textContent).toBe(`${Math.round(shownAssets).toLocaleString('en-US')} 萬`);
        for (const k of ['wealth', 'health', 'happiness']) expect(q(`bar-${k}`).getAttribute('data-value')).toBe(String(Math.round(shownIdx[k])));
        if (ev) {
          expect(q('year-beat').textContent).toBe(`● ${now.pending.age} 歲進行中`);
          // 紀錄只到去年：今年的事還沒結算
          expect(qa('log-entry').some((el) => el.closest('.log-year')?.dataset.yearIndex === String(now.pending.yearIndex))).toBe(false);
        } else {
          // 沒有事件的年份：結算條是剛過完的那一年
          const last = now.history.at(-1);
          expect(q('settle-bar').dataset.yearIndex).toBe(String(last.yearIndex));
        }
        for (const el of qa('log-entry')) expect(el.getAttribute('data-kind')).toBeTruthy();
        // 頂列：股票、債券金額 = 總資產 × 比例；紀錄最多列 3 年
        const pos = Math.max(0, shownAssets);
        expect(q('year-stock').textContent).toBe(`${Math.round(pos * now.stockShare).toLocaleString('en-US')} 萬`);
        expect(q('year-bond').textContent).toBe(`${Math.round(pos * now.bondShare).toLocaleString('en-US')} 萬`);
        expect(document.querySelectorAll('.log-year').length).toBeLessThanOrEqual(3);
        // 每年那一行寫出這一年花了多少和生活等級，和引擎一致
        const last = ev ? now.history.filter((x) => x.yearIndex < now.pending.yearIndex).at(-1) : now.history.at(-1);
        if (last && q('log-spend')) {
          const spendText = (last.gap || 0) > 0.5 ? `這一年只花得起 ${Math.round(last.spending)} 萬，原本要 ${Math.round(last.need)} 萬` : `這一年花了 ${Math.round(last.spending)} 萬`;
          expect(q('log-spend').textContent).toContain(spendText);
          expect(q('log-spend').getAttribute('data-lifestyle')).toBe(last.lifestyle);
        }
      } else break;
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(diceSeen).toBeGreaterThan(0);
    expect(cards).toBeGreaterThan(0);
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
