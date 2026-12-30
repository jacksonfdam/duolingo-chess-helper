// Small self-contained chess engine: legal move generation + alpha-beta search.
// No dependencies. Works in a Web Worker (self) and in Node (module.exports).
(function (root) {
  'use strict';

  // ---- board: 0x88, pieces are signed ints: +white, -black; 1=P 2=N 3=B 4=R 5=Q 6=K
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const FILES = 'abcdefgh';
  const sqName = (s) => FILES[s & 7] + ((s >> 4) + 1);
  const sqFrom = (n) => (n.charCodeAt(0) - 97) + ((n.charCodeAt(1) - 49) << 4);
  const KN = [33, 31, 18, 14, -33, -31, -18, -14];
  const KG = [1, -1, 16, -16, 15, 17, -15, -17];
  const BD = [15, 17, -15, -17];
  const RD = [1, -1, 16, -16];
  const PCH = { 1: 'p', 2: 'n', 3: 'b', 4: 'r', 5: 'q', 6: 'k' };

  // move = from | to<<8 | promo<<16 | flags<<20   flags: 1 ep, 2 castle, 4 double push
  const mFrom = (m) => m & 0xff;
  const mTo = (m) => (m >> 8) & 0xff;
  const mPromo = (m) => (m >> 16) & 0xf;
  const mFlags = (m) => m >> 20;

  class Position {
    constructor(fen) {
      this.b = new Int8Array(128);
      this.side = 1;
      this.castle = 0; // 1 WK, 2 WQ, 4 BK, 8 BQ
      this.ep = -1;
      this.half = 0;
      this.full = 1;
      this.ks = [0, 0, 0]; // king squares, index 1 white, 2 black via kidx
      this.stack = [];
      this.load(fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    }
    load(fen) {
      const parts = fen.trim().split(/\s+/);
      this.b.fill(0);
      let r = 7, f = 0;
      for (const ch of parts[0]) {
        if (ch === '/') { r--; f = 0; }
        else if (ch >= '1' && ch <= '8') f += +ch;
        else {
          const lower = ch.toLowerCase();
          const t = 'pnbrqk'.indexOf(lower) + 1;
          const sq = f + (r << 4);
          this.b[sq] = ch === lower ? -t : t;
          if (t === K) this.ks[ch === lower ? 2 : 1] = sq;
          f++;
        }
      }
      this.side = (parts[1] || 'w') === 'w' ? 1 : -1;
      const c = parts[2] || '-';
      this.castle = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
      this.ep = parts[3] && parts[3] !== '-' ? sqFrom(parts[3]) : -1;
      this.half = +(parts[4] || 0);
      this.full = +(parts[5] || 1);
      this.stack.length = 0;
    }
    fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let e = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.b[f + (r << 4)];
          if (!p) { e++; continue; }
          if (e) { s += e; e = 0; }
          const ch = PCH[Math.abs(p)];
          s += p > 0 ? ch.toUpperCase() : ch;
        }
        if (e) s += e;
        if (r) s += '/';
      }
      let c = '';
      if (this.castle & 1) c += 'K'; if (this.castle & 2) c += 'Q';
      if (this.castle & 4) c += 'k'; if (this.castle & 8) c += 'q';
      return `${s} ${this.side === 1 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
    }
    attacked(sq, by) { // is sq attacked by side `by` (1 / -1)
      const b = this.b;
      // pawns
      const pd = by === 1 ? [-15, -17] : [15, 17];
      for (const d of pd) { const s = sq + d; if (!(s & 0x88) && b[s] === by * P) return true; }
      for (const d of KN) { const s = sq + d; if (!(s & 0x88) && b[s] === by * N) return true; }
      for (const d of KG) { const s = sq + d; if (!(s & 0x88) && b[s] === by * K) return true; }
      for (const d of BD) {
        let s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === by * B || p === by * Q) return true; break; } s += d; }
      }
      for (const d of RD) {
        let s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === by * R || p === by * Q) return true; break; } s += d; }
      }
      return false;
    }
    inCheck(side) { return this.attacked(this.ks[side === 1 ? 1 : 2], -side); }

    pseudo(capsOnly) {
      const out = [], b = this.b, us = this.side;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq];
        if (!p || (p > 0) !== (us > 0)) continue;
        const t = Math.abs(p);
        if (t === P) {
          const fwd = us === 1 ? 16 : -16, startRank = us === 1 ? 1 : 6, promoRank = us === 1 ? 6 : 1;
          const rank = sq >> 4;
          const one = sq + fwd;
          if (!(one & 0x88) && !b[one]) {
            if (rank === promoRank) { for (const pr of [Q, R, B, N]) out.push(sq | (one << 8) | (pr << 16)); }
            else if (!capsOnly) {
              out.push(sq | (one << 8));
              const two = one + fwd;
              if (rank === startRank && !b[two]) out.push(sq | (two << 8) | (4 << 20));
            }
          }
          for (const d of [fwd - 1, fwd + 1]) {
            const to = sq + d;
            if (to & 0x88) continue;
            const q = b[to];
            if (q && (q > 0) !== (us > 0)) {
              if (rank === promoRank) { for (const pr of [Q, R, B, N]) out.push(sq | (to << 8) | (pr << 16)); }
              else out.push(sq | (to << 8));
            } else if (to === this.ep) out.push(sq | (to << 8) | (1 << 20));
          }
        } else if (t === N || t === K) {
          const dirs = t === N ? KN : KG;
          for (const d of dirs) {
            const to = sq + d;
            if (to & 0x88) continue;
            const q = b[to];
            if (!q) { if (!capsOnly) out.push(sq | (to << 8)); }
            else if ((q > 0) !== (us > 0)) out.push(sq | (to << 8));
          }
          if (t === K && !capsOnly) this.castles(sq, us, out);
        } else {
          const dirs = t === B ? BD : t === R ? RD : KG;
          for (const d of dirs) {
            let to = sq + d;
            while (!(to & 0x88)) {
              const q = b[to];
              if (!q) { if (!capsOnly) out.push(sq | (to << 8)); }
              else { if ((q > 0) !== (us > 0)) out.push(sq | (to << 8)); break; }
              to += d;
            }
          }
        }
      }
      return out;
    }
    castles(sq, us, out) {
      const b = this.b, home = us === 1 ? 4 : 0x74;
      if (sq !== home) return;
      const them = -us;
      const ksBit = us === 1 ? 1 : 4, qsBit = us === 1 ? 2 : 8;
      if ((this.castle & ksBit) && !b[sq + 1] && !b[sq + 2] && b[sq + 3] === us * R &&
        !this.attacked(sq, them) && !this.attacked(sq + 1, them) && !this.attacked(sq + 2, them)) out.push(sq | ((sq + 2) << 8) | (2 << 20));
      if ((this.castle & qsBit) && !b[sq - 1] && !b[sq - 2] && !b[sq - 3] && b[sq - 4] === us * R &&
        !this.attacked(sq, them) && !this.attacked(sq - 1, them) && !this.attacked(sq - 2, them)) out.push(sq | ((sq - 2) << 8) | (2 << 20));
    }
    make(m) {
      const b = this.b, from = mFrom(m), to = mTo(m), fl = mFlags(m), pr = mPromo(m), us = this.side;
      const piece = b[from];
      const rec = { m, cap: b[to], castle: this.castle, ep: this.ep, half: this.half, capSq: to, ks1: this.ks[1], ks2: this.ks[2] };
      this.stack.push(rec);
      b[to] = pr ? us * pr : piece; b[from] = 0;
      if (fl & 1) { const cs = to - (us === 1 ? 16 : -16); rec.cap = b[cs]; rec.capSq = cs; b[cs] = 0; }
      if (fl & 2) {
        if (to > from) { b[from + 1] = b[from + 3]; b[from + 3] = 0; } else { b[from - 1] = b[from - 4]; b[from - 4] = 0; }
      }
      if (Math.abs(piece) === K) this.ks[us === 1 ? 1 : 2] = to;
      this.ep = (fl & 4) ? from + (us === 1 ? 16 : -16) : -1;
      // castling rights
      const strip = (sq) => {
        if (sq === 4) this.castle &= ~3; else if (sq === 0x74) this.castle &= ~12;
        else if (sq === 7) this.castle &= ~1; else if (sq === 0) this.castle &= ~2;
        else if (sq === 0x77) this.castle &= ~4; else if (sq === 0x70) this.castle &= ~8;
      };
      strip(from); strip(to);
      this.half = (Math.abs(piece) === P || rec.cap) ? 0 : this.half + 1;
      if (us === -1) this.full++;
      this.side = -us;
    }
    unmake() {
      const rec = this.stack.pop(), m = rec.m, b = this.b;
      const from = mFrom(m), to = mTo(m), fl = mFlags(m);
      this.side = -this.side;
      const us = this.side;
      if (us === -1) this.full--;
      const wasPromo = mPromo(m);
      b[from] = wasPromo ? us * P : b[to];
      b[to] = 0;
      if (fl & 1) b[rec.capSq] = rec.cap; else b[to] = rec.cap;
      if (fl & 2) {
        if (to > from) { b[from + 3] = b[from + 1]; b[from + 1] = 0; } else { b[from - 4] = b[from - 1]; b[from - 1] = 0; }
      }
      this.castle = rec.castle; this.ep = rec.ep; this.half = rec.half;
      this.ks[1] = rec.ks1; this.ks[2] = rec.ks2;
    }
    legal() {
      const out = [], us = this.side;
      for (const m of this.pseudo(false)) {
        this.make(m);
        if (!this.inCheck(us)) out.push(m);
        this.unmake();
      }
      return out;
    }
    // ---- notation
    uci(m) { return sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? PCH[mPromo(m)] : ''); }
    san(m, legal) {
      const b = this.b, from = mFrom(m), to = mTo(m), p = Math.abs(b[from]), fl = mFlags(m);
      let s;
      if (fl & 2) s = to > from ? 'O-O' : 'O-O-O';
      else {
        const cap = b[to] || (fl & 1);
        if (p === P) {
          s = cap ? FILES[from & 7] + 'x' : '';
          s += sqName(to);
          if (mPromo(m)) s += '=' + PCH[mPromo(m)].toUpperCase();
        } else {
          s = PCH[p].toUpperCase();
          const others = (legal || this.legal()).filter((o) => o !== m && mTo(o) === to && Math.abs(b[mFrom(o)]) === p);
          if (others.length) {
            const sameFile = others.some((o) => (mFrom(o) & 7) === (from & 7));
            const sameRank = others.some((o) => (mFrom(o) >> 4) === (from >> 4));
            if (!sameFile) s += FILES[from & 7];
            else if (!sameRank) s += (from >> 4) + 1;
            else s += sqName(from);
          }
          if (cap) s += 'x';
          s += sqName(to);
        }
      }
      this.make(m);
      if (this.inCheck(this.side)) s += this.legal().length ? '+' : '#';
      this.unmake();
      return s;
    }
    perft(d) {
      if (d === 0) return 1;
      let n = 0;
      for (const m of this.legal()) { this.make(m); n += this.perft(d - 1); this.unmake(); }
      return n;
    }
  }

  // ---- evaluation (white-positive, tapered-free simple PSTs)
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PST_P = [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, -20, -20, 10, 10, 5, 5, -5, -10, 0, 0, -10, -5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, 5, 10, 25, 25, 10, 5, 5, 10, 10, 20, 30, 30, 20, 10, 10, 50, 50, 50, 50, 50, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0];
  const PST_N = [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 5, 5, 0, -20, -40, -30, 5, 10, 15, 15, 10, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 10, 15, 15, 10, 0, -30, -40, -20, 0, 0, 0, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50];
  const PST_B = [-20, -10, -10, -10, -10, -10, -10, -20, -10, 5, 0, 0, 0, 0, 5, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -10, -10, -10, -10, -20];
  const PST_R = [0, 0, 0, 5, 5, 0, 0, 0, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 5, 10, 10, 10, 10, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0];
  const PST_Q = [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 5, 0, 0, 0, 0, -10, -10, 5, 5, 5, 5, 5, 0, -10, 0, 0, 5, 5, 5, 5, 0, -5, -5, 0, 5, 5, 5, 5, 0, -5, -10, 0, 5, 5, 5, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20];
  const PST_K = [20, 30, 10, 0, 0, 10, 30, 20, 20, 20, 0, 0, 0, 0, 20, 20, -10, -20, -20, -20, -20, -20, -20, -10, -20, -30, -30, -40, -40, -30, -30, -20, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30];
  const PST = [null, PST_P, PST_N, PST_B, PST_R, PST_Q, PST_K];
  // tables are written rank 1 first (a1 = index 0) for white; mirror for black.
  function evaluate(pos) { // from side-to-move's perspective
    let s = 0;
    const b = pos.b;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p) continue;
      const t = Math.abs(p), idx = (sq >> 4) * 8 + (sq & 7);
      if (p > 0) s += VAL[t] + PST[t][idx];
      else s -= VAL[t] + PST[t][(7 - (sq >> 4)) * 8 + (sq & 7)];
    }
    return pos.side === 1 ? s : -s;
  }

  const MATE = 100000;
  class Searcher {
    constructor(pos) { this.pos = pos; this.nodes = 0; this.stop = false; this.deadline = 0; this.killers = []; }
    score(m, ttMove) {
      const b = this.pos.b, to = mTo(m);
      if (m === ttMove) return 1e7;
      const cap = b[to] ? Math.abs(b[to]) : (mFlags(m) & 1 ? P : 0);
      if (cap || mPromo(m)) return 1e6 + cap * 10 - Math.abs(b[mFrom(m)]) + mPromo(m) * 100;
      return 0;
    }
    quiesce(alpha, beta, ply) {
      this.nodes++;
      if ((this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
      if (this.stop) return 0;
      const pos = this.pos, us = pos.side;
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      const ms = pos.pseudo(true);
      ms.sort((x, y) => this.score(y) - this.score(x));
      for (const m of ms) {
        pos.make(m);
        if (pos.inCheck(us)) { pos.unmake(); continue; }
        const v = -this.quiesce(-beta, -alpha, ply + 1);
        pos.unmake();
        if (this.stop) return 0;
        if (v >= beta) return v;
        if (v > alpha) alpha = v;
      }
      return alpha;
    }
    search(depth, alpha, beta, ply) {
      this.nodes++;
      if ((this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true;
      if (this.stop) return 0;
      const pos = this.pos, us = pos.side;
      const check = pos.inCheck(us);
      if (check) depth++;
      if (depth <= 0) return this.quiesce(alpha, beta, ply);
      if (pos.half >= 100) return 0;
      const ms = pos.pseudo(false);
      const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
      ms.sort((x, y) => (this.score(y) + (y === k[0] || y === k[1] ? 5000 : 0)) - (this.score(x) + (x === k[0] || x === k[1] ? 5000 : 0)));
      let best = -MATE, any = false;
      for (const m of ms) {
        pos.make(m);
        if (pos.inCheck(us)) { pos.unmake(); continue; }
        any = true;
        const v = -this.search(depth - 1, -beta, -alpha, ply + 1);
        const wasCap = pos.stack[pos.stack.length - 1].cap;
        pos.unmake();
        if (this.stop) return 0;
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) {
          if (!wasCap && !mPromo(m) && k[0] !== m) { k[1] = k[0]; k[0] = m; }
          break;
        }
      }
      if (!any) return check ? -MATE + ply : 0;
      return best;
    }
    // Search root; excluded = set of root moves to skip. Returns {move, score, depth, pv?}
    root(maxDepth, timeMs, excluded) {
      const pos = this.pos;
      this.deadline = Date.now() + timeMs; this.stop = false; this.killers = [];
      let moves = pos.legal().filter((m) => !excluded.has(m));
      if (!moves.length) return null;
      let best = { move: moves[0], score: -MATE, depth: 0 };
      for (let d = 1; d <= maxDepth; d++) {
        moves.sort((x, y) => this.score(y, best.move) - this.score(x, best.move));
        let alpha = -MATE - 1, bm = null, bs = -MATE - 1;
        for (const m of moves) {
          pos.make(m);
          const v = -this.search(d - 1, -MATE - 1, -alpha, 1);
          pos.unmake();
          if (this.stop) break;
          if (v > bs) { bs = v; bm = m; }
          if (v > alpha) alpha = v;
        }
        if (this.stop) break;
        best = { move: bm, score: bs, depth: d };
        if (Math.abs(bs) > MATE - 100) break; // forced mate found
      }
      return best;
    }
  }

  // Analyse a FEN, returning up to `lines` best moves.
  function analyse(fen, opts) {
    opts = opts || {};
    const lines = opts.lines || 3, timeMs = opts.timeMs || 1500, maxDepth = opts.maxDepth || 8;
    const pos = new Position(fen);
    const legal = pos.legal();
    const result = [];
    const excluded = new Set();
    const per = timeMs / Math.min(lines, Math.max(1, legal.length));
    for (let i = 0; i < lines && i < legal.length; i++) {
      const s = new Searcher(pos);
      const r = s.root(maxDepth, per, excluded);
      if (!r || !r.move) break;
      excluded.add(r.move);
      const sc = r.score;
      result.push({
        uci: pos.uci(r.move), san: pos.san(r.move, legal), from: sqName(mFrom(r.move)), to: sqName(mTo(r.move)),
        cp: Math.abs(sc) > MATE - 100 ? null : sc,
        mate: Math.abs(sc) > MATE - 100 ? (sc > 0 ? 1 : -1) * Math.ceil((MATE - Math.abs(sc)) / 2) : null,
        depth: r.depth,
      });
    }
    return { fen, legalCount: legal.length, inCheck: pos.inCheck(pos.side), moves: result };
  }

  const api = { Position, analyse, sqName, sqFrom, mFrom, mTo, mPromo, mFlags, VAL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessEngine = api;
})(typeof self !== 'undefined' ? self : globalThis);
