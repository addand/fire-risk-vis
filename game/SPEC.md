# 退休人生模擬器 v1：共用規格（多 agent 分工介面）

這份檔案是引擎、事件庫、畫面、測試四組共用的介面約定。設計理念與文案語氣以設計文件為準；
衝突時以設計文件第 11 節、第 13 節和事件庫分頁最後一節「紅隊審查後的事件系統規格」為準，
再其次才是這份規格。這份規格決定「程式怎麼接」。

## 0. 目錄與擁有者

| 路徑 | 擁有者 | 內容 |
|---|---|---|
| `game/SPEC.md` | 整合者 | 本檔 |
| `game/src/engine/**` | 引擎組 | 純引擎，不碰 DOM、不讀檔、不 fetch、不用 `Date`/`Math.random` |
| `game/data/events.json` | 事件組 | 故事節點（事件卡） |
| `game/data/gray.json` | 事件組 | 灰字 |
| `game/data/codenames.json` | 事件組 | 代號（形容詞與身分） |
| `game/data/story.json` | 事件組 | 結局用句型、結局名稱與反思句 |
| `game/index.html`, `game/src/ui/*`, `game/src/main.js`, `game/src/styles.css`, `vite.config.js` | 畫面組 | 四個頁面 |
| `game/sim.js`, `game/tools/**`, `tests/game/**`, `e2e/**`, `playwright.config.js`, `.github/workflows/game-tests.yml`, `package.json` | 測試組 | 測試框架 |

不要改別組的檔案；需要對方改時，寫在你最後的回報裡。不要改 `src/` 底下原網站的程式（只能 import 它的 `src/domain/*.js` 純函式）。
不要 `git commit` 或 `git push`，整合者負責。

## 1. 單位與慣例

- 金額一律 **萬元、實質（今天的錢）**。表單上的月金額（元）由畫面換成萬：`月元 × 12 / 10000`。
- 指標 `wealth`、`health`、`happiness` 皆為 0–100 的數字（內部可有小數，顯示四捨五入），每次變動後 clamp 到 [0,100]。
- 年齡用整數。`yearIndex` 從 0 開始，0 = 退休那一年。
- 所有隨機性來自種子（整數 `seed`）。同種子 + 同選擇序列 ⇒ 完全相同的狀態（深相等）。
- 引擎可以 import 原網站純函式：`src/domain/rng.js`（`createRng`）、`src/domain/lifeTable.js`（`survival`）、
  `src/domain/portfolio.js`（`realPortfolioReturn`）、`src/domain/taiwanBenefits.js`（`laborInsuranceMonthly`,
  `laborInsuranceStatutoryAge`, `LI_MAX_SALARY`, `NHI_CLASS6_MONTHLY`）。

## 2. 引擎輸入

```js
/** @typedef {Object} Inputs  （第 1 頁 v4，2026-12-30 起；遊戲從今年退休開始，沒有「現在幾歲」） */
{
  retireAge: 60,           // 幾歲退休（40–80）
  assets: 1500,            // 可投資資產（萬；存款、股票、ETF、債券，不含自住房）
  annualSpend: 48,         // 預計年花費（萬；家庭支出，不含房貸、保險，跟著通膨）
  home: 'own' | 'rent' | 'family',   // 自有房／租屋／和家人同住（免租）
  mortgageMonthly: 20000,  // 自有房還在繳：每月繳（元，固定名目金額）；已繳清 = 0
  mortgageYears: 5,        // 房貸還剩幾年；最後一年 = retireAge + mortgageYears − 1
  rentMonthly: 15000,      // 租屋：每月租金（元，跟著通膨）
  partner: true, kids: true,
  insurancePremium: 3,     // 醫療或長照保險每年繳（萬，固定名目金額）；0 = 沒有
  portfolio: 'conservative' | 'balanced' | 'aggressive',   // 30/70, 60/40, 90/10
  currentYear: 2026,
}
// normalizeInputs 推導：age = retireAge、family（4 種）、insurance、loanMonthly、loanBalance。
// 房貸和保費在今天的錢裡每年除以 (1 + 抽到的通膨)；房租和生活費維持今天的錢。
```

