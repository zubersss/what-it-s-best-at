// A few identical workers; each runs one job at a time. The caller decides what to run
// next (it re-prioritises every frame), so there is no queue in here to go stale; only runQueued
// puts a job behind a running one (a short job that must not wait for a worker to be free).
export class WorkerPool {
  constructor(count, initMessage) {
    this.workers = [];
    this.pending = new Map();
    this.nextId = 1;
    this.ready = Promise.all(Array.from({ length: count }, () => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./chunkWorker.js', import.meta.url), { type: 'module' });
      const slot = { w, jobs: 0 };
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'ready') { resolve(); return; }
        const p = this.pending.get(m.id);
        if (!p) { if (m.type === 'error') console.error(m.message); return; }
        this.pending.delete(m.id);
        slot.jobs = Math.max(0, slot.jobs - 1);
        if (m.type === 'error') p.reject(new Error(m.message)); else p.resolve(m);
      };
      w.onerror = (e) => reject(new Error('terrain worker failed: ' + e.message));
      w.postMessage(initMessage);
      this.workers.push(slot);
    })));
  }

  // Loads another world into every worker. Replies to jobs of the old world still arrive
  // (the caller ignores them); new jobs queue behind the init message in each worker.
  reinit(initMessage) { for (const s of this.workers) s.w.postMessage(initMessage); }

  // A message for every worker that wants no reply (it waits its turn behind a running job).
  tell(make) { for (const s of this.workers) { const [message, transfer] = make(); s.w.postMessage(message, transfer || []); } }

  get idle() { let n = 0; for (const s of this.workers) if (!s.jobs) n++; return n; }
  get busy() { return this.workers.length - this.idle; }

  // Returns a promise for the worker's reply, or null when every worker is busy.
  run(message, transfer = []) {
    const slot = this.workers.find((s) => !s.jobs);
    return slot ? this._post(slot, message, transfer) : null;
  }

  // The same, never null: with every worker busy the job waits behind the one running in the worker
  // with the fewest jobs (a deformation's water, asked by the powers: terrain.js resolveAsync). That
  // worker counts as busy until both are done, so nothing else is put behind them.
  runQueued(message, transfer = []) {
    let slot = null;
    for (const s of this.workers) if (!slot || s.jobs < slot.jobs) slot = s;
    return slot ? this._post(slot, message, transfer) : null;
  }

  _post(slot, message, transfer) {
    slot.jobs++;
    const id = this.nextId++;
    message.id = id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      slot.w.postMessage(message, transfer);
    });
  }
}
