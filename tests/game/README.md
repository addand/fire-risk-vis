# 退休人生模擬器：自動化測試（給 agent）

目標：不用點畫面就能跑完一局、比對結果；每次改事件庫或引擎都能自動驗證。
所有測試只用 `game/SPEC.md` §6 的引擎 API 和 §10 的 `data-testid`、網址參數、`window.__game`。

## 測試分層與指令

| 層 | 檔案 | 指令 | 在哪裡跑 |
|---|---|---|---|
| 1. 引擎單元 | `tests/game/engine.unit.test.js` | `npm run test:game` | 本機、CI（`npm test` 也包含） |
| 2. 不變量 | `tests/game/invariants.test.js` | 同上 | 本機、CI |
| 3. 事件庫 | `tests/game/library.test.js` | 同上 | 本機、CI |
| 4. 機器人（每個 200 局） | `tests/game/bots.test.js` | 同上 | 本機、CI |
| 4'. 機器人（3 × 1000 局） | `game/sim.js` | `npm run test:sim` | 本機、CI（另一個步驟） |
| 畫面冒煙（happy-dom） | `tests/game/ui.dom.test.js` | 同第 1 層 | 本機、CI |
| 5. 端到端 | `e2e/game.spec.js` | `npm run test:e2e` | **只在 GitHub Actions**（需要 Chromium） |
| 6. 畫面比對 | `e2e/game.spec.js`（`toHaveScreenshot`） | 同上 | **只在 GitHub Actions** |

- 只跑一個檔：`npx vitest run tests/game/library.test.js`
- 只跑一個測試：`npx vitest run tests/game/invariants.test.js -t "replay"`
- 調整機器人局數：`GAME_BOT_RUNS=50 npx vitest run tests/game/bots.test.js`
- `npm test` 會跑全站測試（含 `tests/game`），game 部分約數十秒內；重的批次放在 `test:sim`。

## 命令列批次模擬 `game/sim.js`

```bash
node game/sim.js --seed 42 --bot frugal --runs 1000                 # 一個機器人
node game/sim.js --bot all --runs 1000 --json sim-report/out.json   # random、frugal、enjoy 三個
node game/sim.js --runs 300 --inputs default                       # 固定的典型起始條件（60 歲、1500 萬）
```

- `--bot`：`random`、`frugal`、`enjoy`、`neutral`、`all`
- `--inputs`：`random`（預設，每局用 `randomInputs(種子)`）或 `default`
- 第 i 局的種子 = `(seed + i × 7919) >>> 0`
- 報告欄位：`decisions`（平均、分位數、每 30 年次數、各輕重平均、大事件數）、`legend`、`endings`／`endingShare`、
  `moneyOutRate`、`avgDeathAge`、`averages`（三指標一生平均）、`eventFires`（每張卡出現次數）、
  `unreachedEvents`（這批沒出現過的卡）、`warnings`（設計目標沒達到，不會讓 exit code 變 1）、`errors`。
- 任何不變量失敗 ⇒ exit code 1，`errors` 每筆有 `seed`、`bot`、`inputs`、`message`、`record`（選擇紀錄）。

每一步檢查的不變量（`playGame`，測試和 CLI 共用）：三指標永遠在 0–100、資產不為負、
資產會計 `assets = (assets − (支出 − 收入)) × (1 + 實質報酬)`（市場損益只算一次）、
小事件 2 個選項、中大 3 個、提示格式、沒有兒女不出現兒女事件、沒有伴侶不出現金婚、
配角離開後不再出現、沒抽到的配角不出現、`once` 事件最多一次、傳說每局最多一次、
結局類型和三指標平均一致、`ending.deathAge === fate.deathAge`、最後一年 = 死亡年齡。

## 重現一局失敗

1. 從失敗訊息拿到 `seed`、`inputs`、`record`（vitest 的錯誤訊息、`sim.js` 的 stderr 和報告 `errors`、
   Playwright 的 `[repro]` 輸出或附件 `repro.json` 都有）。
2. 把 `record`（`{ seed, inputs, choices }`）存成 `record.json`，然後：
   ```bash
   node game/sim.js --replay record.json --verbose   # 重播、逐步檢查、印出完整狀態
   ```
3. 或用同樣的種子和機器人：`node game/sim.js --seed <seed> --bot <bot> --runs 1 --verbose`
   （`--runs 1` 時第 0 局的種子就是 `--seed`）。
4. 在瀏覽器：`/game/?seed=<seed>&entry=random&autoplay=<bot>&speed=max&test=1`，
   或在 console 用 `window.__game.reset(seed, inputs)`、`choose(optionId)`、`nextYear()`、`getRecord()`。

## E2E 與截圖基準（只在 CI）

這個環境不能下載瀏覽器，所以 `e2e/` 只在 GitHub Actions 的 `.github/workflows/game-tests.yml` 跑：
`npm run build` → `npx playwright install --with-deps chromium` → `npx playwright test`（`vite preview` 當 webServer，
`E2E_SKIP_BUILD=1` 避免重複 build）。兩個 project：`desktop-chromium`（1280×900）、`mobile-chromium`（Pixel 7）。

- 測試：表單 → 我現在就退休 → 通知單 → 開始退休 → 處理小事件／對話框 → 結局頁；
  `?seed=42&autoplay=frugal&speed=max` 自動跑完並和 `__game.runToEnd` 比對；`window.__game` 逐年操作與決定論；
  第 2、3、4 頁固定種子截圖。
- **截圖基準**：`playwright.config.js` 設 `updateSnapshots: 'missing'`，沒有基準時寫出基準、測試照樣通過。
  第一次 CI 跑完下載 `e2e-screenshots` artifact，把裡面的檔案 commit 到 `e2e/__screenshots__/<project>/`，
  之後畫面差異超過 2% 像素就會失敗。刻意改版面時：`npm run test:e2e -- --update-snapshots`（在 Linux 上產生）。
- 失敗時看 `playwright-report` artifact（含 trace、截圖、`repro.json`）。

## CI

`.github/workflows/game-tests.yml`：PR、推到 main 以外的分支、手動觸發。
`npm test` → `sim.js` 3 × 1000 局（+ 預設 inputs 3 × 300 局）→ build → Playwright。
上傳 `sim-report`、`playwright-report`、`e2e-screenshots` artifact。concurrency group 是 `game-tests-<ref>`，不和部署的 `pages` 衝突。
main 的部署仍由 `deploy.yml` 負責（它的 `npm test` 也會跑 `tests/game`）。