`randomInputs(seed)`：「幫我抽一個人生」用，先從 `ARCHETYPES` 抽一種典型人物（提早退休的工程師、平凡上班族、租屋的自由工作者、退休金有限的勞工、資產充裕的退休族），再在它的範圍內小幅隨機，回傳合法的 `Inputs`（多帶 `archetype`、`archetypeName`）。

## 3. 假設（全部放在 `game/src/engine/config/assumptions.js`，`ASSUMPTIONS` 物件附中文說明，畫面列出）

- 股票報酬 = 美股與台股各半；債券 = 美債；定存 = `cash`。資料是 `public/data/tw_investor_annual.json` 的 `years`（台幣名目）。
  實質報酬 = `(1 + 股比 × 股報酬 + 債比 × 債報酬 + 定存比 × 定存報酬) ÷ (1 + 通膨) − 1`，三者取同一個抽到的年份
  （可用 `realPortfolioReturn(marketYear, {usStock: s/2, twStock: s/2, usBond: b, cash: c})`）。不計美股預扣稅（註明）。
- 區塊拔靴：開局用市場串流一次抽好 70 年；每塊長度從 3–5 均勻抽，起點均勻抽，循環取。
- 勞保：年資 = `retireAge − 22`；投保薪資假設 `LI_MAX_SALARY`；請領年齡 = `laborInsuranceStatutoryAge(currentYear − age)`；
  退休早於請領年齡就等到請領年齡才開始領；年金固定實質。
- 租屋：房租假設每月 15,000 元，加在開銷上。
- 健保：`NHI_CLASS6_MONTHLY × 12 / 10000` 萬／年。
- 醫療：65 歲 1.5 萬／年，之後每年實質增加 6%；健康 < 40 翻倍；有保險打 7 折。
- 照顧：進入照顧後依選擇（看護約 36 萬／年、安養中心約 42 萬／年、家人 0），有保險打 7 折。
- 退休前（`age < retireAge` 的年數）：資產只隨抽到的市場報酬成長，不存不花，貸款照還（假設薪水支付）。
  這段年份用市場串流最前面的年份；退休第一年接著用。
- 壽命：只看生命表 `survival('all', a, a+1)`；開局用壽命串流逐年擲骰，**開局就決定死亡年齡**（v1 健康不改壽命），存在狀態的 `fate.deathAge`，畫面在結局前不可顯示。最高 110 歲。

## 4. 亂數串流

`streamFor(seed, name, k = 0)` 回傳 `createRng(hash32(seed, name, k))`。六條：`market`、`life`、`health`、`npc`、`event`、`dice`。
- `market`、`life`、`npc`（抽配角與阿明隱藏背景）、代號、路徑編號：開局一次決定。
- `health` 的每年隨機量：用 `streamFor(seed,'health',yearIndex)`。
- 事件導演與擲骰：每年用 `streamFor(seed,'event',yearIndex)`、`streamFor(seed,'dice',yearIndex)`。
  這樣改一個決定只會透過狀態影響之後，世界（市場、壽命、配角）不變，「如果當初」和「重活這一生」才能重播。

## 5. 狀態（`getState()` 回傳可 JSON 序列化的深拷貝）

```js
{
  version: 1, seed, inputs,
  codename: '愛逛全聯的平行你', pathNo: 37,           // 1–100；通知單顯示 'TW-2031-????'，結局揭曉
  noticeNo: 'TW-2031-0037',
  retireYear: 2031, age: 60, calendarYear: 2031, yearIndex: 0,
  phase: 'running' | 'decision' | 'over',
  assets, annualSpend,                                 // 萬；annualSpend = 基本生活開銷（含房租），不含醫療／照顧／貸款
  loan: { balance, annualPayment },
  laborInsurance: { startAge, annual },
  extraIncome: 0,                                      // 打工等（萬／年）
  stockShare, bondShare, cashShare,
  care: null | 'aide' | 'facility' | 'family',
  indices: { wealth, health, happiness },
  family: { partner: bool, kids: bool, partnerAlive: bool },
  npcs: [{ id, name, affinity: -2..2, stage: 0, left: false, background?: 'capable'|'eager'|'broke' }],
  flags: { [name]: true | number },
  cooldowns: { [eventId]: untilYearIndex },
  enjoyCounts: { [tag]: n },                            // 享受類重複遞減
  timed: [{ target, amount, untilYearIndex, sourceId }],
  delayed: [{ atYearIndex, effects | eventId, sourceId }],
  pending: null | PendingDecision,
  log: [LogEntry],                                     // 由舊到新
  history: [{ yearIndex, age, calendarYear, assets, wealth, health, happiness, realReturn, stockReturn, inflation, income, spending }],
  decisions: [{ yearIndex, age, eventId, optionId, severity, dice: null | { p, good, roll, title, text } }],
  legendUsed: false, lastDecisionYearIndex: -1, lastBigYearIndex: -99,
  moneyOutAge: null,
  fate: { deathAge },                                   // 隱藏
  ending: null | Ending,
  flows: { in: {assets, laborInsurance, work, windfall}, out: {living, medical, care, kids, travel, scam, loan, other} }, // 一生金流（桑基圖），萬
}
```

