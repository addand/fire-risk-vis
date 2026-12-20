import {
  INITIAL_INPUTS,
  FORWARD_PRESETS,
  matchingPreset,
  US_BREAKEVEN_INFLATION,
  NTD_CASH,
  TW_STOCK_CONSENSUS,
  marketFor,
  matchingTemplate,
  mixText,
  RISK_PROFILES,
} from '../../application/index.js';

export { EVENT_TYPES, MAX_EVENTS, cleanEvents } from '../../application/inputs.js';

/**
 * What the settings panel offers and how it labels the current choice. The
 * panel (ui) reads these instead of the application's constants, so a change
 * in the model's options reaches the panel through this one module.
 */

/** Labels of the two return assumptions: short (KPI bar) and long (panel, V0). */
export const RETURN_MODE = Object.freeze({
  historical: { short: '照過去50年', long: '照過去 50 年（偏樂觀）' },
  forward: { short: '機構保守預估', long: '機構保守預估（偏保守）' },
});

export const SOURCE_LABELS = Object.freeze({ mc: '區塊拔靴', student: 't 分布', historical: '歷史循環' });

export const RISK_OPTIONS = Object.freeze(
  Object.values(RISK_PROFILES).map((p) => ({ id: p.id, label: p.label, target: p.target, sub: `${Math.round(p.target * 100)}%`, patch: { riskProfile: p.id } })),
);

/** Index of the risk option whose target the inputs use, or −1. */
export const activeRisk = (inp) => RISK_OPTIONS.findIndex((o) => o.target === inp.target);

export const PRESET_OPTIONS = Object.freeze(
  FORWARD_PRESETS.map((p) => ({
    label: p.label,
    sub: `${p.tone}：美股 ${p.patch.fwdUsStockPct}／台股 ${p.patch.fwdStockPct}／美債 ${p.patch.fwdBondPct}`,
    patch: p.patch,
  })),
);

export const activePreset = (inp) => FORWARD_PRESETS.indexOf(matchingPreset(inp));

// the panel offers the landing market's templates (the UI only offers Taiwan)
const market = marketFor(INITIAL_INPUTS.datasetId);
export const TEMPLATE_OPTIONS = Object.freeze(
  market.templates.map((t) => {
    const mix = { datasetId: market.id, ...t.mix };
    return { label: t.label, sub: mixText(mix, '/'), title: `${mixText(mix)}：${t.note}`, patch: t.mix };
  }),
);

export const activeTemplate = (inp) => market.templates.indexOf(matchingTemplate(inp));

export const FORWARD_HELP = Object.freeze({
  preset: `前瞻報酬取自投資機構公布的長期資本市場假設，扣掉${US_BREAKEVEN_INFLATION.label} ${US_BREAKEVEN_INFLATION.value}%（${US_BREAKEVEN_INFLATION.source}，${US_BREAKEVEN_INFLATION.asOf}）換成實質；台股用全球股票長期實質 ${TW_STOCK_CONSENSUS.real}% 共識。`,
  twStock: `${TW_STOCK_CONSENSUS.note}。`,
  cash: `${NTD_CASH.note}。`,
});

/** The closed 「模擬方法與未來報酬估法」 group's summary line. */
export function methodSummary(inp) {
  const src = SOURCE_LABELS[inp.source] ?? inp.source;
  const mode = inp.returnMode === 'forward' ? `${RETURN_MODE.forward.short}（${matchingPreset(inp)?.label ?? '自訂'}）` : RETURN_MODE.historical.long;
  return `${src}・${mode}`;
}

/** The closed 「資產配置與費用」 group's summary line. */
export function portfolioSummary(inp) {
  const t = matchingTemplate(inp);
  return `${t ? `${t.label}：` : ''}${mixText(inp)}，費用 ${inp.feePct}%${inp.taxPct ? `，稅 ${inp.taxPct}%` : ''}`;
}
