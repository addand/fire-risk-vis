// @ts-check
// 暫時的：配色改版前後對照截圖（只在桌面跑），CI 把圖印進 log。合併前會拿掉。
import { test } from '@playwright/test';
import fs from 'node:fs';

const DICE_OPTIONS = JSON.parse(fs.readFileSync(new URL('../game/data/events.json', import.meta.url), 'utf8'))
  .events.flatMap((e) => e.options.filter((o) => o.dice).map((o) => `${e.id}.${o.id}`));
const tid = (id) => `[data-testid="${id}"]`;
const OUT = 'test-results/color-shots';

async function shot(page, sel, name) {
  const el = page.locator(sel).first();
  if (!(await el.count())) return;
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await el.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' }).catch((e) => console.log('shot failed', name, String(e)));
}

test.describe('color shots', () => {
  test.beforeEach(() => test.skip(test.info().project.name !== 'desktop-chromium', 'desktop only'));
  test.use({ viewport: { width: 760, height: 1000 } });

  test('year screen, dice chips, settle card', async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.goto('/game/?seed=42&entry=random&speed=1&test=1');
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
    await page.waitForTimeout(900);
    await shot(page, tid('settle-card'), '1-settle-card');
    const settleNext = page.locator(tid('btn-settle-next')).first();
    if (await settleNext.isVisible().catch(() => false)) await settleNext.click();
    await page.waitForTimeout(800);
    await shot(page, '.year-card', '2-year-screen');
    await page.evaluate((diceOptions) => {
      const g = /** @type {any} */ (window).__game;
      const withDice = new Set(diceOptions);
      let s = g.getState();
      for (let guard = 0; guard < 400 && s.phase !== 'over'; guard++) {
        if (s.phase === 'decision') {
          const o = s.pending.options.find((x) => !x.disabled && withDice.has(`${s.pending.eventId}.${x.id}`));
          if (o) { g.choose(o.id); return; }
          s = g.choose(s.pending.options.find((o) => !o.disabled).id);
        } else s = g.nextYear();
      }
    }, DICE_OPTIONS);
    await page.waitForTimeout(900);
    await shot(page, tid('decision-dialog'), '3-dice-result');
  });

  test('ending charts', async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    await page.goto('/game/?seed=42&entry=random&autoplay=neutral&speed=max');
    await page.waitForFunction(() => document.body.dataset.phase === 'ending', null, { timeout: 60_000 });
    await page.waitForTimeout(1200);
    await shot(page, tid('ending-card'), '4-ending-card');
    await shot(page, tid('ending-grid'), '5-ending-grid');
    await shot(page, tid('ending-reveal-chart'), '6-reveal-chart');
    await shot(page, tid('ending-sankey'), '7-sankey');
    await shot(page, tid('ending-scatter'), '8-scatter');
  });
});