`PendingDecision`：
```js
{ eventId, severity: 'small'|'medium'|'big', rarity, title, text, npc?: id,
  options: [{ id, label, hints: [{ index: 'wealth'|'health'|'happiness', kind: 'sure'|'dice', size: 1|2|3, future: bool }] }] }
```
提示由引擎從效果自動算（不要寫在 JSON）：有確定效果動到該指標 ⇒ `sure`；只有擲骰動到 ⇒ `dice`；
size 依幅度（幸福／健康：≤5 → 1、≤10 → 2、>10 → 3；錢：≤10 萬或 ≤3% 年開銷 → 1、≤50 萬 → 2、更大 → 3；
持續或限時效果用總影響估）；`future` = 有持續、限時、延遲或排程效果。錢的效果歸到 `wealth`。不揭露加或減。

`LogEntry`：
```js
{ yearIndex, age, calendarYear, kind: 'gray'|'event'|'decision'|'world'|'threshold'|'system',
  severity?: 'gray'|'small'|'medium'|'big', rarity?: 'common'|'uncommon'|'rare'|'legend',
  eventId?, text, resultText?, choice?: { optionId, label }, dice?: { p, good, roll, title, text, deltas, money },
  deltas: { wealth, health, happiness }, marker?: 'crash'|'boom'|'labor'|'care'|'moneyOut'|'legend' }
```

`Ending`：
```js
{ type: 'full'|'poor_happy'|'rich_quiet'|'memories'|'laughing'|'long_road'|'kept_money'|'impermanence',
  name, reflection, story: [string, string, string(, string)], averages: { wealth, health, happiness },
  deathAge, moneyOutAge, yearsMoneyOutlived }  // 正值：錢比你多活；負值：你比錢多活
```
8 種結局依三指標一生平均（>= 50 為高）。名稱直接說出三個指標哪個高哪個低（Alex 2026-12-30 改名）：圓滿的一生、錢不多，但健康又開心、錢夠身體好，就是不開心、錢夠又開心，身體先投降、
錢少身體差，還是笑著過、身體硬朗，但錢少不開心、守住了錢，賠上身體和心情、錢、身體、心情都沒撐住；破產是「錢先用完，靠別人過下半生」。結局卡用 `ending-verdict` 寫出判斷（財富 ✓ 68・健康 ✗ 42…）。

## 6. 引擎 API（`game/src/engine/index.js` 全部從這裡匯出）

