/**
 * 退休人生模擬器的全部假設與常數。畫面可以直接列出 ASSUMPTIONS（每項附中文說明）。
 * 金額一律「萬元、實質（今天的錢）」。
 */
import { LI_MAX_SALARY, NHI_CLASS6_MONTHLY } from '#domain/taiwanBenefits.js';

const a = (value, label, note = '') => ({ value, label, note });

export const ASSUMPTIONS = Object.freeze({
  market: Object.freeze({
    stockMix: a({ usStock: 0.5, twStock: 0.5 }, '股票報酬 = 美股與台股各半', '資料為台灣投資人視角（台幣名目），不計美股股利預扣稅'),
    bond: a('usBond', '債券報酬 = 美國公債（台幣計價）'),
    cash: a('cash', '定存報酬 = 台灣一年期定存利率'),
    blockMin: a(3, '區塊拔靴：每塊最短 3 年'),
    blockMax: a(5, '區塊拔靴：每塊最長 5 年', '起點均勻抽，抽到資料尾端時循環回開頭'),
    fromYear: a(null, '市場資料從哪一年開始抽（null = 全部 1975–2025）', '台股 1980 年代的大漲年份會讓資產成長偏快；可設 1990 只用之後的年份'),
    returnMode: a('forward', '報酬假設：沿用原網站台灣版的預設，用歷史年份的漲跌形狀，但把每種資產的長期平均實質報酬調到前瞻值', '台股 1975–2025 年的實質平均約 11.5%（含 1980 年代大漲），直接用會讓資產一路暴增；設成 historical 就改回原始歷史報酬'),
    forwardTargets: a({ twStock: 0.05, usStock: 0.038, usBond: 0.021, cash: 0 }, '前瞻實質報酬：台股 5%、美股 3.8%、美債 2.1%、定存 0%', '和原網站預設相同（J.P. Morgan 2027 與 Vanguard 2026 的平均，台股用市場共識）'),
    feePct: a(0.3, '每年投資費用 0.3%', '和原網站預設相同'),
    horizon: a(70, '開局一次抽好 70 年的市場年份', '退休前的年份用最前面的，退休第一年接著用'),
    portfolios: a(
      {
        conservative: { stock: 0.3, bond: 0.7, cash: 0 },
        balanced: { stock: 0.6, bond: 0.4, cash: 0 },
        aggressive: { stock: 0.9, bond: 0.1, cash: 0 },
      },
      '投資組合：保守 30/70、平衡 60/40、積極 90/10（股／債）',
      '每年再平衡',
    ),
    crashBelow: a(-0.2, '股票名目報酬 ≤ −20% 算市場大跌'),
    boomAbove: a(0.25, '股票名目報酬 ≥ +25% 算市場狂潮'),
    inflationAbove: a(0.05, '通膨 ≥ 5% 算通膨失控'),
    // 股市大跌、狂潮事件要看你自己的組合（Alex 2026-12-30：資產沒少多卻跳股市大跌是 bug）
    crashPortfolioBelow: a(-0.08, '你的組合當年實質報酬 ≤ −8% 才跳股市大跌的決定（只跌指數、你沒跌多，只會有一行新聞）'),
    boomPortfolioAbove: a(0.1, '你的組合當年實質報酬 ≥ +10% 才跳狂潮的決定'),
  }),
  income: Object.freeze({
    workStartAge: a(22, '勞保年資 = 22 歲開始工作一路做到退休', '斷續工作的人會高估'),
    insuredSalary: a(LI_MAX_SALARY, '勞保投保薪資假設為上限（元／月）'),
    laborRule: a('statutory', '請領年齡依出生年（60–65 歲）；早退休就等到請領年齡才開始領；年金固定實質', '年資未滿 15 年改領一次金，退休當年加進資產'),
  }),
  spending: Object.freeze({
    lifestyle: a(
      { perPerson: 32.4, frugalBelow: 0.8, comfortableAbove: 1.25 },
      '生活等級：年花費（不含房租、房貸、保險）和台灣高齡家庭比，每人一年約 32.4 萬；低於 0.8 倍是精打細算，高於 1.25 倍是寬裕',
      '主計總處 2023 年家庭收支調查：經濟戶長 65 歲以上家庭平均每戶消費支出 62.2 萬、每戶 1.92 人。該數字含住宅服務，遊戲的年花費不含房租房貸，所以分界偏向精打細算；人數 = 你 + 伴侶（還在的話）。等級本身只換文字；花費比例另外決定幸福拉回的目標（見 happiness.spendTarget）',
    ),
    defaultRentMonthly: a(15000, '沒填租金時的預設：每月 15,000 元'),
    rentFromForm: a(true, '租屋：你填的月租金加在生活開銷上，跟著通膨漲（金額都是今天的錢）'),
    familyHome: a(true, '和家人同住：不用付房租，也沒有房貸'),
    nhiAnnual: a((NHI_CLASS6_MONTHLY * 12) / 10000, '健保第六類保費（萬／年）'),
    medicalAt65: a(1.5, '自付醫療：65 歲每年 1.5 萬', '其他年齡依每年 6% 推算（65 歲前較少）'),
    medicalGrowth: a(0.06, '自付醫療每年實質增加 6%'),
    medicalLowHealthMult: a(2, '健康低於 40 醫療開銷翻倍'),
    lowHealthLine: a(40, '醫療翻倍的健康門檻'),
    insuranceMult: a(0.7, '有醫療或長照保險：醫療與照顧開銷打 7 折'),
    care: a(
      { aide: 36, facility: 42, family: 0, ltc: 2.2 },
      '照顧開銷（萬／年）：看護 36、安養中心 42、家人照顧 0；錢用完後申請長照 2.0 居家服務 2.2',
      '長照 2.0：照顧及專業服務每月給付額度 10,020～36,180 元（依失能等級），一般戶自付 16%、中低收入戶 5%、低收入戶免自付（衛福部〈長照2.0懶人包〉）。錢用完的人算中低收入戶，用最高額度 36,180 元 × 12 × 5% ≈ 2.2 萬',
    ),
    loanFromForm: a(true, '房貸：照你填的月繳付到剩下的年數結束，之後就不用付；月繳是固定金額，換成今天的錢每年依通膨縮水', '財富往前推算會算進繳完的那一年'),
    premiumYearly: a(true, '醫療或長照保險：每年照你填的保費繳（固定金額，換成今天的錢每年依通膨縮水），有繳才有醫療和照顧 7 折'),
    ltcOnCpi: a(true, '長照費只跟一般通膨走，不另外加醫療通膨'),
    minAnnualSpend: a(6, '基本生活開銷最低 6 萬／年（事件砍開銷時的下限）'),
  }),
  preRetire: Object.freeze({
    rule: a('grow_only', '退休前：資產只隨抽到的市場報酬成長，不存不花，貸款照還（薪水支付）'),
  }),
  health: Object.freeze({
    start: a(80, '退休時健康 80'),
    decay: a([[70, 1], [80, 2], [Infinity, 3]], '每年自然衰退：70 歲前 −1、70–79 歲 −2、80 歲起 −3'),
    happinessFactor: a(0.01, '幸福倍率 = clamp(1 − 0.01 × (幸福 − 50), 0.5, 1.5)，乘在自然衰退上'),
    noiseMin: a(-2, '每年隨機 −2 到 +1（整數）'),
    noiseMax: a(1, ''),
    careDecayMult: a({ aide: 0.5, facility: 0.7, family: 1, ltc: 0.8 }, '照顧方式改變健康衰退：看護減半、安養中心 ×0.7、長照 2.0 居家服務 ×0.8、家人照顧不變'),
    careLine: a(25, '健康低於 25 且還沒有照顧安排：觸發照顧大事件'),
  }),
  happiness: Object.freeze({
    start: a(70, '退休時幸福 70（剛退休的蜜月期）'),
    regress: a(0.15, '每年往目標拉回差距的 15%'),
    spendTarget: a(
      { base: 50, perDoubling: 10, min: 40, max: 60 },
      '幸福拉回的目標跟著花費走：和台灣高齡家庭一樣的花費是 50，花費每多一倍 +10、每少一半 −10，最低 40、最高 60',
      '用對數讓錢越多加得越少；花費的算法和生活等級相同（不含房租、房貸、保險，人數 = 你 + 伴侶），錢用完後依實際能花的錢算',
    ),
    enjoyDecay: a(0.7, '同一種享受重複選，幸福正效果乘 0.7 的次方'),
    partnerLoss: a(-10, '老伴離開那年幸福 −10（事件庫沒有 partner_loss 事件時的預設）'),
  }),
  wealth: Object.freeze({
    perYear: a(4, '財富 = 還能撐的年數 × 4，最高 100', '往前逐年推算淨現金流，不假設報酬（實質 0%）；勞保開始、貸款還完都算進去'),
    horizon: a(25, '推算 25 年（滿分）；未來收入每年都夠支出就是 100'),
    moneyLowLine: a(20, '財富低於 20（照現在的花法撐不到 5 年）：觸發收支吃緊大事件（每局一次）'),
    depletedMonths: a(6, '存款只剩 6 個月的開銷（但還沒用完）：觸發存款只剩半年大事件（每局一次）'),
  }),
  // 錢用完以後（Alex 2026-12-30 選了三種都做）：缺口照實記，要付代價；選項看錢包；有安全網事件
  broke: Object.freeze({
    happinessAtFullGap: a(8, '少花的比例 × 8 = 幸福每年多掉的點數（缺口一半就 −4）'),
    healthAtFullCareGap: a(6, '醫療和長照沒付的比例 × 6 = 健康每年多掉的點數'),
    pocketShare: a(0.05, '錢用完後，零用錢 = 一年收入的 5%；選項花費在存款加零用錢以內才付得起'),
    freeExit: a(1, '花費（一次 + 每年 × 年數）在 1 萬以內的選項永遠可以選，存款不夠的部分從明年的生活費裡省（Alex 2026-12-30 路線 A：每張卡至少留一個出口）'),
    repayShare: a(0.2, '欠家人的錢，之後有存款時每年最多還存款的 20%'),
    basicMonthly: a(
      15515,
      '錢不夠時先砍非必要的生活費，砍到基本生活費為止：每人每月 15,515 元（另一半在就算兩人）',
      '115 年度臺灣省最低生活費每人每月 15,515 元（各直轄市、縣市最低生活費及不動產限額，臺北市政府社會局公告）',
    ),
    debtHappinessAtFull: a(4, '連基本開銷都要借錢：借的比例 × 4 = 幸福每年多掉的點數'),
    recurringYears: a(3, '每年都要付的費用（看護、安養中心、開銷變多）：存款加零用錢要付得起 3 年才能選'),
  }),
  survival: Object.freeze({
    workMaxUses: a(3, '求生模式：打工最多 3 次，每次收入少 30%、受傷機率多 15 個百分點'),
    workMinHealth: a(50, '打工要健康 50 以上'),
    workIncome: a(
      18.8,
      '打工一年約 18.8 萬（時薪 196 元 × 每天 4 小時 × 每月 20 天 × 12 個月），做 2 年',
      '115 年基本工資時薪 196 元（勞動部）',
    ),
    workDecay: a(0.3, '每多打工一次，收入少 30%'),
    workInjuryStep: a(0.15, '每多打工一次，沒受傷的機率少 15 個百分點'),
    familyMaxUses: a(2, '跟孩子借錢最多 2 次，之後孩子沒耐心了'),
    familyStep: a(0.2, '每多借一次，借到的機率少 20 個百分點'),
    familyBondStep: a(0.1, '和孩子的關係：每 1 點（孩子事件選得開心 +1、選得不開心 −1，−2 到 2）借到的機率 ±10 個百分點'),
    loanYears: a(1, '跟孩子借一次：大約一年的缺口（至少 10 萬）'),
    minLoan: a(10, '跟孩子借一次至少 10 萬'),
    aidMaxUses: a(2, '申請補助最多排 2 次隊；過了就按月領，不能再申請'),
    aidMinAge: a(65, '中低收入老人生活津貼要 65 歲以上'),
    aidAnnual: a(
      6.2,
      '中低收入老人生活津貼（第二級距）每月 5,142 元，一年約 6.2 萬，審核通過的隔年開始領',
      '衛福部 115 年 7 月起六項社福津貼調增 23.5%：原 4,164 元 → 5,142 元、原 8,329 元 → 10,286 元',
    ),
    homeMaxUses: a(1, '以房養老只能辦一次，要自有房'),
    reverseMortgage: a(18, '以房養老每月約 1.5 萬，一年 18 萬（假設，實際看房子估價）'),
    debtCapYears: a(3, '欠款超過 3 年的基本生活費、救命索又都用完 → 靠別人過完下半生（提早結算，不是死亡）'),
  }),
  life: Object.freeze({
    table: a('tw114', '壽命只看台灣 114 年生命表（男女平均）；開局逐年擲骰決定死亡年齡', '從退休年齡起算；第一版健康不改壽命'),
    maxAge: a(110, '最高 110 歲'),
    partnerSameAge: a(true, '伴侶假設同年齡，壽命另外擲骰'),
  }),
  director: Object.freeze({
    decisionProb: a([0.4, 0.8, 1], '每年有決定的機率：上一年有決定 40%、空一年 80%、空兩年 100%'),
    rarity: a({ common: 0.65, uncommon: 0.25, rare: 0.1 }, '一般事件稀有度：普通 65%、少見 25%、稀有 10%'),
    legendPerYear: a(0.015, '傳說事件另外每年 1.5%，每局最多一次', '抽中時優先於一般事件，但讓給必要、門檻、事件鏈和世界事件'),
    bigSpacing: a(3, '大事件之後至少隔 3 年才有下一個大事件', '必要、門檻、世界事件和傳說除外'),
    badAfterBig: a(0.5, '大事件後下一年 bad 標籤權重 ×0.5'),
    rescueMult: a(3, '幸福或財富低於 30 時 rescue 標籤權重 ×3'),
    rescueLine: a(30, ''),
    randomCooldown: a(3, '隨機事件預設冷卻 3 年；其他觸發方式預設 0'),
    mandatoryRepeat: a(3, '必要事件選完後若條件仍成立，至少隔 3 年才再觸發'),
    crashBypassesRoll: a(true, '市場大跌那年一定會跳出大跌事件（不看每年機率）', '狂潮與通膨仍照每年機率'),
    npcCount: a([3, 4], '每局抽 3 到 4 位配角'),
    npcWeight: a(1.5, '配角事件權重 ×1.5，再乘 (1 + 0.25 × 好感度)'),
    partnerWeight: a(3, '另一半還在時，伴侶事件權重 ×3（Alex：有伴侶就該常常有伴侶事件）'),
    kidsWeight: a(2, '有兒女時，兒女事件權重 ×2'),
    familyGrayWeight: a(5, '灰字裡跟伴侶、兒女有關的句子權重 ×5，平靜的年份也常看到家人'),
    chainMaxWait: a(3, '排定的事件鏈到期後條件不成立，最多等 3 年就取消'),
    lowHappinessBad: a(0.02, 'bad 標籤權重 × (1 + 0.02 × max(0, 50 − 幸福))：越不快樂壞事越多'),
    lowHealthHealth: a(0.02, 'health 標籤權重 × (1 + 0.02 × max(0, 60 − 健康))：越不健康越容易出事'),
    scamLowHappiness: a(0.03, 'scam 標籤權重 × (1 + 0.03 × max(0, 50 − 幸福))'),
    travelAge: a(0.03, 'travel 標籤權重 × max(0.3, 1 − 0.03 × max(0, 年齡 − 70))'),
  }),
});

