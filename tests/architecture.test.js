// 架構規則（2026-12-30 重構）：誰可以引用誰。違反時列出檔案和那一行，新程式照這張表放。
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

/** 每個檔案引用了哪些檔案（解析成 repo 相對路徑；#domain/* 照 package.json imports）。 */
function importsOf(file) {
  const src = fs.readFileSync(file, 'utf8');
  const out = [];
  const rx = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = rx.exec(src))) {
    const spec = m[1] || m[2];
    if (spec.startsWith('.')) out.push({ spec, target: rel(path.resolve(path.dirname(file), spec)) });
    else if (spec.startsWith('#domain/')) out.push({ spec, target: `src/domain/${spec.slice('#domain/'.length)}` });
    else out.push({ spec, target: null });
  }
  return out;
}

const ENGINE = path.join(ROOT, 'game/src/engine');
const GAME_UI = path.join(ROOT, 'game/src/ui');
const ENGINE_LAYERS = ['config', 'core', 'content', 'rules', 'game', 'sim'];
const layerOf = (r) => {
  const m = r.match(/^game\/src\/engine\/([^/]+)\//);
  return m ? ENGINE_LAYERS.indexOf(m[1]) : -1;
};

describe('遊戲引擎：純計算、分層', () => {
  const files = walk(ENGINE);

  it('每個引擎檔案都在六層之一（index.js 除外）', () => {
    for (const f of files) {
      const r = rel(f);
      if (r === 'game/src/engine/index.js') continue;
      expect(layerOf(r), r).toBeGreaterThanOrEqual(0);
    }
  });

  it('只往下引用：config ← core ← content ← rules ← game ← sim', () => {
    const bad = [];
    for (const f of files) {
      const me = layerOf(rel(f));
      if (me < 0) continue;
      for (const { spec, target } of importsOf(f)) {
        if (!target || !target.startsWith('game/src/engine/')) continue;
        if (target === 'game/src/engine/index.js') bad.push(`${rel(f)} 不要引用 index.js：${spec}`);
        else if (layerOf(target) > me) bad.push(`${rel(f)}（${ENGINE_LAYERS[me]}）引用了上層 ${target}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('不碰畫面、不讀檔、不用時間和 Math.random（同一個種子永遠同一局）', () => {
    const bad = [];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const [re, why] of [
        [/\bdocument\b|\bwindow\b|\blocalStorage\b/, 'DOM'],
        [/\bMath\.random\b/, 'Math.random'],
        [/\bDate\.now\b|\bnew Date\b|\bperformance\.now\b/, '時間'],
        [/\bfetch\(|from ['"]node:/, '讀檔或網路'],
      ]) if (re.test(src)) bad.push(`${rel(f)}：${why}`);
      for (const { spec, target } of importsOf(f)) {
        if (target === null) bad.push(`${rel(f)} 引用了套件 ${spec}`);
        else if (!target.startsWith('game/src/engine/') && !target.startsWith('src/domain/')) bad.push(`${rel(f)} 引用了引擎外的 ${target}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('遊戲畫面：不直接用引擎內部', () => {
  it('ui/ 底下不引用引擎（引擎由 main.js 注入）；main.js 只引用 engine/index.js', () => {
    const bad = [];
    for (const f of walk(GAME_UI)) {
      for (const { target } of importsOf(f)) if (target && target.startsWith('game/src/engine/')) bad.push(`${rel(f)} → ${target}`);
    }
    for (const { target } of importsOf(path.join(ROOT, 'game/src/main.js'))) {
      if (target && target.startsWith('game/src/engine/') && target !== 'game/src/engine/index.js') bad.push(`main.js → ${target}`);
    }
    expect(bad).toEqual([]);
  });

  it('shared/ 是最底層：不引用 pages、components、charts、app', () => {
    const bad = [];
    for (const f of walk(path.join(GAME_UI, 'shared'))) {
      for (const { target } of importsOf(f)) if (target && /^game\/src\/ui\/(pages|components|charts|app)\//.test(target)) bad.push(`${rel(f)} → ${target}`);
    }
    expect(bad).toEqual([]);
  });

  it('components 和 charts 不引用 pages 和 app', () => {
    const bad = [];
    for (const dir of ['components', 'charts']) {
      for (const f of walk(path.join(GAME_UI, dir))) {
        for (const { target } of importsOf(f)) if (target && /^game\/src\/ui\/(pages|app)\//.test(target)) bad.push(`${rel(f)} → ${target}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('退休風險儀表板（src/）：domain ← application ← adapters ← ui', () => {
  const ORDER = ['domain', 'application', 'adapters', 'ui'];
  const layer = (r) => {
    const m = r.match(/^src\/([^/]+)\//);
    return m ? ORDER.indexOf(m[1]) : -1;
  };
  it('只往下引用；domain 是純計算，也不引用遊戲', () => {
    const bad = [];
    for (const f of walk(path.join(ROOT, 'src'))) {
      const me = layer(rel(f));
      if (me < 0) continue;
      for (const { target } of importsOf(f)) {
        if (!target) continue;
        if (target.startsWith('game/')) bad.push(`${rel(f)} → ${target}`);
        const t = layer(target);
        if (t > me) bad.push(`${rel(f)}（${ORDER[me]}）→ ${target}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