```js
loadLibrary({ events, gray, codenames, story }) -> Library      // 驗證，錯誤丟 Error（訊息列出所有問題）
validateLibrary(raw) -> { ok, errors: string[] }
prepareMarket(tw_investor_annual_json) -> MarketYear[]          // 取 years
createGame({ inputs, seed, library, market }) -> Game
randomInputs(seed, currentYear = 2026) -> Inputs
Game.getState() -> State
Game.nextYear() -> State        // phase 為 'decision' 時丟 Error('pending decision')；'over' 時不動
Game.choose(optionId) -> State  // 結算選擇、寫紀錄；若是今年該做的決定，選完不自動進下一年
Game.isOver() -> boolean
Game.getRecord() -> { seed, inputs, choices: [{ yearIndex, eventId, optionId }] }
replay(record, { library, market }) -> Game                     // 依紀錄重播；紀錄不合（事件不同）時丟 Error
runToEnd(game, bot) -> State                                     // bot: (state, pending) => optionId
BOTS: { random, frugal, enjoy, neutral }                         // random 用 streamFor(seed,'dice',yearIndex*31+7)
parallelLives({ inputs, seed, library, market, n = 100 }) -> [{ pathNo, assetsByAge: [{age, assets}], ending: {type, averages, deathAge, moneyOutAge}, firstDecadeReturn }]
  // 第 pathNo 條用玩家的種子，其他 99 條用 hash32(seed,'parallel',i)；全部用 neutral bot；用於第 2 頁灰線、區間帶、方塊、散點
fanBand(lives) -> [{ age, p10, p25, p50, p75, p90 }]
whatIf(record, { library, market }) -> { decision: {...}, alternatives: [{ optionId, label, ending, averages, deathAge, moneyOutAge }], swing }
  // 對每個中大型決定把選項換成其他選項重跑：之前的選擇照紀錄，換掉那一個，之後同一年同一事件照紀錄選，否則用 neutral bot；
  // 回傳擺動最大（三指標平均差異總和最大）的那一個決定
relive(game) -> Game                                             // 同種子、同 inputs，新局
```

`neutral` bot：選確定效果總幅度最小的選項（同分選第一個）。`frugal`：選讓錢最多（花最少）的選項。`enjoy`：選幸福確定效果最大的。

### 每年流程（`nextYear()` 做一年）
1. 市場與現金流：取今年市場年份，算實質報酬；收入 = 勞保（到請領年齡起）+ extraIncome；
   支出 = annualSpend × 限時倍率 + 貸款（還完為止）+ 健保 + 醫療 + 照顧；
   `assets = (assets − 淨流出) × (1 + 實質報酬)`；低於 0 設 0，第一次歸零記 `moneyOutAge`，之後錢不夠時支出自動降到收入（只剩勞保過日子）。
   金流累加到 `flows`。
2. 健康更新：自然衰退（<70 −1、70–79 −2、≥80 −3）× 幸福倍率 `clamp(1 − 0.01 × (happiness − 50), 0.5, 1.5)`，
   加隨機 −2..+1（health 串流），照顧方式和限時效果再調整。
3. 幸福更新：往 50 拉回差距的 15%，加限時效果。
4. 財富重算：往前逐年推算淨現金流（不假設報酬、0 實質），撐的年數 × 4，上限 100；未來收入每年都 ≥ 支出 ⇒ 100。
5. 必要事件：健康 < 25 且還沒有照顧安排 ⇒ 照顧大事件（`trigger: 'mandatory'`, tag `care`）；
   財富 < 20 且未觸發過 ⇒ 資產見底大事件。門檻事件（`trigger: 'threshold'`）依條件，每個只觸發一次（除非 cooldown 允許）。
6. 到期的延遲效果與事件鏈（`schedule` 排定的事件，優先當今年的決定）。
7. 世界事件：今年股報酬 ≤ −20% ⇒ 市場大跌類；≥ +25% ⇒ 狂潮類；通膨 ≥ 5% ⇒ 通膨類（`trigger: 'world'`）。
8. 導演決定今年要不要有決定：上一年有決定 40%、空一年 80%、空兩年 100%（必要事件與排定的鏈不受這個限制，但每年最多一個主要決定，其餘排隊到下一年）。
   有決定時，依優先序：mandatory > 到期鏈 > world > 配角故事 > 一般 > 傳說。一般事件：先抽稀有度（common 65 / uncommon 25 / rare 10），
   再在合格卡中依 `weight × 年齡倍率 × 狀態倍率 × 冷卻` 抽；傳說另外每年 1.5%，每局最多一次。
   大事件之後至少隔 3 年才有下一個大事件（mandatory、threshold、world 除外）；大事件後下一年 `bad` 標籤權重 × 0.5；
   幸福或財富 < 30 時 `rescue` 標籤權重 × 3。
