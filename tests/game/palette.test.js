// 配色分三層（Alex 2026-12-30）：焦點色只給「你」；財富、健康、幸福降飽和、亮度拉齊，健康不用綠色；
// 市場紅漲綠跌加 ▲▼；100 格只上色你的結局和最多的 3 種，其餘灰色「其他」。
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { deltaE, cvdDeltaE, lightness, contrast, worstPair, hue } from '../../game/tools/color-check.js';
import { YOU_COLOR, CATEGORY_COLORS, OTHER_COLOR, endingPalette } from '../../game/src/ui/shared/palette.js';
import { ENDING_TYPES } from '../../game/src/ui/shared/format.js';

const css = fs.readFileSync(new URL('../../game/src/styles.css', import.meta.url), 'utf8');
const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const token = (name) => {
  const m = root.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`--${name} missing in :root`);
  return m[1].toLowerCase();
};

describe('三層配色', () => {
  it('圖表用的分類色和 CSS :root 是同一份', () => {
    expect(token('you')).toBe(YOU_COLOR);
    CATEGORY_COLORS.forEach((c, i) => expect(token(`cat-${i + 1}`)).toBe(c));
    expect(token('cat-other')).toBe(OTHER_COLOR);
  });

  it('健康不再用綠色：跟「跌」的綠色一般視覺也分得出來', () => {
    expect(token('health')).not.toBe(token('mkt-down'));
    expect(deltaE(token('health'), token('mkt-down'))).toBeGreaterThanOrEqual(15);
    for (const k of ['wealth', 'health', 'happiness']) {
      for (const m of ['mkt-up', 'mkt-down', 'you']) expect(token(k), `${k} vs ${m}`).not.toBe(token(m));
    }
  });

  it('財富、健康、幸福三色：一般視覺分得出來、色盲下也有一定差距（條旁邊一律有字）、灰階亮度拉齊', () => {
    const trio = ['wealth', 'health', 'happiness'].map(token);
    expect(worstPair(trio, (a, b) => deltaE(a, b)).value).toBeGreaterThanOrEqual(15);
    expect(worstPair(trio, cvdDeltaE).value).toBeGreaterThanOrEqual(6);
    const ls = trio.map(lightness);
    expect(Math.max(...ls) - Math.min(...ls)).toBeLessThanOrEqual(0.05);
  });

  it('100 格的四個分類色：兩兩一般視覺 ≥ 15、色盲 ≥ 8', () => {
    expect(worstPair(CATEGORY_COLORS, (a, b) => deltaE(a, b)).value).toBeGreaterThanOrEqual(15);
    expect(worstPair(CATEGORY_COLORS, cvdDeltaE).value).toBeGreaterThanOrEqual(8);
    for (const c of CATEGORY_COLORS) expect(deltaE(c, OTHER_COLOR)).toBeGreaterThanOrEqual(15);
  });

  it('結局色不跟財富、健康、幸福和焦點紅撞色（Alex：紫色的結局看起來像幸福）', () => {
    const hd = (a, b) => { const d = Math.abs(hue(a) - hue(b)) % 360; return Math.min(d, 360 - d); };
    for (const c of [...CATEGORY_COLORS, OTHER_COLOR]) {
      for (const k of ['wealth', 'health', 'happiness', 'you']) {
        const t = token(k);
        expect(deltaE(c, t), `${c} vs ${k}`).toBeGreaterThanOrEqual(15);
        // 同一個色系（色相差不到 20 度）時，亮度要差 0.2 以上，一眼看得出不是同一個顏色
        if (hd(c, t) < 20) expect(Math.abs(lightness(c) - lightness(t)), `${c} vs ${k} 同色系`).toBeGreaterThanOrEqual(0.2);
      }
    }
  });

  it('淺底上的字色對比都 ≥ 4.5', () => {
    for (const k of ['wealth', 'health', 'happiness', 'mkt-up', 'mkt-down']) {
      expect(contrast(token(`${k}-ink`), token(`${k}-bg`)), k).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(token('slate'), '#ffffff')).toBeGreaterThanOrEqual(7);
  });

  it('市場紅綠在色盲下很接近，所以每個漲跌的地方都有 ▲▼', () => {
    expect(cvdDeltaE(token('mkt-up'), token('mkt-down'))).toBeLessThan(8); // 提醒：只靠顏色不夠
    const up = css.slice(0, css.indexOf('content: "▲"'));
    const down = css.slice(0, css.indexOf('content: "▼"'));
    const upRule = up.slice(up.lastIndexOf('}') + 1);
    const downRule = down.slice(down.lastIndexOf('}') + 1);
    for (const sel of ['.fx-money-up', '.asset-float.up', '.settle-total.up', '.settle-split .up', '.sc-asset.dir-up .sc-asset-ret', '.sc-line.dir-up', '.sc-change.dir-up', '.sc-portfolio.dir-up']) {
      expect(upRule, sel).toContain(sel);
      expect(downRule, sel.replace('up', 'down')).toContain(sel.replace(/up/g, 'down').replace('.settle-split .down', '.settle-split .down'));
    }
  });

  it('焦點色只用在「你」：揭曉圖的線、你那一格、散點圖你那一點', () => {
    const uses = css.split('\n').filter((l) => l.includes('var(--you)')).map((l) => l.trim().split(' {')[0]);
    expect(uses.sort()).toEqual(['.mark-death', '.own-line', '.pt.mine', '.sq.mine'].sort());
  });

  it('桑基圖中間的節點是深灰，不是純黑', () => {
    expect(css).toMatch(/\.sk-node \{ fill: var\(--slate\); \}/);
    expect(token('slate')).not.toBe(token('ink'));
  });

  it('股票配置條不再用紅色（紅色是漲）', () => {
    expect(css).not.toMatch(/\.(sc-)?mix-stock \{ background: #/);
    expect(deltaE(token('stock'), token('mkt-up'))).toBeGreaterThanOrEqual(15);
  });
});

describe('100 格：只上色你的結局和最多的 3 種', () => {
  const types = [
    ...Array(30).fill('rich_quiet'), ...Array(20).fill('full'), ...Array(15).fill('kept_money'),
    ...Array(12).fill('laughing'), ...Array(10).fill('memories'), ...Array(8).fill('long_road'), ...Array(5).fill('impermanence'),
  ];

  it('你的結局用第 1 色，其餘照人數用第 2～4 色，剩下的歸灰色', () => {
    const pal = endingPalette(types, 'memories');
    expect(pal.colored).toEqual(['memories', 'rich_quiet', 'full', 'kept_money']);
    expect(pal.colorOf('memories')).toBe(CATEGORY_COLORS[0]);
    expect(pal.colorOf('rich_quiet')).toBe(CATEGORY_COLORS[1]);
    expect(pal.colorOf('kept_money')).toBe(CATEGORY_COLORS[3]);
    for (const t of ['laughing', 'long_road', 'impermanence', 'poor_happy']) expect(pal.colorOf(t)).toBe(OTHER_COLOR);
    expect(pal.otherCount).toBe(25);
    expect(new Set(types.map(pal.colorOf)).size).toBe(5);
  });

  it('你的結局本來就是最多的，就再多上色 3 種', () => {
    const pal = endingPalette(types, 'rich_quiet');
    expect(pal.colored).toEqual(['rich_quiet', 'full', 'kept_money', 'laughing']);
  });

  it('不管哪一種結局，最多 4 色＋灰', () => {
    for (const my of ENDING_TYPES) {
      const pal = endingPalette([...types, my], my);
      expect(pal.colored.length).toBeLessThanOrEqual(4);
      expect(pal.colored[0]).toBe(my);
    }
  });
});
