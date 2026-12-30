// @vitest-environment happy-dom
/**
 * 年底結算畫面和「明年見真章」的揭曉（Alex 2026-12-30）。
 * - 引擎每年的明細：年初 + 各項 = 年底，一分不差。
 * - 揭曉：漲跌幅、差多少萬都等於引擎當年的數字；和沒改配置比多了就是賭對。
 * - 畫面：1×、2× 停下來等按「進入 N+1 歲」，點卡片只跳過動畫；4× 以上跳過，揭曉照樣寫進紀錄。
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../../game/src/engine/index.js';
import events from '../../game/data/events.json';
import gray from '../../game/data/gray.json';
import codenames from '../../game/data/codenames.json';
import story from '../../game/data/story.json';
import { createApp } from '../../game/src/ui/app/app.js';
import { settleCardInfo } from '../../game/src/ui/app/settle.js';
import { settleCard } from '../../game/src/ui/components/settleCard.js';
import { revealBlock } from '../../game/src/ui/components/dice.js';

const ROOT = path.resolve(__dirname, '..', '..');
const RAW = { events, gray, codenames, story };
const LIB = E.loadLibrary(RAW);
const MARKET = E.prepareMarket(JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/tw_investor_annual.json'), 'utf8')));
const byYear = new Map(MARKET.map((m) => [m.year, m]));
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const PORTFOLIO_OPTIONS = new Set(['market_crash.deposit', 'market_boom.allin', 'market_boom.profit']);

/** 機器人：遇到股市事件一定選換股比的那個，好讓揭曉出現。 */
function revealBot(s, p) {
  const o = p.options.find((x) => !x.disabled && PORTFOLIO_OPTIONS.has(`${p.eventId}.${x.id}`));
  return o ? o.id : E.BOTS.random(s, p);
}
const games = [];
for (let seed = 1; seed <= 300; seed++) {
  games.push(E.runToEnd(E.createGame({ inputs: E.randomInputs(seed, 2026), seed, library: LIB, market: MARKET }), seed % 2 ? revealBot : 'enjoy'));
}
const sumLedger = (L) => L.start + L.market + L.income + L.borrowed + L.spending + L.carried + L.repaid + L.eventIn + L.eventOut;

describe('每年的明細（年底結算畫面用）', () => {
  it('年初 + 市場 + 收入 + 借款 − 生活 − 尾款 − 還家人 + 事件進帳 − 事件花費 = 年底，一分不差', () => {
    let years = 0;
    for (const s of games) {
      for (const h of s.history) {
        years++;
        expect(h.ledger.end, `seed ${s.seed} age ${h.age}`).toBe(h.assets);
        expect(Math.abs(sumLedger(h.ledger) - h.ledger.end), `seed ${s.seed} age ${h.age}`).toBeLessThan(1e-6);
        expect(h.ledger.market).toBe(h.marketGain);
        expect(h.ledger.spending).toBeLessThanOrEqual(0);
        expect(h.ledger.eventOut).toBeLessThanOrEqual(0);
        expect(h.ledger.eventIn).toBeGreaterThanOrEqual(0);
      }
    }
    expect(years).toBeGreaterThan(5000);
  });

  it('組合報酬 = 股票、債券、定存的實質報酬照比例加起來', () => {
    for (const s of games.slice(0, 40)) {
      for (const h of s.history) {
        const { stock, bond, cash } = h.shares;
        const mix = stock * h.returns.stock + bond * h.returns.bond + (cash || 0) * h.returns.cash;
        expect(Math.abs(mix - h.returns.portfolio)).toBeLessThan(1e-9);
        expect(h.returns.portfolio).toBe(h.realReturn);
      }
    }
  });

  it('結算畫面的列加起來等於年底，花費 = 生活 + 事件', () => {
    for (const s of games.slice(0, 60)) {
      for (const h of s.history) {
        const info = settleCardInfo(h, {});
        const rows = info.rows.reduce((a, r) => a + r.value, 0);
        expect(Math.abs(info.start + rows - info.end), `seed ${s.seed} age ${h.age}`).toBeLessThan(1e-6);
        expect(Math.abs(info.spent - info.living - info.eventSpent)).toBeLessThan(1e-9);
        expect(info.nextAge).toBe(h.age + 1);
      }
    }
  });
});

