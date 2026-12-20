import {
  FORWARD_SOURCES,
  FORWARD_PRESETS,
  US_BREAKEVEN_INFLATION,
  NTD_CASH,
  TW_STOCK_CONSENSUS,
  INITIAL_INPUTS,
  OVERSEAS_REPORT_THRESHOLD,
  BASIC_DEDUCTION,
  LI_MIN_SALARY,
  LI_MAX_SALARY,
  LP_MAX_SALARY,
  LP_EMPLOYER_PCT,
  LP_MAX_SELF_PCT,
  LP_RATE,
  LP_ASSUMED_INFLATION,
  LP_DEFAULT_REAL_RETURN_PCT,
  NP_INSURED_AMOUNT,
  NP_PREMIUM_MONTHLY,
  NHI_CLASS6_MONTHLY,
  withholdingCost,
  realCagr,
} from '../../application/index.js';

const pct1 = (v) => `${(Math.round(v * 1000) / 10).toFixed(1)}%`;
const pp = (v) => `${(Math.round(v * 1000) / 10).toFixed(1)} 個百分點`;
const wan = (v) => `${(v / 1e4).toLocaleString('zh-TW')} 萬`;
const ntd = (v) => `${Math.round(v).toLocaleString('en-US')} 元`;

/**
 * The 「方法與來源」 tab: where the numbers come from and how the paths are
 * made, in plain words. Numbers that the model uses are read from the same
 * constants and data the simulation uses, so the notes cannot drift from it.
 *
 * Returns { intro, sections: [{ id, title, paras, list?, table?, formula? }], refs }.
 * Every string is plain text (the view sets textContent).
 */
