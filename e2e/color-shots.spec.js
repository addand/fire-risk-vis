// @ts-check
// 暫時的：代表圖用的截圖（只在桌面跑，2 倍解析度），CI 把圖印進 log。
import { test } from '@playwright/test';
import fs from 'node:fs';

const tid = (id) => `[data-testid="${id}"]`;
const OUT = 'test-results/color-shots';

async function shot(page, sel, name) {
  const el = page.locator(sel).first();
  if (!(await el.count())) { console.log('missing', name); return; }
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await el.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' }).catch((e) => console.log('shot failed', name, String(e)));
}

test.describe('teaser shots', () => {
  test.beforeEach(() => test.skip(test.info().project.name !== 'desktop-chromium', 'desktop only'));
  test.use({ viewport: { width: 760, height: 1100 }, deviceScaleFactor: 2 });

  test('flow', async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.goto('/game/?seed=42');
    await page.waitForTimeout(1200);
    await shot(page, tid('entry-page'), 't1-cover');
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
    await page.locator(tid('notice-page')).waitFor();
    await page.waitForTimeout(600);
    await shot(page, tid('notice-page'), 't2-notice');
    await page.locator(tid('btn-start')).click();
    await page.locator(tid('btn-pause')).click();
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__game));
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
    await page.waitForTimeout(1000);
    await shot(page, tid('settle-card'), 't4-settle-card');
    const settleNext = page.locator(tid('btn-settle-next')).first();
    if (await settleNext.isVisible().catch(() => false)) await settleNext.click();
    await page.waitForTimeout(900);
    await shot(page, '.year-card', 't3-year');
  });

  test('ending', async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.goto('/game/?seed=42&entry=random&autoplay=neutral&speed=max');
    await page.waitForFunction(() => document.body.dataset.phase === 'ending', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await shot(page, tid('ending-card'), 't5-ending-card');
    await shot(page, tid('ending-grid'), 't6-grid');
    await shot(page, tid('ending-reveal-chart'), 't7-reveal');
    await shot(page, tid('ending-sankey'), 't8-sankey');
  });
});
