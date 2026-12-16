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
    cashflows.js     年金收入、保費、老年支出加成（醫療＋長照）、稅
    taiwanBenefits.js 勞保（A/B 式、法定請領年齡、一次金）、國保、勞退月退、健保／國保保費
    lifeTable.js     114 年簡易生命表：存活機率、平均餘命、「只剩 5% 在世」的年齡
    returnAssumptions.js 前瞻報酬：保留歷史形狀，把平均實質報酬平移到設定值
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
    compareScenarios.js   壓力測試（V5）：市場情境＋老年支出情境
    cashflowTable.js      每年需要的錢、年金與提領（V7）
    ports.js           MarketDataRepository 介面
  adapters/        介面轉接
    data/              以 fetch 讀 public/data/*.json 的 repository
    presenters/        report → view model（結論句、圖表資料、格式化）
    state/urlState.js  設定 ↔ 網址 hash（#spend=40000&stock=80&goal=95）
    controller.js      持有目前輸入、呼叫 use cases、發布 view model
  ui/              D3 視圖與設定面板（只吃 view model）
    views/             V1 區間帶、V2 尾端放大鏡、V3 累積耗盡（rug＋自然頻率句＋錢比人先走）、V4 提領率曲線、V5 情境、V6 順序風險、V7 現金流
    controls/panel.js  左側設定面板與 ? 說明
  main.js          Composition root：唯一知道所有層的地方
tests/             對應各層的單元測試（含以真實 Shiller 資料驗證）
scripts/           一次性資料前處理（Python）
```

## 視圖分工

改設定後，V1 的中位數與 V4 的曲線會留一條灰色虛線「改之前」，直接看到這次修改的影響；換資料集或顯示單位時不畫。

V1 → V2 → V6 對應 overview → zoom → details：V1 看全貌，V2 看尾端「誰」出事（逐條畫出區間外的最差路徑，背景沿用 V1 的點＋區間），V6 看原因（頭 10 年報酬）。V3 把所有路徑彙總成累積耗盡比例，看「多少」出事，並和目標門檻比較；rug 逐條標出每條失敗路徑的耗盡年齡。

V3 的橘色虛線把生命表算進來：每條耗盡的路徑乘上「耗盡那年仍在世」的機率，得到「錢比人先走」的機率。V7 把每年需要的錢（基本支出、保費、老年加成）和年金收入並排，黑線是要從投資組合提領的金額。

Phase 2（TODO）：V2 情境 small multiples（一般／股災重演／波動 ×1.5，共用 y 軸，資料用 compareScenarios）。

## 資料與假設

- **美國**：Robert J. Shiller `ie_data.xls`（[shillerdata.com](https://shillerdata.com/)），取每年 1 月值計算年度報酬，1871–2025 共 155 年。
  - 股票：Real Total Return Price（含股利再投入）
  - 債券：Real Total Bond Returns（10 年期公債）
  - 通膨：CPI
  - 名目報酬 = (1 + 實質報酬) × (1 + 通膨) − 1
- **現金**：Shiller 沒有短期利率序列，假設實質報酬 0%（名目 = 通膨）。待決。
- **提領時點**：年初提領，再套用當年報酬（較保守）。
- **年金與支出**：以實質金額計（假設跟著通膨調整）。
- **台灣**（`npm run data:tw`，1975–2025 共 51 年，約 22 個 30 年循環，預設 Monte Carlo、新台幣）：
  - 股票：加權指數年底收盤（證交所 MI_5MINS_HIST；1999 年前用 Wikipedia TAIEX 年表，所有與證交所重疊的年份都一致）× 股利因子。股利因子 = 報酬指數（證交所 MFI94U，2003 起）報酬 ÷ 價格報酬；2005、2006、2018 年底報酬指數抓不到，以前後年份平均分攤。**2003 年前沒有官方報酬指數，以 2003–2025 幾何平均股利（約 3.6%/年）補上，這是假設。**
  - 債券：1995 年起為十年期公債（央行年底殖利率，以平價債券持有一年後重新定價）；1995 年前以一年期存款牌告利率代替。
  - 現金：一年期存款牌告利率（上一年底）。
  - 通膨：主計總處 CPI 12 月對 12 月。
  - 壓力情境：1990 泡沫破裂、2000 網路泡沫、2008 金融海嘯重演、最佳 3 年、波動 ×1.5。

## 台灣在地化（預設開啟）

網站預設用台灣資料與新台幣。預設人物：1985 年生、55 歲退休、規劃到 95 歲、資產 3,000 萬、每年支出 120 萬（4%）、勞保 30 年且投保薪資 45,800、退休後加保國保、勞退專戶 300 萬、健保第六類。全部可在左側修改。規則照 2026 年現行制度，只算申請金額，不考慮修法或基金財務。

| 項目 | 計算 | 依據 |
|---|---|---|
| 勞保老年年金 | max(A, B)：A = 平均月投保薪資 × 年資 × 0.775% + 3,000；B = × 1.55%。投保薪資上限 45,800。年資滿 15 年才能月領，未滿只能在法定年齡一次領（每年 1 個月）。法定年齡依出生年 60–65 歲；早領每年 −4%、晚領每年 +4%，各最多 5 年 | 勞工保險條例 §58、§58-1 |
| 國保老年年金 | 65 歲起。A = 21,103 × 年資 × 0.65% + 4,049；B = × 1.3%；領勞保老年給付者只能用 B。提早退休後 25–64 歲加保，每月保費 1,330 | 國民年金法 |
| 勞退月退休金 | 專戶餘額依平均餘命（生命表）與利率 1.1473% 攤成年金，領完為止 | 勞工退休金條例 |
| 健保保費 | 第六類每月 826，退休起終身 | 健保署 |
| 老年醫療加成 | 65 歲起 +25%、75 歲起 +45%（相對於退休時的基本支出）。醫療保健約占家庭消費 14.8%，65–74 歲醫療點數約為 15–64 歲的 2.7 倍、75 歲以上約 4 倍 → 14.8% × 1.7 ≈ 25%、14.8% × 3 ≈ 45%。**這是估計**，而且偏高：健保點數不等於自付金額，也沒扣掉其他隨年齡下降的支出 | 113 年家庭收支調查、健保 113 年統計 |
| 長照 | 75 歲起每月固定 22,000 元（今天的購買力），不隨基本支出縮放；有使用長照的家庭平均每月約 21,923 元。預設讓每個人付到規劃結束、不扣長照 2.0 補助，偏保守。可修改，0 = 不計 | 家總調查 |
| 生命表 | 114 年簡易生命表 60–85 歲之間照表；60 歲以下用 Gompertz 曲線外插；85 歲以上的尾巴校準到官方 e(65)（男 18.77、女 22.90） | 內政部 |

彈性支出（左側「彈性支出」，預設關）：年初資產低於起始資產的 X%（預設 80%）時，那一年基本支出少花 Y%（預設 10%），保費、醫療加成與長照不縮。這是 Guyton & Klinger（2006）護欄規則的簡化版。開啟後頁首會說 100 個人之中幾個需要少花、通常幾歲開始、一共縮幾年；關閉時頁首說開了成功率會變多少。

V5 的市場情境包含「股債雙殺：2022 重演」（股票和債券同一年都跌）與「75 歲遇到 2008 金融海嘯」（把 2008 年放在 75 歲那一年，看晚年股災；75 歲不在規劃期間時不顯示）。

V5 另外加兩個支出情境：「老年加成提早 5 年」（醫療與長照都提早）與「醫療通膨：醫療與長照每年多漲 2%」。

## 過去不代表未來：報酬假設

台灣 1975–2025 年股票的實質年化報酬約 11.5%、債券約 3.3%，但 2025 年底十年期公債殖利率只有 1.45%。照歷史平均直接模擬，等於假設未來會重演台股從 330 點漲到兩萬多點的那 50 年。

網站提供「報酬假設：前瞻」：保留每一年的漲跌形狀、股災與股債相關性（區塊拔靴仍然照抽），只把每類資產的長期幾何平均實質報酬平移到設定值（預設股票 5%、債券 0%、現金 0%，可改）：(1 + r'ₜ) = (1 + rₜ) × (1 + 目標) / (1 + 歷史平均)。頁首會同時列出另一種假設下最多能花多少。

常見做法與本站的對應：

| 方法 | 代表文獻 | 本站 |
|---|---|---|
| 歷史滾動區間 | Bengen (1994), *J. Financial Planning*；Cooley, Hubbard & Walz (1998) Trinity study | 「歷史循環」；台灣循環太少 |
| 區塊拔靴／平穩拔靴 | Politis & Romano (1994) stationary bootstrap；Anarkulova, Cederburg & O'Doherty, *J. Pension Economics & Finance*：38 個已開發國家 1890–2019，4% 提領 60/40 的失敗率 17.4%（只用美國資料 3.5%） | 「Monte Carlo」= 5 年區塊拔靴 |
| 前瞻資本市場假設 | Morningstar *The State of Retirement Income*（2026 年起始安全提領率 3.9%，30 年、90% 成功）；J.P. Morgan LTCMA（2027 版全球股票約 7.5% 名目，10–15 年） | 「前瞻」報酬假設 |
| 估值調整 | Kitces（2008，P/E10 與安全提領率） | 未做：台灣沒有長期 CAPE 序列 |
| 狀態轉換／厚尾 | Hardy (2001), *North American Actuarial Journal* 5(2) | 未做：區塊拔靴已保留實際的股災與厚尾 |

驗證（`tests/application/usecases.test.js`）：4% 提領、30 年、75/25、無費用 → 歷史循環成功率 97.6%（126 個循環），失敗的起始年是 1965、1966、1968、1969，與 4% 法則文獻一致。

## AI 使用

課程期末專題 AI 政策為「Open, logged」，紀錄見 [AI_LOG.md](AI_LOG.md)。