9. 沒有決定的年份：抽一句灰字（依年齡階段），寫紀錄。
10. 寫 `history`；若 `age === fate.deathAge` ⇒ 結算 `ending`，`phase = 'over'`（若今年有待決定，先讓玩家選完再結束）。
    然後 age+1、calendarYear+1、yearIndex+1。

### 選擇結算 `choose(optionId)`
套用確定效果；有 `dice` 就用 dice 串流擲 `p`，套成功或失敗效果；寫 `decisions` 與 `log`（`resultText` 寫實際發生了什麼，
含花了多少萬，財富滿分時也要寫金額）；`portfolio` 效果改股債比例，不擲骰；
排定 `callback` 類延遲事件（例如換定存後下一年依真實市場寫「你錯過了反彈」或「你躲過了下跌」）。

## 7. 事件卡 JSON（`game/data/events.json`）

```json
{
  "version": 1,
  "npcs": [
    { "id": "ahming", "name": "老同學阿明", "backgrounds": ["capable", "eager", "broke"] },
    { "id": "auntie", "name": "鄰居阿姨" },
    { "id": "chen_breakfast", "name": "早餐店老陳" },
    { "id": "xiaochen", "name": "理專小陳" },
    { "id": "meiling", "name": "健走團美玲姐" },
    { "id": "pet", "name": "毛小孩" }
  ],
  "events": [ EventCard, ... ]
}
```

`EventCard`：
```json
{
  "id": "auntie_guava",                    // 小寫英數底線，唯一
  "title": "鄰居阿姨的芭樂",
  "text": "阿姨提著一袋芭樂按電鈴……",       // 或 {"55": "...", "65": "...", "75": "...", "85": "..."} 依年齡階段（鍵為階段起始年齡），缺的用最接近較小的
  "severity": "small" | "medium" | "big",
  "rarity": "common" | "uncommon" | "rare" | "legend",
  "trigger": "random" | "threshold" | "world" | "chain" | "mandatory",
  "npc": "auntie",                         // 選填；該局沒抽到這位配角，或配角已離開，就不出現
  "chainStart": true,                      // 配角故事線第一段（只有 random 觸發的才需要）
  "conditions": {                          // 全部選填，皆須成立
    "minAge": 55, "maxAge": 120,
    "home": "own" | "rent",
    "kids": true, "partner": true, "partnerAlive": true,
    "portfolio": ["aggressive"],
    "insurance": true,
    "min": { "wealth": 0, "health": 0, "happiness": 0, "assets": 0 },
    "max": { "wealth": 100, "health": 100, "happiness": 100 },
    "flags": ["has_flag"], "notFlags": ["no_flag"],
    "npcAffinity": { "min": -2, "max": 2 },   // 對 card.npc
    "npcBackground": ["eager"],               // 只用於 ahming
    "world": { "stockBelow": -0.2, "stockAbove": 0.25, "inflationAbove": 0.05 },
    "moneyOut": true, "care": false
  },
  "weight": 1,                             // 預設 1
  "cooldown": 5,                           // 年；預設 random 3、其他 0
  "once": true,                            // 每局最多一次
  "tags": ["travel", "enjoy", "bad", "rescue", "kids", "health", "market", "festival", "care"],
  "enjoyTag": "travel",                    // 選填；選項的幸福正效果依 enjoyCounts[enjoyTag] 乘 0.7^n
  "source": "history" | "official" | "calibrated" | "assumption" | "narrative" | "scenario",
  "options": [
    {
      "id": "go",                          // 卡內唯一
      "label": "人生只有一次，照樣去北海道吃螃蟹",
      "effects": [ Effect, ... ],
      "dice": {
        "p": 0.75,                         // 好結果的機率；d100 擲出 1..p×100 是好結果
        "good": { "title": "吃得剛剛好", "text": "...", "effects": [ ... ], "textByFamily": { "partner": "..." } },
        "bad": { "title": "痛風發作", "text": "...", "effects": [ ... ] }
      },
      "lockText": "機票錢都湊不出來，北海道只能在 YouTube 上去。",   // 選填；付不起時灰掉的吐槽
      "requires": { "assets": 1 },         // 選填；assets（萬）／kids／partner，沒達到就鎖住
      "resultText": "你在函館吃了三隻螃蟹，回來量體重胖了兩公斤。"
    }
  ]
}
```
擲骰規則（Alex 2026-12-30，schema 會擋）：好結果不扣任何分（含延後的扣錢），壞結果不加幸福和健康；不動 NPC 好感度；
通用 text 提到另一半或孩子，卡片條件要保證他們在，否則寫進 `textByFamily`（`partner_kids` → `kids` → `partner` → 通用；`solo` 只給獨居）；
兩邊拿回錢的年數一樣，提前清算的那邊標 `"settlesEarly": true`。

