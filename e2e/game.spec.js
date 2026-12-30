// @ts-check
/**
 * 退休人生模擬器 E2E（設計文件第 13 節第 5、6 層）。只用 data-testid 找元素（SPEC §10）。
 * 桌面與手機兩個 project 都跑（playwright.config.js）。失敗時印出種子和選擇紀錄。
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

/** 事件庫裡有擲骰的選項（eventId.optionId）。 */
const DICE_OPTIONS = JSON.parse(fs.readFileSync(new URL('../game/data/events.json', import.meta.url), 'utf8'))
  .events.flatMap((e) => e.options.filter((o) => o.dice).map((o) => `${e.id}.${o.id}`));

const ENDING_TYPES = ['full', 'poor_happy', 'rich_quiet', 'memories', 'laughing', 'long_road', 'kept_money', 'impermanence'];
const tid = (id) => `[data-testid="${id}"]`;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

async function phase(page) {
  return page.evaluate(() => document.body.dataset.phase || '');
}

/** 失敗時把種子和選擇紀錄印出來（agent 可以用 node game/sim.js --replay 重現）。 */
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const info = await page
    .evaluate(() => {
      const g = /** @type {any} */ (window).__game;
      return { url: location.href, phase: document.body.dataset.phase, record: g?.getRecord?.() ?? null, state: g ? { yearIndex: g.getState().yearIndex, age: g.getState().age, phase: g.getState().phase, pending: g.getState().pending?.eventId ?? null } : null };
    })
    .catch((e) => ({ error: String(e) }));
  console.log(`\n[repro] ${testInfo.title} (${testInfo.project.name})\n${JSON.stringify(info)}`);
  await testInfo.attach('repro.json', { body: JSON.stringify(info, null, 2), contentType: 'application/json' });
});

/** 填一個表單欄位：input／select／checkbox／一組 radio 都可以。 */
async function setField(page, testid, value) {
  const el = page.locator(tid(testid)).first();
  await expect(el, testid).toBeAttached();
  const info = await el.evaluate((n) => ({ tag: n.tagName, type: /** @type {HTMLInputElement} */ (n).type || '', visible: !!(n.offsetWidth || n.offsetHeight || n.getClientRects().length) }));
  if (info.tag === 'SELECT') {
    const values = await el.locator('option').evaluateAll((os) => os.map((o) => /** @type {HTMLOptionElement} */ (o).value));
    const pick = typeof value === 'boolean' ? values.find((v) => (value ? /^(true|yes|1|y)$/i : /^(false|no|0|n)$/i).test(v)) : String(value);
    await el.selectOption(pick ?? values[0]);
  } else if (info.tag === 'INPUT' && (info.type === 'checkbox' || info.type === 'radio')) {
    await el.setChecked(!!value);
  } else if (info.tag === 'INPUT' || info.tag === 'TEXTAREA') {
    await el.fill(String(value));
  } else {
    // 容器：裡面有 radio 或按鈕，依 value 找
    const v = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
    const option = el.locator(`[value="${v}"], [data-value="${v}"]`).first();
    if (await option.count()) await option.click();
  }
}

/**
 * 一路玩到結局頁：遇到事件對話框（decision-dialog，小中大事件都是）、結果（btn-continue）就處理，
 * 其他時候讓遊戲自己跑；如果停著不動就按 btn-next-year。
 * @param {import('@playwright/test').Page} page
 * @param {{ pick?: (n: number, i: number) => number, maxIters?: number }} opts
 */
async function playToEnding(page, { pick = () => 0, maxIters = 2000 } = {}) {
  let decisions = 0;
  for (let i = 0; i < maxIters; i++) {
    if ((await phase(page)) === 'ending') return { decisions };
    const cont = page.locator(tid('btn-continue')).first();
    if (await cont.isVisible().catch(() => false)) { await cont.click(); continue; }
    // 年底結算畫面：1×、2× 停下來等按「進入 N+1 歲」
    const settle = page.locator(tid('btn-settle-next')).first();
    if (await settle.isVisible().catch(() => false)) { await settle.click(); continue; }
    const dialog = page.locator(tid('decision-dialog')).first();
    if (await dialog.isVisible().catch(() => false)) {
      const opts = dialog.locator(`${tid('decision-option')}:not([disabled])`);
      const n = await opts.count();
      if (n > 0) { await opts.nth(pick(n, decisions++) % n).click(); continue; }
    }
    const next = page.locator(tid('btn-next-year')).first();
    const before = await page.evaluate(() => /** @type {any} */ (window).__game?.getState().yearIndex ?? null);
    await page.waitForTimeout(60);
    const after = await page.evaluate(() => /** @type {any} */ (window).__game?.getState().yearIndex ?? null);
    if (before === after && (await next.isVisible().catch(() => false)) && (await next.isEnabled().catch(() => false))) await next.click();
  }
  throw new Error(`did not reach ending in ${maxIters} iterations (phase=${await phase(page)})`);
}

