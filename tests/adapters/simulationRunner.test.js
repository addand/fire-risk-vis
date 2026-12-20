import { describe, it, expect, vi, afterEach } from 'vitest';
import { createWorkerRunner } from '../../src/adapters/simulationRunner.js';

// The use cases themselves are tested elsewhere; here only where they run matters.
vi.mock('../../src/application/index.js', () => ({
  analysePlan: (dataset, inputs) => ({ ran: 'inline', kind: 'main', x: inputs.x }),
  explorePlan: () => ({ ran: 'inline', kind: 'explore' }),
}));

const dataset = { id: 'tw', years: [] };
const tick = () => new Promise((r) => setTimeout(r, 0));

/** A fake Worker: `mode` decides how it behaves after postMessage. */
function installWorker(mode) {
  const created = [];
  globalThis.Worker = class {
    constructor() {
      created.push(this);
      this.answered = 0;
    }
    postMessage(msg) {
      setTimeout(() => {
        if (mode === 'never-loads') return this.onerror?.({ message: 'failed to load module' });
        if (mode === 'crashes-second' && this.answered === 1) return this.onerror?.({ message: 'crash' });
        this.answered++;
        this.onmessage?.({ data: { id: msg.id, ok: true, payload: { ran: 'worker', x: msg.inputs.x } } });
      }, 0);
    }
    terminate() {}
  };
  return created;
}

afterEach(() => {
  delete globalThis.Worker;
});

describe('worker runner', () => {
  it('runs in the worker when it works', async () => {
    installWorker('ok');
    const r = createWorkerRunner();
    expect(await r.run('main', dataset, { x: 1 })).toEqual({ ran: 'worker', x: 1 });
  });

  it('a module worker that fails to load falls back to inline for good (no new worker per change)', async () => {
    const created = installWorker('never-loads');
    const r = createWorkerRunner();
    // the run that was waiting when the load failed is rerun inline, not lost
    expect(await r.run('main', dataset, { x: 1 })).toEqual({ ran: 'inline', kind: 'main', x: 1 });
    expect(await r.run('main', dataset, { x: 2 })).toEqual({ ran: 'inline', kind: 'main', x: 2 });
    await tick();
    expect(created).toHaveLength(1);
  });

  it('a crash after the worker has answered fails that run and starts a fresh worker next time', async () => {
    const created = installWorker('crashes-second');
    const r = createWorkerRunner();
    expect(await r.run('main', dataset, { x: 1 })).toEqual({ ran: 'worker', x: 1 });
    await expect(r.run('main', dataset, { x: 2 })).rejects.toMatchObject({ message: 'crash' });
    expect(await r.run('main', dataset, { x: 3 })).toEqual({ ran: 'worker', x: 3 });
    expect(created).toHaveLength(2);
  });
});