換股比（`portfolio` + `callback`）的選項要寫 `reveal: { good, bad }`（各有 `title`、`text`、選填 `textByFamily`，文字要有 `{pct}` 和 `{n}`）：
隔年年底結算時揭曉，差額 =（新配置報酬 − 原配置報酬）× 付完開銷後還在市場上的錢，≥ 0 是賭對、< 0 是賭輸。

結局頁的過世原因：`story.json` 的 `deathLines`（id、text 含 `{age}`、weight、when：cause table／health／bankrupt、disease、flags、chose、kids、partner、minAge、maxAge、moneyOut、minAssets）。
符合條件的句子依 weight 抽一句，只看種子；`ending.deathLine = { id, text }`。破產結局寫生命表那一年（tableDeathAge）。

年底結算畫面：history 每年有 `ledger`（start、market、income、borrowed、spending、carried、repaid、eventIn、eventOut、end，
start + 各項 = end）、`shares`、`returns`（stock、bond、cash、portfolio，實質）與 `reveal`。1×、2× 每年停下來等按「進入 N+1 歲 →」，4× 以上跳過。

付不起（路線 A）：一次花的 + 每年的 × 3 年 超過存款 + 零用錢就鎖住，按鈕灰著留在原位，附 `lockText` 或模板
（投資「餘額不足，連韭菜都沒資格當。」、借出「戶頭比你的體脂肪還低，愛莫能助。」、花錢「錢包已投降，請右轉免費／健保選項。」）。
花費在 1 萬以內的選項永遠能選，每張卡至少有一個；不會自動改成跟孩子借，借錢只走求生模式。
小事件 2 個選項；中、大事件 3 個；灰字不是事件卡。

`Effect`（6 種，中大型事件至少用到兩種）：
```json
{ "type": "instant", "target": "happiness" | "health", "amount": 5 }
{ "type": "instant", "target": "assets", "amount": -40 }              // 萬，固定金額（日常花費）
{ "type": "instant", "target": "assetsPct", "amount": -0.1 }           // 比例（只用於投資產品、大額詐騙）
{ "type": "ongoing", "target": "annualSpend" | "extraIncome", "amount": -5 }     // 永久改變（萬／年）
{ "type": "ongoing", "target": "annualSpendPct", "amount": -0.1 }
{ "type": "timed", "target": "annualSpendPct" | "extraIncome" | "happinessPerYear" | "healthPerYear" | "healthDecayMult", "amount": -0.1, "years": 3 }
{ "type": "delayed", "years": 2, "effects": [ ... ] }
{ "type": "schedule", "event": "auntie_trip", "years": 2 }             // 事件鏈下一段（解鎖）
{ "type": "flag", "flag": "learned_ukulele", "value": true }           // 解鎖
{ "type": "npc", "npc": "auntie", "affinity": 1 }                      // 好感度 ±，clamp −2..2；到 −2 時配角離開
{ "type": "npcLeave", "npc": "ahming" }
{ "type": "portfolio", "stockShare": 0.3, "callback": true }           // 改股比，不擲骰；callback 排下一年的回呼紀錄
{ "type": "care", "mode": "aide" | "facility" | "family" }
{ "type": "text", "text": "從那天開始，阿姨買菜回來偶爾會多帶一份給你。" }   // 只寫紀錄（關係變化用文字表達）
```
幅度準則：幸福微小 1–2／小 3–5／中 6–10／大 11–20；健康微小 0–1／小 1–2／中 3–5／大 6–10。
金額：日常花費用固定萬元；市場損益、投資產品、大額詐騙才用比例。**市場事件不能改報酬、不能另外扣錢**（只能改股比、開銷、幸福、健康）。

