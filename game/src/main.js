// Entry point for /game/. Loads market data + game JSON, validates the library, boots the UI.
import './styles.css';
import * as engine from './engine/index.js';
import { ASSUMPTIONS } from './engine/assumptions.js';
import events from '../data/events.json';
import gray from '../data/gray.json';
import codenames from '../data/codenames.json';
import story from '../data/story.json';
import { createApp, renderError } from './ui/app.js';
import { readParams } from './ui/params.js';

async function main() {
  const root = document.getElementById('app');
  const params = readParams();
  if (params.test) window.__game = { ready: false };
  try {
    const url = `${import.meta.env.BASE_URL}data/tw_investor_annual.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`市場資料讀取失敗（${res.status}）：${url}`);
    const marketJson = await res.json();
    const raw = { events, gray, codenames, story };
    const library = engine.loadLibrary(raw);
    const market = engine.prepareMarket(marketJson);
    const app = createApp({
      root,
      engine,
      library,
      market,
      raw,
      params,
      // 測試模式固定 2026，截圖基準不會因為跨年改變
      currentYear: params.test || params.autoplay ? 2026 : new Date().getFullYear(),
      assumptions: ASSUMPTIONS ?? engine.ASSUMPTIONS,
      baseUrl: import.meta.env.BASE_URL,
    });
    if (params.test) window.__game = app.api;
    app.boot();
  } catch (err) {
    console.error(err);
    renderError(root, err);
    if (params.test) window.__game = { ready: false, error: String(err?.message || err) };
  }
}

main();
