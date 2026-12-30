// Talks UCI to a Stockfish worker and returns the same shape as ChessEngine.analyse().
(function (root) {
  'use strict';
  const { Position } = typeof require === 'function' ? require('./engine.js') : root.ChessEngine;

  // One "info" line -> { multipv, depth, cp, mate, pv }, or null if it is not a usable result.
  function parseInfo(line) {
    if (!/^info /.test(line) || /\b(lowerbound|upperbound)\b/.test(line)) return null;
    const num = (re) => { const m = line.match(re); return m ? +m[1] : null; };
    const pv = line.match(/ pv (.+)$/);
    const cp = num(/ score cp (-?\d+)/), mate = num(/ score mate (-?\d+)/);
    if (!pv || (cp === null && mate === null)) return null;
    return { multipv: num(/ multipv (\d+)/) || 1, depth: num(/ depth (\d+)/) || 0, cp, mate, pv: pv[1].trim().split(/\s+/) };
  }

  // Lines from the deepest finished depth. A search stopped halfway mixes depths, and the same move can then
  // show up twice, so a depth only counts if it has as many different moves as the fullest one.
  function lastFullSet(infos) {
    const depths = new Map();
    for (const i of infos) {
      if (!depths.has(i.depth)) depths.set(i.depth, new Map());
      depths.get(i.depth).set(i.multipv, i);
    }
    const sets = [...depths.values()].map((d) => [...d.values()].sort((a, b) => a.multipv - b.multipv));
    const size = (set) => new Set(set.map((i) => i.pv[0])).size;
    const full = Math.max(0, ...sets.map(size));
    return sets.filter((set) => size(set) === full).sort((a, b) => b[0].depth - a[0].depth)[0] || [];
  }

  class StockfishEngine {
    // makeWorker() returns a Worker-like object: postMessage, terminate, onmessage, onerror.
    constructor(makeWorker, opts) {
      this.makeWorker = makeWorker;
      this.loadMs = (opts && opts.loadMs) || 10000;
      this.graceMs = (opts && opts.graceMs) || 3000;
      this.worker = null; this.ready = null; this.waiter = null; this.queue = Promise.resolve();
    }
    // Drop the worker; the next analyse() starts a fresh one.
    reset(err) {
      if (this.worker) this.worker.terminate();
      this.worker = this.ready = null;
      const w = this.waiter; this.waiter = null;
      if (w) { clearTimeout(w.timer); w.reject(err || new Error('Stockfish was stopped')); }
    }
    // Send commands and collect output lines until one matches `until`.
    talk(commands, until, ms) {
      return new Promise((resolve, reject) => {
        const lines = [];
        const timer = setTimeout(() => this.reset(new Error('Stockfish did not answer')), ms);
        this.waiter = { timer, reject, onLine: (line) => {
          lines.push(line);
          if (until.test(line)) { clearTimeout(timer); this.waiter = null; resolve(lines); }
        } };
        for (const c of commands) this.worker.postMessage(c);
      });
    }
    start() {
      if (this.ready) return this.ready;
      const w = this.worker = this.makeWorker();
      w.onmessage = (e) => { for (const l of String(e.data).split('\n')) if (this.worker === w && this.waiter) this.waiter.onLine(l.trim()); };
      w.onerror = (e) => { if (this.worker === w) this.reset(new Error((e && e.message) || 'Stockfish failed to load')); };
      this.ready = this.talk(['uci'], /^uciok/, this.loadMs);
      return this.ready;
    }
    analyse(fen, opts) {
      const run = () => this.search(fen, opts || {});
      const p = this.queue.then(run, run); // one search at a time
      this.queue = p.catch(() => {});
      return p;
    }
    async search(fen, { lines = 3, timeMs = 1500 }) {
      const pos = new Position(fen), legal = pos.legal();
      const out = { fen, legalCount: legal.length, inCheck: pos.inCheck(pos.side), moves: [] };
      if (!legal.length) return out;
      if (pos.inCheck(-pos.side)) throw new Error('The side that just moved is in check'); // Stockfish may crash on illegal positions
      await this.start();
      const text = await this.talk(
        [`setoption name MultiPV value ${Math.min(lines, legal.length)}`, `position fen ${fen}`, `go movetime ${timeMs}`],
        /^bestmove /, timeMs + this.graceMs);
      const best = lastFullSet(text.map(parseInfo).filter(Boolean));
      const seen = new Set();
      for (const i of best) {
        const uci = i.pv[0], m = legal.find((x) => pos.uci(x) === uci);
        if (m === undefined || seen.has(uci)) continue;
        seen.add(uci);
        out.moves.push({ uci, san: pos.san(m, legal), from: uci.slice(0, 2), to: uci.slice(2, 4), cp: i.mate === null ? i.cp : null, mate: i.mate, depth: i.depth });
      }
      if (!out.moves.length) throw new Error('Stockfish returned no moves');
      return out;
    }
  }

  const api = { parseInfo, lastFullSet, StockfishEngine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessUci = api;
})(typeof self !== 'undefined' ? self : globalThis);
