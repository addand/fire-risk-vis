# AI 使用紀錄（AI_LOG）

課程期末專題 AI 政策：**Open, logged**。每筆紀錄包含日期、工具、用途，以及我採納或修改了什麼。

| 日期 | 工具 | 用途 | AI 產出 | 我的決定／修改 |
|---|---|---|---|---|
| 2026-12-10 | Claude（claude.ai 專案） | 網站規劃 | 規劃文件：視圖 V0–V6、計算方式、台灣資料切換、勞保／勞退、長照衝擊、相關文獻 | 決定美國資料為主、加台灣切換；風險偏好用保守／穩健／積極；反向求解延後到下一階段；護欄與生命表列為 Future Work |
| 2026-12-10 | Claude（claude.ai 專案） | Mockup | 以 Python 產生的 SVG mockup（台灣版、美國版） | 確認版面與中文 ? 說明 |
| 2026-12-10 | Claude Code（Opus 5.5） | 第一版實作 | Clean Architecture 骨架（domain／application／adapters／ui）、Shiller 資料前處理、歷史循環與區塊拔靴 MC、use cases、V0–V6 D3 視圖、37 個單元測試、GitHub Pages workflow | 待檢查：現金報酬假設（0% 實質）、年初提領、情境參數、區間層級 50%/90% |
| 2026-12-10 | Claude Code（Opus 5.5） | 台灣資料 | 從證交所、央行、主計總處下載官方資料並前處理（tw_annual.json，1975–2025）；台灣股災情境；循環少時 V2 改為每點一個循環 | 確認：現金實質 0%（美國）、年初提領；repo 公開並部署 GitHub Pages |
| 2026-12-10 | Claude Code（Opus 5.5） | 報告投影片 | 11 頁 pptx：V0–V6 對應論文與概念、各論文原圖裁切（Wesslen、FinVis、Ferreira、Vlaev）、Wesslen et al. 2022 驗證方法整理、六個設計原則與論文依據、個人 insight 與 Future Work 草稿、線上網站截圖 | 我提供 Waring & Siegel Exhibit 9 並要求融入 V6；insight 待我改成自己的話；Leffrang & Müller 為付費期刊，只引用概念未附原圖 |
| 2026-12-11 | Claude（claude.ai 專案）＋ Claude Code | V2/V3 重新設計 | 本 plan 與實作 | 依論文 §7.1 保留點＋區間當背景，補上逐條尾端路徑；移除 quantile dot plot（資訊與 V3 重複、取樣漏掉最早失敗）；V3 加 rug 與自然頻率句 |

## 待我確認的 AI 假設

- 壓力情境：1929–31、1973–74、2000–02、2008 重演；最佳 3 年；股票波動 ×1.5
- 台灣 2003 年前股利以 2003–2025 平均（約 3.6%/年）補上；1995 年前債券以一年期存款利率代替
- Monte Carlo：N = 2,000、區塊長 5 年、循環式區塊拔靴、固定種子 20261210
