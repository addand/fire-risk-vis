// Playwright E2E for the retirement life game (game/). Browsers are installed in CI only
// (`npx playwright install --with-deps chromium`); see tests/game/README.md.
//
// Screenshot baselines: `updateSnapshots: 'missing'` writes a baseline the first time a
// screenshot has none and the test still passes. CI uploads e2e/__screenshots__ as the
// `e2e-screenshots` artifact; commit those files to lock the baselines. After that, a
// difference fails the test. Regenerate on purpose with `npm run test:e2e -- --update-snapshots`.
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 4173);
const preview = `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled', caret: 'hide' },
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [['list'], ['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  updateSnapshots: 'missing',
  // One baseline per project; generated on the Linux CI runner (fonts differ per OS).
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  outputDir: 'test-results',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // CI builds once before E2E and sets E2E_SKIP_BUILD=1.
    command: process.env.E2E_SKIP_BUILD ? preview : `npm run build && ${preview}`,
    url: `http://127.0.0.1:${PORT}/game/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
