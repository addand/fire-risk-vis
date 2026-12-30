/**
 * 退休人生模擬器：命令列批次模擬（測試組）。邏輯在 game/tools/simulation.js。
 *
 *   node game/sim.js --seed 42 --bot frugal --runs 1000 [--json out.json] [--inputs random|default]
 *   node game/sim.js --bot all --runs 1000 --json sim-report.json     # random、frugal、enjoy 三個機器人
 *   node game/sim.js --seed 1234 --bot random --runs 1 --verbose      # 重現一局（印出完整狀態）
 *   node game/sim.js --replay record.json                             # 依選擇紀錄重播一局並檢查
 *
 * 不開瀏覽器，直接用 game/src/engine/index.js 的引擎 API。讀 game/data/*.json 和
 * public/data/tw_investor_annual.json。印出 JSON 報告；任何不變量失敗時 exit code 1，
 * 報告的 errors 帶種子、inputs 和選擇紀錄，可以直接重現。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadAll, playGame, runBatch, dominance, replayRecord, recordBot, readJson, MAIN_BOTS } from './tools/simulation.js';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const a = { seed: 42, bot: 'random', runs: 100, inputs: 'random', json: null, verbose: false, replay: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === '--seed') a.seed = Number(v());
    else if (k === '--bot') a.bot = v();
    else if (k === '--runs') a.runs = Number(v());
    else if (k === '--inputs') a.inputs = v();
    else if (k === '--json') a.json = v();
    else if (k === '--replay') a.replay = v();
    else if (k === '--verbose') a.verbose = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (!Number.isInteger(a.seed) || a.seed < 0) throw new Error('--seed must be a non-negative integer');
  if (!Number.isInteger(a.runs) || a.runs < 1) throw new Error('--runs must be a positive integer');
  if (!['random', 'default'].includes(a.inputs)) throw new Error('--inputs must be random or default');
  return a;
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(String(e.message)); process.exit(2); }
  if (args.help) {
    console.log('usage: node game/sim.js [--seed 42] [--bot random|frugal|enjoy|neutral|all] [--runs 1000] [--inputs random|default] [--json out.json] [--verbose] [--replay record.json]');
    return;
  }
  const ctx = await loadAll();
  const known = Object.keys(ctx.engine.BOTS || {});
  if (args.bot !== 'all' && !known.includes(args.bot)) { console.error(`unknown bot ${args.bot}; known: ${known.join(', ')}, all`); process.exit(2); }

  if (args.replay) {
    const record = readJson(args.replay);
    const state = replayRecord(ctx, record);
    const res = playGame({ ...ctx, seed: record.seed, inputs: record.inputs, bot: recordBot(record) });
    const same = JSON.stringify(res.state) === JSON.stringify(state);
    const out = { replayed: true, seed: record.seed, ending: state.ending, deathAge: state.fate?.deathAge, sameAsStepwise: same, errors: res.errors };
    console.log(JSON.stringify(args.verbose ? { ...out, state } : out, null, 2));
    process.exit(res.errors.length || !same ? 1 : 0);
  }

  const bots = args.bot === 'all' ? MAIN_BOTS : [args.bot];
  const reports = bots.map((bot) => runBatch(ctx, { seed: args.seed, bot, runs: args.runs, inputsMode: args.inputs, keepGames: args.verbose && args.runs === 1 }));
  const out = reports.length === 1 ? { ...reports[0] } : { seed: args.seed, runs: args.runs, inputsMode: args.inputs, bots: reports, dominatingBots: dominance(reports) };
  if (reports.length > 1 && out.dominatingBots.length) out.warnings = [`bot(s) ${out.dominatingBots.join(', ')} beat every other bot on all three averages`];
  if (args.verbose && args.runs === 1) out.games = reports.flatMap((r) => r.games);
  const text = JSON.stringify(out, null, 2);
  if (args.json) {
    fs.mkdirSync(path.dirname(path.resolve(args.json)), { recursive: true });
    fs.writeFileSync(args.json, text);
  }
  // 終端只印摘要（eventFires 太長時寫進 --json）
  const summary = (r) => ({ ...r, eventFires: args.json ? `(see ${args.json})` : r.eventFires });
  console.log(JSON.stringify(reports.length === 1 ? summary(out) : { ...out, bots: out.bots.map(summary) }, null, 2));
  const failed = reports.some((r) => r.errorCount > 0);
  if (failed) {
    for (const r of reports) for (const e of r.errors.slice(0, 5)) {
      console.error(`\n✗ bot=${e.bot} seed=${e.seed}\n  ${e.message.replace(/\n/g, '\n  ')}\n  inputs=${JSON.stringify(e.inputs)}\n  record=${JSON.stringify(e.record)}`);
    }
    console.error('\n重現：把 record 存成 record.json 後跑 node game/sim.js --replay record.json --verbose');
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
}
