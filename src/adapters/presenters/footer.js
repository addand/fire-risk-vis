import { marketFor } from '../../application/index.js';

/**
 * The page footer: the disclaimer, where the data comes from and which rules
 * are assumed. Plain text; the view decides the markup.
 */
const DATA_TEXT = {
  tw: '：美股、美債為 Robert J. Shiller ie_data.xls 乘上央行新臺幣匯率（不避險，股息利息先扣 30% 美國預扣稅）；台股為證交所加權指數與報酬指數；定存為央行一年期存款利率；通膨為主計總處 CPI。',
  us: '（Robert J. Shiller, ie_data.xls）；現金假設實質報酬 0%。',
};

export function footerVM(dataset) {
  const market = marketFor(dataset);
  return {
    disclaimer: '本網站是資訊視覺化課程的研究原型，不構成投資、保險或退休規劃建議。',
    disclaimerMore: '結果是依你輸入的假設算出的模擬，不保證未來報酬；重大決定請諮詢合格專業人士。',
    data: `資料：${dataset.name} ${dataset.firstYear}–${dataset.lastYear}${DATA_TEXT[market.id] ?? ''}`,
    rules: market.taiwanRules
      ? '制度假設：勞保、國保、勞退與健保保費依 2026 年現行規定；生命表為內政部 114 年簡易生命表；老年醫療加成與長照金額是估計值。美國遺產稅、海外所得最低稅負與二代健保補充保費未計入。'
      : null,
    forward: market.forwardSources
      ? '前瞻報酬假設參考 J.P. Morgan 2027 LTCMA 與 Vanguard 2026 展望（台股採長期股票實質共識 5%）。資料出處與公式的白話說明見「5. 方法與來源」分頁。'
      : null,
  };
}