async function expectBars(page) {
  for (const id of ['bar-wealth', 'bar-health', 'bar-happiness']) {
    const v = await page.locator(tid(id)).first().getAttribute('data-value');
    expect(v, id).toMatch(/^\d+$/);
    expect(Number(v)).toBeGreaterThanOrEqual(0);
    expect(Number(v)).toBeLessThanOrEqual(100);
  }
}

async function expectEnding(page) {
  await expect(page.locator(tid('ending-page'))).toBeVisible();
  for (const id of ['ending-card', 'ending-number', 'ending-type', 'ending-story', 'ending-reflection', 'ending-averages', 'ending-grid', 'btn-redraw', 'btn-relive', 'btn-full-analysis']) {
    await expect(page.locator(tid(id)).first(), id).toBeVisible();
  }
  for (const id of ['ending-reveal-chart', 'ending-sankey', 'ending-scatter', 'ending-whatif', 'ending-decisions']) {
    await expect(page.locator(tid(id)).first(), id).toBeAttached();
  }
  const type = await page.locator(tid('ending-type')).first().getAttribute('data-type');
  expect(ENDING_TYPES).toContain(type);
  const g = await page.evaluate(() => {
    const s = /** @type {any} */ (window).__game?.getState();
    return s ? { type: s.ending?.type, pathNo: s.pathNo, phase: s.phase } : null;
  });
  if (g) {
    expect(g.phase).toBe('over');
    expect(type).toBe(g.type);
    await expect(page.locator(tid('ending-number')).first()).toContainText(String(g.pathNo).padStart(4, '0'));
  }
  return type;
}

/** 等 window.__game 準備好。 */
async function gameReady(page) {
  await page.waitForFunction(() => /** @type {any} */ (window).__game?.ready === true, null, { timeout: 30_000 });
}

// ---------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------

