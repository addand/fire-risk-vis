# Goal-Aware Retirement Risk Visualization

InfoVis 期末專題：重新設計 Engaging Data 的〈Visualizing the 4% rule〉。網站回答的不是「4% 法則成功率 96.7%」，而是：

> **在我要求的成功率之下，我每年最多能花多少？萬一失敗，通常幾歲會發生？**

設計依據 Wesslen et al. (2022, TVCG) §7.1–7.4。完整規劃見課程專案中的規劃文件。

## 開發

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest：domain / application / adapters 單元測試
npm run build      # 輸出 dist/
npm run data:us    # 由 data-raw/ie_data.xls 重新產生 public/data/us_shiller_annual.json
npm run data:tw    # 由 data-raw/tw/ 重新產生 public/data/tw_annual.json
```

推到 `main` 後，GitHub Actions 會跑測試、建置並部署到 GitHub Pages（repo 需公開，或帳號支援私人 repo 的 Pages；Settings → Pages → Source 選 GitHub Actions）。

## 架構（Clean Architecture）

依賴方向只能由外往內：`ui → adapters → application → domain`。

```
src/
  domain/          純函式，不碰 DOM／D3／fetch
    portfolio.js     組合報酬、再平衡、年化報酬
    cashflows.js     勞保年金（提前／延後 ±4%）、勞退、長照衝擊、稅
    simulate.js      單一路徑：年初提領 → 套用當年報酬；記錄耗盡年齡
    sequences.js     歷史循環、循環式區塊拔靴（block bootstrap）
    scenarios.js     壓力情境：歷史重演、最差／最佳區間、波動放大
    statistics.js    分位數帶、累積失敗曲線、tailPaths（V2 尾端路徑）、failureList（V3 rug）、Wilson 區間
    riskProfiles.js  保守 99%／穩健 95%／積極 85%
    rng.js           固定種子亂數（每位受試者看到同一份 MC 結果）
  application/     Use cases（只依賴 domain 與 ports）
    inputs.js          使用者輸入 → domain Plan；預設值
    buildSequences.js  建立報酬序列（同一組序列供多個 use case 共用）
    runSimulation.js   主要模擬報告（V0–V3、V6）
    findMaxWithdrawal.js  二分搜尋：達到目標成功率的最高支出（T4）
    withdrawalCurve.js    提領率 2%–7% 的成功率曲線（V4）
    compareScenarios.js   壓力測試（V5）
    ports.js           MarketDataRepository 介面
  adapters/        介面轉接
    data/              以 fetch 讀 public/data/*.json 的 repository
    presenters/        report → view model（結論句、圖表資料、格式化）
    state/urlState.js  設定 ↔ 網址 hash（#spend=40000&stock=80&goal=95）
    controller.js      持有目前輸入、呼叫 use cases、發布 view model
  ui/              D3 視圖與設定面板（只吃 view model）
    views/             V1 區間帶、V2 尾端放大鏡、V3 累積耗盡（rug＋自然頻率句）、V4 提領率曲線、V5 情境、V6 順序風險
    controls/panel.js  左側設定面板與 ? 說明
  main.js          Composition root：唯一知道所有層的地方
tests/             對應各層的單元測試（含以真實 Shiller 資料驗證）
scripts/           一次性資料前處理（Python）
```

## 視圖分工

V1 → V2 → V6 對應 overview → zoom → details：V1 看全貌，V2 看尾端「誰」出事（逐條畫出區間外的最差路徑，背景沿用 V1 的點＋區間），V6 看原因（頭 10 年報酬）。V3 把所有路徑彙總成累積耗盡比例，看「多少」出事，並和目標門檻比較；rug 逐條標出每條失敗路徑的耗盡年齡。

Phase 2（TODO）：V2 情境 small multiples（一般／股災重演／波動 ×1.5，共用 y 軸，資料用 compareScenarios）；V3 疊加生命表存活率（錢比人先走的機率，需 50 年以上退休期）。

## 資料與假設

- **美國**：Robert J. Shiller `ie_data.xls`（[shillerdata.com](https://shillerdata.com/)），取每年 1 月值計算年度報酬，1871–2025 共 155 年。
  - 股票：Real Total Return Price（含股利再投入）
  - 債券：Real Total Bond Returns（10 年期公債）
  - 通膨：CPI
  - 名目報酬 = (1 + 實質報酬) × (1 + 通膨) − 1
- **現金**：Shiller 沒有短期利率序列，假設實質報酬 0%（名目 = 通膨）。待決。
- **提領時點**：年初提領，再套用當年報酬（較保守）。
- **年金與長照**：以實質金額計（假設跟著通膨調整）。
- **台灣**（`npm run data:tw`，1975–2025 共 51 年，約 22 個 30 年循環，預設 Monte Carlo、新台幣）：
  - 股票：加權指數年底收盤（證交所 MI_5MINS_HIST；1999 年前用 Wikipedia TAIEX 年表，所有與證交所重疊的年份都一致）× 股利因子。股利因子 = 報酬指數（證交所 MFI94U，2003 起）報酬 ÷ 價格報酬；2005、2006、2018 年底報酬指數抓不到，以前後年份平均分攤。**2003 年前沒有官方報酬指數，以 2003–2025 幾何平均股利（約 3.6%/年）補上，這是假設。**
  - 債券：1995 年起為十年期公債（央行年底殖利率，以平價債券持有一年後重新定價）；1995 年前以一年期存款牌告利率代替。
  - 現金：一年期存款牌告利率（上一年底）。
  - 通膨：主計總處 CPI 12 月對 12 月。
  - 壓力情境：1990 泡沫破裂、2000 網路泡沫、2008 金融海嘯重演、最佳 3 年、波動 ×1.5。

驗證（`tests/application/usecases.test.js`）：4% 提領、30 年、75/25、無費用 → 歷史循環成功率 97.6%（126 個循環），失敗的起始年是 1965、1966、1968、1969，與 4% 法則文獻一致。

## AI 使用

課程期末專題 AI 政策為「Open, logged」，紀錄見 [AI_LOG.md](AI_LOG.md)。