describe('「明年見真章」的揭曉', () => {
  const reveals = [];
  for (const s of games) for (const h of s.history) if (h.reveal) reveals.push({ s, h, rv: h.reveal });

  it('有揭曉：股市大跌砍股票、AI 狂潮加碼或獲利了結，隔年都會開獎', () => {
    expect(reveals.length).toBeGreaterThan(20);
    const kinds = new Set(reveals.map((x) => `${x.rv.eventId}.${x.rv.optionId}`));
    for (const k of kinds) expect(PORTFOLIO_OPTIONS.has(k)).toBe(true);
    expect(kinds.size).toBeGreaterThanOrEqual(2);
  });

  it('漲跌幅和金額等於引擎當年的數字；和沒改配置比多了就是賭對', () => {
    for (const { s, h, rv } of reveals) {
      const tag = `seed ${s.seed} age ${h.age}`;
      const my = byYear.get(h.marketYear);
      expect(rv.yearIndex, tag).toBe(h.yearIndex);
      expect(rv.pct, tag).toBe(Math.round(h.stockReturn * 100));
      // 照新配置的報酬就是引擎今年用的報酬；照原本配置的報酬用同一年的市場重算
      expect(Math.abs(rv.rTo - h.realReturn), tag).toBeLessThan(1e-12);
      expect(Math.abs(rv.rFrom - E.realReturn(my, rv.from.stockShare, rv.from.bondShare, rv.from.cashShare)), tag).toBeLessThan(1e-12);
      // 投資報酬算在付完支出後的錢上：市場損益 = 那筆錢 × 今年報酬
      expect(Math.abs(h.marketGain - rv.base * rv.rTo), tag).toBeLessThan(1e-6);
      expect(Math.abs(rv.delta - rv.base * (rv.rTo - rv.rFrom)), tag).toBeLessThan(1e-9);
      expect(rv.good, tag).toBe(rv.delta >= 0);
      // 決定是在前一年做的
      expect(rv.age, tag).toBe(h.age - 1);
      // 文字寫出今年股市和差多少萬
      const pctText = `${rv.pct > 0 ? '+' : rv.pct < 0 ? '−' : ''}${Math.abs(rv.pct)}%`;
      expect(rv.text, tag).toContain(pctText);
      const abs = Math.abs(rv.delta);
      expect(rv.text, tag).toContain(abs < 1 ? '不到 1 萬' : `${abs >= 10 ? Math.round(abs) : Math.round(abs * 10) / 10} 萬`);
      expect(rv.text, tag).toContain(`${rv.age} 歲`);
      const copy = LIB.byId[rv.eventId].options.find((o) => o.id === rv.optionId).reveal[rv.good ? 'good' : 'bad'];
      expect(rv.title, tag).toBe(copy.title);
      // 紀錄裡也有這一筆
      expect(s.log.some((e) => e.marker === 'reveal' && e.yearIndex === h.yearIndex && e.text.includes(rv.text)), tag).toBe(true);
    }
  });

  it('賭對、賭輸都會出現', () => {
    expect(reveals.some((x) => x.rv.good)).toBe(true);
    expect(reveals.some((x) => !x.rv.good)).toBe(true);
  });

  it('沒有另一半的人，揭曉文字不提另一半；沒有兒女的人不提孩子', () => {
    for (const { s, rv } of reveals) {
      if (!s.family.partner) expect(rv.text).not.toMatch(/另一半|伴侶|老伴/);
      if (!s.family.kids) expect(rv.text).not.toMatch(/孩子|兒女|孫/);
    }
  });

  it('揭曉卡：標題、故事、和沒改配置比的金額', () => {
    const rv = reveals[0].rv;
    const el = revealBlock(rv, { animate: false });
    expect(el.querySelector('[data-testid="reveal-headline"]').textContent).toBe(rv.title);
    expect(el.querySelector('[data-testid="reveal-words"]').textContent).toBe(rv.text);
    expect(el.querySelector('[data-testid="reveal-money"]').textContent).toBe(`💰 ${rv.delta >= 0 ? '+' : '−'}${rv.nText} 萬（跟沒改配置比）`);
    expect(el.dataset.tone).toBe(rv.good ? 'good' : 'bad');
  });

  it('結算畫面上有揭曉那一年，揭曉卡放在結算畫面裡', () => {
    const { h } = reveals[0];
    const el = settleCard(settleCardInfo(h, {}), { onNext: () => {}, animate: false });
    expect(el.querySelector('[data-testid="reveal-block"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="btn-settle-next"]').textContent).toBe(`進入 ${h.age + 1} 歲 →`);
  });
});