export function methodNotesVM(dataset) {
  const era = `${dataset.firstYear}–${dataset.lastYear} 年`;
  const n = dataset.years.length;
  const us = realCagr(dataset, 'usStock');
  const tw = realCagr(dataset, 'twStock');
  const wh = withholdingCost(dataset);
  const ratePct = wh ? Math.round(wh.rate * 100) : 30;
  const inf = US_BREAKEVEN_INFLATION.value;
  const [jpm, vg] = FORWARD_SOURCES;

  const presetRow = (p) => [
    p.source ? `${p.label}（未來 ${p.source.horizon}，${p.tone}）` : `${p.label}（預設）`,
    `${p.patch.fwdUsStockPct}%`,
    `${p.patch.fwdStockPct}%`,
    `${p.patch.fwdBondPct}%`,
    `${p.patch.fwdCashPct}%`,
  ];

  return {
    intro: `這一頁用白話說明：試算用的數字從哪裡來、怎麼算出來，以及哪些事情沒有算進去。資料期間是 ${era}，共 ${n} 年。`,
    sections: [
      {
        id: 'baskets',
        title: '1. 你的錢放在四個籃子裡',
        paras: ['這個工具假設你住在台灣、生活花新台幣，錢分成四個籃子：美股、台股、美債、台幣定存。每個籃子過去每年賺多少、賠多少，都來自公開資料：'],
        table: {
          head: ['項目', '資料從哪裡來', '要注意的地方'],
          rows: [
            ['美股', '美國大型股（S&P 500）含配息，Robert Shiller 教授整理', '只有美國，不是全世界的股票'],
            ['美債', '美國 10 年期公債，同上', '利率上升的年份會跌，例如 2022 年'],
            ['台股', '證交所加權指數，加回配息', '2003 年以前沒有含配息的指數，用之後的平均（每年約 3.6%）補上'],
            ['台幣定存', '中央銀行一年期定存利率', '—'],
            ['匯率', '中央銀行新台幣對美元匯率，每年 12 月平均', '1979 年以前匯率是固定的，那幾年的匯率起伏看起來比較小'],
            ['物價', '主計總處消費者物價指數（CPI）', '所有「扣掉通膨」的金額，都用台灣的物價來扣'],
          ],
        },
      },
      {
        id: 'fx',
        title: '2. 美國賺的錢，要換回台幣才算數',
        paras: [
          '你買美股賺的是美元，但在台灣生活花的是台幣。所以同一年美股就算漲了，如果台幣也變強（一樣多的美元換回來的台幣變少），你實際拿到的就會變少。',
          '例子：1987 年美股差不多沒漲沒跌，但台幣升值了約兩成，台灣人換算回來大約虧 20%。反過來，2022 年美股跌了約 15%，但美元變強約 10%，換成台幣只跌約 6%。',
          '好消息是：美股大跌的年份，美元常常變強，兩邊會互相抵掉一部分。這個工具沒有做匯率避險，每年都照實際匯率換算。',
        ],
        formula: ['新台幣報酬 = (1 + 美元報酬) × (1 + 匯率變動) − 1', '匯率變動 = 今年 12 月的新台幣／美元 ÷ 去年 12 月 − 1'],
      },
      {
        id: 'withholding',
        title: `3. 美國會先扣 ${ratePct}% 的股利稅`,
        paras: [
          `用複委託買美國註冊的 ETF（例如 VOO、BND），美國發股利或債券利息給你之前，會先扣 ${ratePct}%。買賣賺到的價差（資本利得）則不用繳美國的稅。`,
          wh
            ? `用過去 ${n} 年平均來算，美股每年因此少賺約 ${pp(wh.byAsset.usStock)}，美債少賺約 ${pp(wh.byAsset.usBond)}（以前利率高、利息多，被扣得也多）。模擬的每一年都已經扣掉這筆稅。`
            : '模擬的每一年都已經扣掉這筆稅。',
        ],
        formula: [`實際報酬 = 新台幣報酬 − ${ratePct}% × 當年殖利率 × (1 + 匯率變動)`],
      },
      {
        id: 'forward',
        title: '4. 為什麼不直接照過去算？',
        paras: [
          `過去 ${era}，扣掉通膨後，台股每年平均賺約 ${pct1(tw)}，美股換成台幣約 ${pct1(us)}。這段時間包含台灣經濟起飛，很難再來一次。拿它來規劃，就像用你 15 歲時長高的速度，去猜你 40 歲還會長多高。`,
          '所以「機構保守預估」模式會這樣做：每一年的漲跌、股災和匯率起伏都照歷史保留，只把「長期平均」往下拉到專業投資機構預估的數字。就像把整條曲線往下平移，形狀不變，只是高度變低。',
          '預估數字不是網站自己猜的，而是兩家大型投資機構公開發布的長期預估（下表是扣掉通膨後、每年平均）：',
        ],
        table: {
          head: ['依據', '美股', '台股', '美債', '定存'],
          rows: FORWARD_PRESETS.map(presetRow),
        },
        list: [
          `機構公布的是「美元、還沒扣通膨」的數字，例如 ${jpm.label} 美股 ${jpm.nominal.usStock}%、${vg.label} 美股 ${vg.nominal.usStock}%。網站再扣掉市場預期的美國通膨 ${inf}%（${US_BREAKEVEN_INFLATION.source}，${US_BREAKEVEN_INFLATION.asOf}），換成扣掉通膨後的數字。`,
          '長期來說，匯率會跟著兩國物價的差距調整，所以美元扣掉通膨賺多少，換成台幣扣掉通膨後也差不多。',
          `台幣定存：${NTD_CASH.note}。`,
          '兩家的美股預估差了將近 3 個百分點，這個差距就是「沒有人知道未來」的大小。總覽頁會同時列出照兩家各要每月存多少。',
        ],
        formula: [
          '(1 + 調整後報酬ₜ) = (1 + 第 t 年的歷史報酬) × (1 + 你設定的長期報酬) ÷ (1 + 歷史平均報酬)',
          `扣掉通膨後的報酬 = (1 + 機構的美元報酬) ÷ (1 + ${inf}%) − 1`,
        ],
      },
      {
        id: 'twStock',
        title: `5. 台股為什麼用 ${TW_STOCK_CONSENSUS.real}%？`,
        paras: [`兩家機構都沒有預估台股，所以用一個最常被引用的數字：「股票長期扣掉通膨，每年大約賺 ${TW_STOCK_CONSENSUS.real}%」。它從兩個方向都站得住：`],
        list: [
          '看過去：學者 Dimson、Marsh、Staunton 整理了全世界 35 個市場、1900–2025 年共 126 年的資料。已開發國家的股市扣掉通膨後每年約賺 5.4%，新興市場約 3.9%。',
          '看未來：J.P. Morgan 預估全球股票未來 10–15 年，扣掉通膨後每年約 5.2%。',
          '常聽到的「股票一年賺 6–7%」其實是美國（6.6%），而美國是這 126 年表現最好的國家之一，拿它當一般預期會太樂觀。',
          `限制：${TW_STOCK_CONSENSUS.real}% 是「一般股票」的平均，沒有考慮台股自己的情況，例如台積電占比很高。你覺得不一樣，可以在設定欄自己改。`,
        ],
        formula: ['已開發 8.5%、新興 6.9% 是美元、未扣通膨的數字；網站用同期美國通膨 2.9% 換算：(1 + 8.5%) ÷ (1 + 2.9%) − 1 ≈ 5.4%'],
      },
      {
        id: 'paths',
        title: `6. 只有 ${n} 年的資料，怎麼變出 ${INITIAL_INPUTS.mcPaths.toLocaleString('en-US')} 種未來？`,
        paras: [`先說清楚：電腦不會變出新的資訊。不管跑幾次，用的都是這 ${n} 年的資料，差別只在「怎麼重新排列組合」。三種做法：`],
        table: {
          head: ['做法', '怎麼做（白話）', '好處', '缺點'],
          rows: [
            [
              '區塊重抽（預設）',
              `把歷史切成每 ${INITIAL_INPUTS.blockLength} 年一段的「影片片段」，隨機挑幾段接起來，接到夠長為止。四個籃子、匯率和物價同一年一起取。`,
              '每一年都真的發生過，股災的樣子和連續幾年的走勢都保留。',
              '不會出現比過去更慘的年份。',
            ],
            [
              '厚尾隨機抽樣',
              '先算出每個籃子平均賺多少、起伏多大、彼此怎麼一起漲跌，再像擲一顆「偶爾會擲出極端數字」的骰子，每年重新擲一次。',
              '會出現歷史上沒發生過的大崩盤。',
              `每年各擲各的，不會出現「連續三年空頭」；極端的程度是假設的（預設自由度 ${INITIAL_INPUTS.tDf}，數字越小越極端）。`,
            ],
            [
              '歷史滾動',
              '從每一個起始年開始，照真實歷史跑一遍。',
              '最直觀。',
              `只有少數幾段而且大量重疊；規劃超過 ${n} 年就跑不了。`,
            ],
          ],
        },
        paras2: ['總覽頁會用另一種做法再算一次同樣的計畫。兩種結果差不多，代表結論很穩；差很多，代表答案很看你相信「未來會不會比過去更慘」。'],
        formula: [
          '厚尾隨機抽樣（多變量 Student-t 分布）：x = μ + L·z × √((ν − 2) ÷ W)',
          'x = 各籃子的 ln(1 + 扣掉通膨的報酬) 和 ln(1 + 通膨)；μ 是歷史平均，L 是共變異數矩陣的 Cholesky 分解',
          'z 是標準常態亂數，W 是自由度 ν 的卡方亂數；ν 越小，極端年份越多',
        ],
      },
      {
        id: 'tax',
        title: '7. 稅：哪些有算、哪些沒算',
        list: [
          `有算：美國先扣的 ${ratePct}% 股利稅（第 3 點）。`,
          `只提醒、沒有扣：海外所得的最低稅負。全家一年的海外所得（美股、美債的配息，加上賣掉時賺到的錢）超過 ${wan(OVERSEAS_REPORT_THRESHOLD)} 元要申報；基本所得額超過 ${wan(BASIC_DEDUCTION)} 元的部分要繳 20%。總覽頁會告訴你有多少比例的未來會碰到這兩條線。`,
          '沒算：美國遺產稅。外國人過世時，放在美國的資產超過 6 萬美元的部分，最高要繳 40%。它不影響你自己的錢夠不夠用，但會影響留給家人的金額。有人改買愛爾蘭註冊的 ETF 或台灣掛牌的美股 ETF，金額大時請找跨國稅務專業人士。',
          '沒算：二代健保補充保費（台股股利單筆 2 萬元以上扣 2.11%）、複委託手續費（可以填在設定欄的「投資費用」）。',
        ],
      },
      {
        id: 'taiwanBenefits',
        title: '8. 台灣勞保、國保、勞退與平均壽命怎麼算',
        paras: [
          '所有社會保險與退休金規則皆依 2026（115 年）現行法規計算申請金額，不預測未來修法或基金財務狀況；數字皆可在左側「退休收入」與「健保、醫療與長照」調整。',
        ],
        table: {
          head: ['項目', '怎麼算（白話）', '現行上限與假設'],
          rows: [
            [
              '勞保老年年金',
              '年資滿 15 年可月領（A/B 式取高者），未滿 15 年只能在法定年齡一次領；提前或延後請領每年 ±4%（各最多 5 年）。',
              `2026 年投保薪資第 1 級 ${ntd(LI_MIN_SALARY)}、最高封頂 ${ntd(LI_MAX_SALARY)}（超過一律以 ${ntd(LI_MAX_SALARY)} 計）；假設給付隨物價調整。`,
            ],
            [
              '國民年金',
              '提早退休後 25–64 歲自動加保，65 歲起月領（已領勞保者只能用 B 式）。',
              `月投保金額 ${ntd(NP_INSURED_AMOUNT)}，在保期間每月保費約 ${ntd(NP_PREMIUM_MONTHLY)}。`,
            ],
            [
              '勞退新制（雇主＋自提）',
              `從目前專戶餘額出發，在職期間每年加上雇主強制 ${LP_EMPLOYER_PCT}% 與勞工自提 0–${LP_MAX_SELF_PCT}% 複利至請領年齡；滿 60 歲可月領（領完為止）或一次領。`,
              `月提繳工資上限 ${ntd(LP_MAX_SALARY)}（與勞保獨立）；自提全額免計入當年所得稅；基金預估實質報酬預設 ${LP_DEFAULT_REAL_RETURN_PCT}%/年（法定保證兩年期定存利率）；月領依利率 ${(LP_RATE * 100).toFixed(4)}% 攤提，假設購買力每年因通膨縮水 ${Math.round(LP_ASSUMED_INFLATION * 100)}%。`,
            ],
            [
              '健保、醫療與長照',
              '健保第六類終身繳；老年醫療隨年齡加成，長照以每月固定金額計算。',
              `健保每月 ${ntd(NHI_CLASS6_MONTHLY)}；預設 ${INITIAL_INPUTS.uplift1Age} 歲醫療 +${INITIAL_INPUTS.uplift1Pct}%、${INITIAL_INPUTS.uplift2Age} 歲 +${INITIAL_INPUTS.uplift2Pct}%，${INITIAL_INPUTS.ltcAge} 歲起長照每月 ${ntd(INITIAL_INPUTS.ltcMonthly)}（偏保守估計，可設 0）。`,
            ],
            [
              '平均壽命（錢比人先走）',
              '把每條錢用完的模擬路徑乘上「那一年人還在世」的機率，算真正「人還在、錢卻花光」的風險。',
              '依內政部 114 年全國簡易生命表（男／女分開計算）；60 歲以下與 85 歲以上依 Gompertz 曲線與官方 e(65) 校準。',
            ],
          ],
        },
        formula: [
          '勞保月領 = max(投保薪資 × 年資 × 0.775% + 3,000, 投保薪資 × 年資 × 1.55%) × (1 ± 4% × 提前/延後年數)',
          `國保 B 式月領 = ${NP_INSURED_AMOUNT.toLocaleString('en-US')} × 年資 × 1.3%`,
          `勞退專戶累積：在職每年 餘額 = (餘額 + min(工資, ${LP_MAX_SALARY.toLocaleString('en-US')}) × (${LP_EMPLOYER_PCT}% + 自提%) × 12) × (1 + 實質報酬)`,
          `勞退月領 = 請領時專戶餘額 ÷ [(1 − (1 + ${(LP_RATE * 100).toFixed(4)}%)^(−平均餘命)) ÷ ${(LP_RATE * 100).toFixed(4)}%] ÷ 12`,
        ],
      },
    ],
    refs: [
      { label: 'Robert J. Shiller，美國股市與公債資料（ie_data.xls）', url: 'https://shillerdata.com/' },
      { label: '中央銀行，新臺幣對美元匯率月資料', url: 'https://www.cbc.gov.tw/tw/cp-520-36599-75987-1.html' },
      { label: '主計總處，消費者物價指數', url: 'https://data.gov.tw/dataset/6019' },
      { label: `${jpm.label} Long-Term Capital Market Assumptions`, url: jpm.url },
      { label: `${vg.label} Economic and Market Outlook`, url: vg.url },
      { label: 'UBS Global Investment Returns Yearbook 2026（Dimson、Marsh、Staunton）', url: TW_STOCK_CONSENSUS.url },
      { label: `${US_BREAKEVEN_INFLATION.source}：美國 10 年期損益兩平通膨率`, url: US_BREAKEVEN_INFLATION.url },
      { label: 'Politis & Romano (1994)，The Stationary Bootstrap（區塊重抽）', url: 'https://doi.org/10.1080/01621459.1994.10476870' },
      { label: '勞動部勞工保險局，勞保老年給付與投保薪資分級表', url: 'https://www.bli.gov.tw/0004839.html' },
      { label: '勞動部勞工保險局，勞工退休金新制（雇主提繳 6%、自提 0–6% 與月領試算）', url: 'https://www.bli.gov.tw/0004843.html' },
      { label: '內政部統計處，114 年全國簡易生命表', url: 'https://www.moi.gov.tw/cl.aspx?n=2953' },
      { label: '財政部，個人基本所得額（最低稅負制）', url: 'https://www.etax.nat.gov.tw/etwmain/tax-info/understanding/tax-saving-manual/national/individual-income-tax/6xKrvGR' },
      { label: 'IRS，非美國居民的美國遺產稅', url: 'https://www.irs.gov/individuals/international-taxpayers/some-nonresidents-with-u-s-assets-must-file-estate-tax-returns' },
    ],
  };
}