## 8. 灰字（`game/data/gray.json`）

```json
{ "version": 1, "lines": [ { "id": "g001", "text": "平凡的一年，你學會了做麵包，沒有人要吃", "stages": [55, 65], "kind": "humor" | "time" | "callback" | "quiet",
  "conditions": { ... 同事件卡 conditions ... }, "delta": { "happiness": 1 } } ] }
```
約 100 句；約 70% 沒有 `delta`；有的只動 1 點。`stages` 用 55/65/75/85 表示可出現的年齡階段。`callback` 類用 `conditions.flags` 回收過去事件。

## 9. 代號與結局文字（`codenames.json`、`story.json`）

`codenames.json`：`{ "adjectives": ["愛逛全聯的", "早睡早起的", ...30–50 個], "identities": ["平行你", "退休人", ...約 6 個] }`。
`story.json`：
```json
{ "endings": { "full": { "name": "圓滿的一生", "lines": ["…"] }, ... 8 種 },
  "reflections": { "moneyOutlived": "你的錢比你多活了 {n} 年", "youOutlived": "你比你的錢多活了 {n} 年", "even": "你和你的錢差不多同時走完這一段路" },
  "story": { "biggestMoney": ["{age} 歲那年，你{choice}。"], "bestSpend": [...], "longestBond": ["…{npc}…"], "missed": ["你曾經 {n} 次收到旅行邀請，每一次都覺得明年還有機會。"] } }
```
佔位符：`{age}`、`{choice}`、`{npc}`、`{n}`、`{event}`。人生小傳只用這局真的發生的事。

## 10. 畫面與測試介面

網址：`/game/`（vite 多頁輸入）。參數：
- `?seed=42`：固定種子；沒有就隨機產生後寫回網址。
- `&entry=random`：跳過表單直接用 `randomInputs(seed)`；`&entry=form` 預設。
- `&speed=1|2|4|max`：`max` = 不等動畫，立刻跑。
- `&autoplay=random|frugal|enjoy|neutral`：自動選擇並跑完一局到結局頁。
- `&test=1`：開放 `window.__game`（有 autoplay 時也開）。

`window.__game`（僅測試模式）：
```js
{ reset(seed, inputs?) -> State, getState() -> State, choose(optionId) -> State, nextYear() -> State,
  runToEnd(botName) -> State, getRecord(), ready: true }
```
畫面透過同一個 Game 物件操作，`__game` 的操作要同步更新畫面。

`data-testid`（必須有）：
- 第 1 頁（封面 + 展開的表單）：`entry-page`, `entry-cover`, `cover-chart`, `btn-random-life`, `btn-own-conditions`（帶 `aria-expanded`）, `entry-form`,
  `input-retire-age`, `input-assets`, `input-spend`, `opt-home-own|rent|family`, `opt-mortgage-paid|paying`, `input-mortgage-monthly`, `input-mortgage-years`,
  `mortgage-end-note`, `input-rent`, `opt-partner-yes|no`, `opt-kids-yes|no`, `opt-insurance-yes|no`, `input-premium`, `opt-portfolio-conservative|balanced|aggressive`,
  `portfolio-note`, `monthly-summary`, `btn-retire-now`（「退休！」）, `assumptions-toggle`, `assumptions-panel`, `form-errors`。選項按鈕是 `role="radio"`，選中的 `aria-checked="true"` 並顯示 ✓。
- 第 2 頁：`notice-page`, `notice-number`, `notice-codename`, `notice-summary`, `notice-chart`, `btn-start`
- 第 3 頁：`year-page`, `year-age`, `year-calendar`, `year-assets`, `bar-wealth`, `bar-health`, `bar-happiness`（各有 `data-value` 整數屬性），
  `year-chart`, `year-log`, `log-entry`（每筆，帶 `data-kind`、`data-severity`），`btn-pause`, `btn-speed-1`, `btn-speed-2`, `btn-speed-4`, `btn-next-year`,
  `decision-dialog`（小中大事件都是對話框；帶 `data-severity`，小事件 class `dialog-small`），`decision-option`（每個選項，帶 `data-option-id`），
  `decision-result`, `btn-continue`