/** 掛整個畫面（測試模式、不用機器人），一直按下一年；遇到股市事件選換股比。 */
function mount(speed) {
  document.body.innerHTML = '<main id="app"></main>';
  const params = { seed: 3, seedGiven: true, entry: 'random', entryExplicit: true, speed, autoplay: null, test: true };
  const app = createApp({ root: document.getElementById('app'), engine: E, library: LIB, market: MARKET, raw: RAW, params, currentYear: 2026, assumptions: E.ASSUMPTIONS, baseUrl: '/' });
  app.boot();
  q('btn-start').click();
  return app;
}
function step(app, onCard) {
  const s = app.api.getState();
  if (s.phase === 'decision' && q('decision-dialog')) {
    const opts = [...document.querySelectorAll('[data-testid="decision-option"]:not([disabled])')];
    const pick = opts.find((b) => PORTFOLIO_OPTIONS.has(`${s.pending.eventId}.${b.dataset.optionId}`)) || opts[0];
    pick.click();
    q('btn-continue')?.click();
  } else if (q('settle-card')) onCard();
  else q('btn-next-year')?.click();
}

describe('結算畫面什麼時候停下來（Alex 2026-12-30：4 倍速以上跳過，其他停下來）', () => {
  for (const speed of [1, 2]) {
    it(`${speed}×：每一年都停下來等按「進入 N+1 歲」，按了才進下一年`, () => {
      const app = mount(speed);
      let cards = 0;
      for (let i = 0; i < 3000 && document.body.dataset.phase === 'year'; i++) {
        step(app, () => {
          cards++;
          const before = app.api.getState();
          const yi = Number(q('settle-card').dataset.yearIndex);
          expect(yi).toBe(before.history.at(-1).yearIndex);
          expect(q('btn-next-year').disabled).toBe(true);
          q('btn-next-year').click();
          q('settle-card').click(); // 點卡片：跳到結果，不往下
          expect(q('settle-card')).toBeTruthy();
          expect(app.api.getState().yearIndex).toBe(before.yearIndex);
          q('btn-settle-next').click();
          expect(q('settle-card')).toBeNull();
        });
      }
      expect(document.body.dataset.phase).toBe('ending');
      // 每過完一年都看過一次結算畫面
      expect(cards).toBe(app.api.getState().history.length);
    });
  }

  it('4×：不出結算畫面，揭曉照樣寫進紀錄', () => {
    const app = mount(4);
    for (let i = 0; i < 3000 && document.body.dataset.phase === 'year'; i++) {
      expect(q('settle-card')).toBeNull();
      step(app, () => {
        throw new Error('settle card at 4×');
      });
    }
    expect(document.body.dataset.phase).toBe('ending');
    const s = app.api.getState();
    const withReveal = s.history.filter((h) => h.reveal);
    for (const h of withReveal) expect(s.log.some((e) => e.marker === 'reveal' && e.yearIndex === h.yearIndex)).toBe(true);
  });
});