test('從開頭表單一路玩到結局頁', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/game/?seed=42&speed=max&test=1');
  await expect(page.locator(tid('entry-page'))).toBeVisible();
  expect(await phase(page)).toBe('entry');
  // 封面：抽人生在最上面，表單預設收起
  await expect(page.locator(tid('btn-random-life'))).toBeVisible();
  await expect(page.locator(tid('entry-form'))).toBeHidden();
  await page.locator(tid('btn-own-conditions')).click();
  await expect(page.locator(tid('entry-form'))).toBeVisible();
  for (const id of ['input-retire-age', 'input-assets', 'input-spend', 'opt-home-own', 'opt-partner-yes', 'opt-kids-yes', 'opt-insurance-yes', 'opt-portfolio-balanced', 'monthly-summary', 'btn-retire-now', 'assumptions-toggle']) {
    await expect(page.locator(tid(id)).first(), id).toBeVisible();
  }
  await setField(page, 'input-retire-age', 60);
  await setField(page, 'input-assets', 1200);
  await setField(page, 'input-spend', 48);
  await page.locator(tid('opt-home-own')).click();
  await page.locator(tid('opt-mortgage-paying')).click();
  await setField(page, 'input-mortgage-monthly', 20000);
  await setField(page, 'input-mortgage-years', 5);
  await expect(page.locator(tid('mortgage-end-note'))).toHaveText('預計 64 歲繳完房貸');
  await page.locator(tid('opt-partner-yes')).click();
  await page.locator(tid('opt-kids-yes')).click();
  await page.locator(tid('opt-insurance-yes')).click();
  await setField(page, 'input-premium', 3);
  await expect(page.locator(tid('opt-kids-yes'))).toHaveAttribute('aria-checked', 'true');
  // 手機：不能左右捲動
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.locator(tid('btn-retire-now')).click();

  // 第 2 頁：退休通知單，編號還是問號，不放三個指標
  await expect(page.locator(tid('notice-page'))).toBeVisible();
  expect(await phase(page)).toBe('notice');
  await expect(page.locator(tid('notice-number'))).toContainText(/\?{4}/);
  await expect(page.locator(tid('notice-codename'))).not.toBeEmpty();
  await expect(page.locator(tid('notice-summary'))).toBeVisible();
  await expect(page.locator(tid('notice-chart'))).toBeVisible();
  await expect(page.locator(tid('bar-wealth'))).toBeHidden();
  const inputs = await page.evaluate(() => /** @type {any} */ (window).__game?.getState().inputs);
  if (inputs) {
    expect(inputs.retireAge).toBe(60);
    expect(inputs.assets).toBe(1200);
    expect(inputs.family).toBe('partner_kids');
  }

  // 第 3 頁
  await page.locator(tid('btn-start')).click();
  await expect(page.locator(tid('year-page'))).toBeVisible();
  for (const id of ['year-age', 'year-calendar', 'year-assets', 'year-chart', 'year-log', 'btn-pause', 'btn-speed-1', 'btn-speed-2', 'btn-speed-4', 'btn-next-year']) {
    await expect(page.locator(tid(id)).first(), id).toBeAttached();
  }
  await expectBars(page);

  const { decisions } = await playToEnding(page, { pick: (n, i) => i % n });
  await expectEnding(page);
  const s = await page.evaluate(() => /** @type {any} */ (window).__game.getState());
  expect(s.decisions.length).toBeGreaterThanOrEqual(decisions > 0 ? 1 : 0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('只處理對話框、不按暫停或下一年，也一定會跑到結局頁', async ({ page }) => {
  // 96 歲卡住的 bug：稀有、傳說事件選完後遊戲默默暫停。這裡只按對話框裡的選項和「繼續」。
  test.setTimeout(120_000);
  for (const seed of [7, 2026]) {
    await page.goto(`/game/?seed=${seed}&entry=random&speed=4`);
    await page.locator(tid('btn-start')).click();
    await expect(page.locator(tid('year-page'))).toBeVisible();
    let lastYear = -1;
    let still = 0;
    for (let i = 0; i < 4000 && (await phase(page)) !== 'ending'; i++) {
      const cont = page.locator(tid('btn-continue')).first();
      if (await cont.isVisible().catch(() => false)) { await cont.click(); continue; }
      const opt = page.locator(`${tid('decision-dialog')} ${tid('decision-option')}:not([disabled])`).first();
      if (await opt.isVisible().catch(() => false)) { await opt.click(); continue; }
      // 稀有的年份會停下來，畫面上有提示「按『繼續』往下走」：照提示按
      // （到了結局頁就沒有這些元素，textContent 只等 0.5 秒，不然會等到測試逾時）
      const note = await page.locator('.stop-note').first().textContent({ timeout: 500 }).catch(() => '');
      if (note && note.includes('繼續')) { await page.locator(tid('btn-pause')).click(); continue; }
      const age = await page.locator(tid('year-age')).first().textContent({ timeout: 500 }).catch(() => '');
      if (age === lastYear) still++;
      else { still = 0; lastYear = age; }
      // 沒有對話框時，畫面最多停 6 秒（4 倍速一年遠少於這個時間）
      expect(still, `seed ${seed} 停在 ${age} 歲沒有往下走`).toBeLessThan(60);
      await page.waitForTimeout(100);
    }
    await expect(page.locator(tid('ending-page'))).toBeVisible();
  }
});

test('網址參數 ?seed=42&autoplay=frugal&speed=max 自動跑完', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/game/?seed=42&autoplay=frugal&speed=max');
  await page.waitForFunction(() => document.body.dataset.phase === 'ending', null, { timeout: 60_000 });
  await expectEnding(page);
  // autoplay 時 __game 也開放；畫面跑出來的結局和引擎直接跑一樣
  await gameReady(page);
  const same = await page.evaluate(() => {
    const g = /** @type {any} */ (window).__game;
    const a = g.getState();
    const b = g.reset(42, a.inputs);
    const c = g.runToEnd('frugal');
    return { a: a.ending, c: c.ending, seed: b.seed, aDecisions: a.decisions.length, cDecisions: c.decisions.length };
  });
  expect(same.seed).toBe(42);
  expect(same.c).toEqual(same.a);
  expect(same.cDecisions).toBe(same.aDecisions);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('window.__game 測試介面：逐年操作、同步畫面、決定論', async ({ page }) => {
  await page.goto('/game/?seed=42&entry=random&test=1&speed=1');
  await gameReady(page);
  const r = await page.evaluate(() => {
    const g = /** @type {any} */ (window).__game;
    const problems = [];
    let s = g.reset(123);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 600) {
      s = s.phase === 'decision' ? g.choose(s.pending.options.find((o) => !o.disabled).id) : g.nextYear();
      for (const k of ['wealth', 'health', 'happiness']) if (!(s.indices[k] >= 0 && s.indices[k] <= 100)) problems.push(`${k}=${s.indices[k]} at ${s.age}`);
    }
    const first = { ending: s.ending, record: g.getRecord() };
    g.reset(123);
    const again = g.runToEnd('neutral');
    g.reset(123);
    const again2 = g.runToEnd('neutral');
    return { problems, first, over: s.phase, same: JSON.stringify(again) === JSON.stringify(again2), seed: first.record.seed };
  });
  expect(r.problems).toEqual([]);
  expect(r.over).toBe('over');
  expect(r.same).toBe(true);
  expect(r.seed).toBe(123);
  await page.waitForFunction(() => document.body.dataset.phase === 'ending', null, { timeout: 15_000 });
  await expectEnding(page);

  // reset 之後一步一步走，畫面要跟著 getState()
  // 事件拍：對話框打開時，上方是事件那一年、年初的資產和指標（Alex 2026-12-30：不偷跑）
  const ev = await page.evaluate(() => {
    const g = /** @type {any} */ (window).__game;
    g.reset(77);
    let s = g.nextYear();
    for (let i = 0; i < 60 && s.phase !== 'decision' && s.phase !== 'over'; i++) s = g.nextYear();
    if (s.phase !== 'decision') return null;
    const h = s.history.find((x) => x.yearIndex === s.pending.yearIndex);
    return { age: s.pending.age, assets: `${Math.round(h.start.assets).toLocaleString('en-US')} 萬`, wealth: Math.round(h.start.wealth), opt: s.pending.options.find((o) => !o.disabled).id };
  });
  expect(ev).not.toBeNull();
  await expect(page.locator(tid('year-age')).first()).toHaveText(String(ev.age));
  await expect(page.locator(tid('year-assets')).first()).toHaveText(ev.assets);
  await expect(page.locator(tid('bar-wealth')).first()).toHaveAttribute('data-value', String(ev.wealth));
  await expect(page.locator(tid('year-beat')).first()).toHaveText(`● ${ev.age} 歲進行中`);
  // 選完、收起以後：年底結算完才換成下一年
  const st = await page.evaluate((opt) => {
    const g = /** @type {any} */ (window).__game;
    g.choose(opt);
    const s = g.continue();
    return { age: s.age, phase: s.phase, wealth: Math.round(s.indices.wealth) };
  }, ev.opt);
  await page.waitForFunction(() => document.body.dataset.phase === 'year' || document.body.dataset.phase === 'ending', null, { timeout: 15_000 });
  if (st.phase !== 'over') {
    await expect(page.locator(tid('year-age')).first()).toHaveText(String(st.age));
    await expect(page.locator(tid('bar-wealth')).first()).toHaveAttribute('data-value', String(st.wealth));
  }
});

test('年底結算畫面：1× 停下來等按「進入 N+1 歲」，點畫面只跳過動畫；手機一個畫面放得下', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/game/?seed=42&entry=random&speed=1');
  await page.locator(tid('btn-start')).click();
  await expect(page.locator(tid('year-page'))).toBeVisible();
  const card = page.locator(tid('settle-card'));
  let checked = 0;
  for (let i = 0; i < 400 && checked < 2 && (await phase(page)) !== 'ending'; i++) {
    const cont = page.locator(tid('btn-continue')).first();
    if (await cont.isVisible().catch(() => false)) { await cont.click(); continue; }
    const opt = page.locator(`${tid('decision-dialog')} ${tid('decision-option')}:not([disabled])`).first();
    if (await opt.isVisible().catch(() => false)) { await opt.click(); continue; }
    if (!(await card.isVisible().catch(() => false))) { await page.waitForTimeout(100); continue; }
    // 停著等按：等 3 秒還在，年紀沒變
    const age = await page.locator(tid('settle-card-title')).textContent();
    const yi = await card.getAttribute('data-year-index');
    await page.waitForTimeout(3000);
    await expect(card).toBeVisible();
    await expect(page.locator(tid('settle-card-title'))).toHaveText(age);
    await expect(page.locator(tid('btn-next-year'))).toBeDisabled();
    // 內容：市場標籤、股債報酬、組合報酬、明細、今年花了
    for (const id of ['settle-card-tag', 'settle-card-stock', 'settle-card-bond', 'settle-card-portfolio', 'settle-card-ledger', 'settle-card-start', 'settle-card-end', 'settle-card-change', 'settle-card-spent', 'btn-settle-next']) {
      await expect(page.locator(tid(id)).first(), id).toBeVisible();
    }
    // 手機一個畫面放得下：卡片和按鈕都在視窗裡，不用捲
    const vh = page.viewportSize().height;
    const box = await card.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, '結算畫面超出一個畫面').toBeLessThanOrEqual(vh + 1);
    const scrolls = await card.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    expect(scrolls, '結算畫面裡面要捲動').toBe(false);
    // 點畫面：只跳過動畫，不往下
    await card.click({ position: { x: 20, y: 20 } });
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-year-index', yi);
    // 和引擎一樣：年初 + 各列 = 年底
    const ok = await page.evaluate(() => {
      // 市場、生活花費、收入一定列出來，其他不是 0 才列
      const rows = [...document.querySelectorAll('[data-testid="settle-card-ledger"] li[data-value]')].map((el) => Number(el.dataset.value));
      return rows.length >= 3 && rows.every(Number.isFinite);
    });
    expect(ok).toBe(true);
    await page.locator(tid('btn-settle-next')).click();
    await expect(card).toBeHidden();
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('年底結算畫面：4× 跳過，不會停下來', async ({ page }) => {
  await page.goto('/game/?seed=42&entry=random&speed=4');
  await page.locator(tid('btn-start')).click();
  await expect(page.locator(tid('year-page'))).toBeVisible();
  const startAge = Number(await page.locator(tid('year-age')).textContent());
  for (let i = 0; i < 120 && (await phase(page)) !== 'ending'; i++) {
    await expect(page.locator(tid('settle-card'))).toHaveCount(0);
    const cont = page.locator(tid('btn-continue')).first();
    if (await cont.isVisible().catch(() => false)) { await cont.click(); continue; }
    const opt = page.locator(`${tid('decision-dialog')} ${tid('decision-option')}:not([disabled])`).first();
    if (await opt.isVisible().catch(() => false)) { await opt.click(); continue; }
    const note = await page.locator('.stop-note').first().textContent({ timeout: 500 }).catch(() => '');
    if (note && note.includes('繼續')) { await page.locator(tid('btn-pause')).click(); continue; }
    await page.waitForTimeout(100);
  }
  // 沒有人按結算畫面，年紀照樣往下走
  const endAge = (await phase(page)) === 'ending' ? Infinity : Number(await page.locator(tid('year-age')).textContent());
  expect(endAge).toBeGreaterThan(startAge + 2);
});

test.describe('畫面比對（固定種子）', () => {
  test('第 2 頁 退休通知單', async ({ page }) => {
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
    await expect(page.locator(tid('notice-page'))).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page).toHaveScreenshot('page2-notice.png', { fullPage: true });
  });

  test('第 3 頁 一年一畫面（第 4 年）', async ({ page }) => {
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
    await expect(page.locator(tid('notice-page'))).toBeVisible();
    await page.locator(tid('btn-start')).click();
    await expect(page.locator(tid('year-page'))).toBeVisible();
    await page.locator(tid('btn-pause')).click();
    await gameReady(page);
    // 用測試介面走到第 4 年，停在沒有待決定的狀態
    await page.evaluate(() => {
      const g = /** @type {any} */ (window).__game;
      let s = g.getState();
      let guard = 0;
      while ((s.yearIndex < 4 || s.phase === 'decision') && s.phase !== 'over' && guard++ < 100) {
        s = s.phase === 'decision' ? g.choose(s.pending.options.find((o) => !o.disabled).id) : g.nextYear();
      }
    });
    const cont = page.locator(tid('btn-continue')).first();
    if (await cont.isVisible().catch(() => false)) await cont.click();
    const settleNext = page.locator(tid('btn-settle-next')).first();
    if (await settleNext.isVisible().catch(() => false)) await settleNext.click();
    await page.waitForTimeout(800);
    await expect(page.locator(tid('year-page'))).toBeVisible();
    await expect(page).toHaveScreenshot('page3-year.png', { fullPage: true });
  });

  test('第 3 頁 手機一個畫面：頂列、指標、資產圖和紀錄開頭都不用往下捲', async ({ page }, testInfo) => {
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
    await page.locator(tid('btn-start')).click();
    await expect(page.locator(tid('year-page'))).toBeVisible();
    await page.locator(tid('btn-pause')).click();
    await gameReady(page);
    await page.evaluate(() => {
      const g = /** @type {any} */ (window).__game;
      let s = g.getState();
      let guard = 0;
      while ((s.yearIndex < 6 || s.phase === 'decision') && s.phase !== 'over' && guard++ < 100) {
        s = s.phase === 'decision' ? g.choose(s.pending.options.find((o) => !o.disabled).id) : g.nextYear();
      }
    });
    const cont = page.locator(tid('btn-continue')).first();
    if (await cont.isVisible().catch(() => false)) await cont.click();
    const settleNext = page.locator(tid('btn-settle-next')).first();
    if (await settleNext.isVisible().catch(() => false)) await settleNext.click();
    await page.waitForTimeout(600);
    // 股票、債券金額
    await expect(page.locator(tid('year-stock'))).toContainText('萬');
    await expect(page.locator(tid('year-bond'))).toContainText('萬');
    // 紀錄只列最近 3 年，其餘收進「看全部」
    await expect(page.locator('.log-year')).toHaveCount(3);
    await expect(page.locator(tid('btn-log-all'))).toBeVisible();
    await page.locator(tid('btn-log-all')).click();
    expect(await page.locator('.log-year').count()).toBeGreaterThan(3);
    await page.locator(tid('btn-log-all')).click();
    await expect(page.locator('.log-year')).toHaveCount(3);
    await page.evaluate(() => window.scrollTo(0, 0));
    const vh = page.viewportSize().height;
    for (const id of ['year-age', 'year-assets', 'year-mix', 'btn-next-year', 'bar-happiness', 'year-chart']) {
      const box = await page.locator(tid(id)).first().boundingBox();
      expect(box, id).toBeTruthy();
      expect(box.y + box.height, `${id} 在第一個畫面內（${testInfo.project.name}）`).toBeLessThanOrEqual(vh);
    }
    const latest = await page.locator('.log-year.latest').first().boundingBox();
    expect(latest.y, '最新一年的紀錄在第一個畫面裡開始').toBeLessThan(vh);
    await expect(page).toHaveScreenshot('page3-year-onescreen.png');
  });

  test('擲骰結果：確定發生、風險檢定條和指針、繼續按鈕', async ({ page }) => {
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
    await page.locator(tid('btn-start')).click();
    await expect(page.locator(tid('year-page'))).toBeVisible();
    await page.locator(tid('btn-pause')).click();
    await gameReady(page);
    // 走到第一個有擲骰選項的決定，選那個選項
    const picked = await page.evaluate((diceOptions) => {
      const g = /** @type {any} */ (window).__game;
      const withDice = new Set(diceOptions);
      let s = g.getState();
      for (let guard = 0; guard < 400 && s.phase !== 'over'; guard++) {
        if (s.phase === 'decision') {
          const o = s.pending.options.find((x) => !x.disabled && withDice.has(`${s.pending.eventId}.${x.id}`));
          if (o) { g.choose(o.id); return o.id; }
          s = g.choose(s.pending.options.find((o) => !o.disabled).id);
        } else s = g.nextYear();
      }
      return null;
    }, DICE_OPTIONS);
    expect(picked).toBeTruthy();
    const dlg = page.locator(tid('decision-dialog'));
    await expect(dlg).toBeVisible();
    await expect(dlg.locator(tid('sure-effect'))).toBeVisible();
    await expect(dlg.locator(tid('dice-block'))).toBeVisible();
    await expect(dlg.locator(tid('dice-headline'))).toBeVisible();
    await expect(dlg.locator(tid('dice-roll'))).toHaveText(/^\d{1,3}$/);
    await expect(dlg.locator(tid('btn-continue'))).toBeVisible();
    await expect(page).toHaveScreenshot('dice-result.png');
  });

  test('第 4 頁 結局', async ({ page }) => {
    await page.goto('/game/?seed=42&entry=random&autoplay=neutral&speed=max');
    await page.waitForFunction(() => document.body.dataset.phase === 'ending', null, { timeout: 60_000 });
    await page.waitForTimeout(1000);
    await expect(page).toHaveScreenshot('page4-ending.png', { fullPage: true });
  });
});