- 第 4 頁：`ending-page`, `ending-card`, `ending-number`, `ending-type`（帶 `data-type`）, `ending-story`, `ending-reflection`, `ending-averages`,
  `ending-grid`, `ending-reveal-chart`, `ending-sankey`, `ending-scatter`, `ending-whatif`, `ending-decisions`, `btn-redraw`, `btn-relive`, `btn-full-analysis`
- 全頁：`<body data-phase="entry|notice|year|ending">`

畫面只讀 `getState()` 來畫，不自己算數字（格式化除外）。引擎跑在主執行緒即可（parallelLives 100 局要在 1 秒內）。

## 11. 生活等級與幸福目標（2026-12-30）

- `lifestyleOf(state)`：今年的生活花費（`annualSpend` 扣掉房租，乘上限時倍率）÷（每人 32.4 萬 × 人數），人數 = 1 + 還在的伴侶。
  低於 0.8 倍 `frugal`（精打細算）、高於 1.25 倍 `comfortable`（寬裕），其他 `normal`。參考值：主計總處 2023 年家庭收支調查，經濟戶長 65 歲以上家庭每戶消費支出 62.2 萬、1.92 人。
- 狀態：`state.lifestyle`（每年年初更新）、`history[].lifestyle`、`history[].living`；`pending.lifestyle`。
- 事件卡：`textByLifestyle`、選項 `labelByLifestyle`、`resultTextByLifestyle`，值的鍵是 `frugal|normal|comfortable`，缺的用原本的 `text`／`label`／`resultText`。效果和金額不分等級。
- 條件：`conditions.lifestyle: ['frugal', ...]`（事件卡和灰字都可用）；有這個條件的灰字權重 ×2。
- 畫面：每年那一行加 `log-spend`（「這一年花了 N 萬・精打細算的日子」，帶 `data-lifestyle`）；通知單寫出這一段退休生活的等級。
- 幸福目標（Alex 2026-12-30 選「花費影響幸福」）：`happinessTarget(state) = clamp(50 + 10 × log2(花費比), 40, 60)`，花費比和生活等級同一個算法（`lifestyleRatio`），錢用完後依實際能花的錢算。每年幸福往這個目標拉回差距的 15%（原本固定往 50）。生活等級（文字）在年初決定，整年不變。

## 12. 配色分三層（Alex 2026-12-30）

資料色只從 `src/styles.css` 的 `:root` 拿；圖表要在 JS 裡用的分類色在 `src/ui/shared/palette.js`，`tests/game/palette.test.js` 比對兩邊。

1. **焦點色** `--you`：只給「你」，揭曉圖的線、100 格裡你那一格的框、散點圖你那一點。其他地方不能用（測試會檢查）。
2. **語意色**：`--wealth`（金）、`--health`（藍綠）、`--happiness`（紫），OKLCH 亮度拉齊在 0.56–0.60。指標條、幸福／健康膠囊用同一色；膠囊上的字用 `-ink`（對比 ≥ 4.5）。健康不用綠色，因為綠色是「跌」。指標低於 30 時保留原色，加斜紋和「!」。
3. **市場色**：`--mkt-up`／`--mkt-down` 照台股紅漲綠跌。紅綠色盲分不太出來，所以錢和報酬的漲跌數字前面一律用 CSS `::before` 加 ▲▼（不改文字內容）。

其他：股債配置條 `--stock`／`--bond`／`--cash` 同一個藍，越深越冒險；桑基圖節點 `--slate`；100 格的結局只上色你的結局（`--cat-1` 深藍）和其他人最多的 3 種（`--cat-2`～`--cat-4` 橘、粉紅、黃），其餘灰色「其他」；結局色刻意避開財富、健康、幸福和焦點紅（色差 ≥ 15，同色系時亮度差 ≥ 0.2）。格子上方一句結論（`gridConclusion`，照人數講，不替結局排好壞），`endingPalette(types, myType)` 算出這一頁共用的顏色（100 格、散點圖、如果當初、結局卡）。
檢查工具 `tools/color-check.js`：OKLab 色差 ×100，色盲用 Machado 2009 模擬；一般視覺 ≥ 15、色盲 ≥ 8（有文字或符號輔助時 ≥ 6）。