/** 取值的簡寫：V.market.horizon === 70 */
export const V = Object.freeze(
  Object.fromEntries(
    Object.entries(ASSUMPTIONS).map(([k, group]) => [k, Object.freeze(Object.fromEntries(Object.entries(group).map(([kk, item]) => [kk, item.value])))]),
  ),
);

export const ENDING_NAMES = Object.freeze({
  full: '圓滿的一生',
  poor_happy: '錢不多，但健康又開心',
  rich_quiet: '錢夠身體好，就是不開心',
  memories: '錢夠又開心，身體先投降',
  laughing: '錢少身體差，還是笑著過',
  long_road: '身體硬朗，但錢少不開心',
  kept_money: '守住了錢，賠上身體和心情',
  impermanence: '錢、身體、心情都沒撐住',
  // 求生模式撐不下去（欠款超過上限、救命索都用完）：不看三指標，提早結算
  dependent: '錢先用完，靠別人過下半生',
});

export const STAGES = Object.freeze([55, 65, 75, 85]);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const clampIndex = (x) => clamp(Number.isFinite(x) ? x : 0, 0, 100);
/** 年齡階段：55/65/75/85（55 歲以下算 55）。 */
export function stageOf(age) {
  let s = STAGES[0];
  for (const st of STAGES) if (age >= st) s = st;
  return s;
}
