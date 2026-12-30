// Names what a move does: castling, fork, pin, sacrifice, known mates...
(function (root) {
  'use strict';
  const { Position, sqFrom, mFrom, mTo, mPromo, mFlags, VAL } = typeof require === 'function' ? require('./engine.js') : root.ChessEngine;
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const DIAG = [15, 17, -15, -17], LINE = [1, -1, 16, -16], ALL = [...DIAG, ...LINE];
  const JUMP = [33, 31, 18, 14, -33, -31, -18, -14];
  const on = (sq) => !(sq & 0x88);
  const slides = (t) => (t === B ? DIAG : t === R ? LINE : t === Q ? ALL : []);
  const worth = (t) => (t === K ? 10000 : VAL[t]);

  // Squares attacked by the piece on `sq`, own pieces included.
  function attacksFrom(pos, sq) {
    const p = pos.b[sq], t = Math.abs(p), out = [];
    if (t === P) { for (const d of p > 0 ? [15, 17] : [-15, -17]) if (on(sq + d)) out.push(sq + d); }
    else if (t === N || t === K) { for (const d of t === N ? JUMP : ALL) if (on(sq + d)) out.push(sq + d); }
    else for (const d of slides(t)) for (let s = sq + d; on(s); s += d) { out.push(s); if (pos.b[s]) break; }
    return out;
  }
  function piecesOf(pos, side) {
    const out = [];
    for (let sq = 0; sq < 128; sq++) if (on(sq) && pos.b[sq] * side > 0) out.push(sq);
    return out;
  }
  const attackers = (pos, sq, side) => piecesOf(pos, side).filter((s) => attacksFrom(pos, s).includes(sq));

  // Best material the side to move can win by capturing on `sq`.
  function gainOn(pos, sq) {
    const caps = pos.legal().filter((m) => mTo(m) === sq);
    if (!pos.b[sq] || !caps.length) return 0;
    const m = caps.reduce((a, c) => (worth(Math.abs(pos.b[mFrom(c)])) < worth(Math.abs(pos.b[mFrom(a)])) ? c : a));
    const won = VAL[Math.abs(pos.b[sq])];
    pos.make(m);
    const net = won - gainOn(pos, sq);
    pos.unmake();
    return Math.max(0, net);
  }
  // Material result of a move once the exchanges on its target square are over (negative = given up).
  function exchangeNet(pos, m) {
    const won = mFlags(m) & 1 ? VAL[P] : VAL[Math.abs(pos.b[mTo(m)])];
    const promo = mPromo(m) ? VAL[mPromo(m)] - VAL[P] : 0;
    pos.make(m);
    const net = won + promo - gainOn(pos, mTo(m));
    pos.unmake();
    return net;
  }

  // For a sliding piece: enemy pairs lined up on each ray, as [front square, back square].
  function linedUp(pos, sq) {
    const side = Math.sign(pos.b[sq]), out = [];
    for (const d of slides(Math.abs(pos.b[sq]))) {
      let front = -1;
      for (let s = sq + d; on(s); s += d) {
        const p = pos.b[s];
        if (!p) continue;
        if (p * side > 0) break;
        if (front < 0) { front = s; continue; }
        out.push([front, s]); break;
      }
    }
    return out;
  }

  function mateName(pos, checkers) { // pos.side is mated
    const king = pos.ks[pos.side === 1 ? 1 : 2], own = (s) => pos.b[s] * pos.side > 0;
    const t = checkers.length === 1 ? Math.abs(pos.b[checkers[0]]) : 0;
    if (t === N && ALL.every((d) => !on(king + d) || own(king + d))) return 'Smothered mate';
    const home = pos.side === 1 ? 0 : 7, fwd = pos.side * 16;
    if ((t === R || t === Q) && king >> 4 === home && checkers[0] >> 4 === home &&
      [-1, 0, 1].every((d) => !on(king + fwd + d) || own(king + fwd + d))) return 'Back-rank mate';
    return 'Checkmate';
  }

  function labelsOf(fen, uci) {
    const pos = new Position(fen), us = pos.side;
    const m = pos.legal().find((x) => pos.uci(x) === uci);
    if (m === undefined) return [];
    const out = [], to = mTo(m), before = linedUp(pos, mFrom(m)).map(String);
    const net = exchangeNet(pos, m);
    if (mFlags(m) & 2) out.push('Castling');
    if (mFlags(m) & 1) out.push('En passant');
    if (mPromo(m)) out.push('Promotion');
    pos.make(m);
    const king = pos.ks[pos.side === 1 ? 1 : 2], checkers = attackers(pos, king, us);
    if (checkers.length && !pos.legal().length) return [...out, mateName(pos, checkers)];
    if (net <= -150) out.push('Sacrifice');
    if (checkers.length > 1) out.push('Double check');
    else if (checkers.length && checkers[0] !== to && !(mFlags(m) & 2)) out.push('Discovered check');
    else if (checkers.length) out.push('Check');

    if (gainOn(pos, to) === 0) { // tactics only count if the piece cannot simply be taken
      const type = (s) => Math.abs(pos.b[s]), mine = type(to);
      const loose = (s) => !attackers(pos, s, pos.side).length;
      const targets = attacksFrom(pos, to).filter((s) => pos.b[s] * us < 0 &&
        (type(s) === K || worth(type(s)) > worth(mine) + 50 || (type(s) !== P && loose(s))));
      if (targets.length > 1) out.push('Fork');
      for (const pair of linedUp(pos, to)) {
        if (before.includes(String(pair))) continue; // it was already lined up before this move
        const [a, b] = pair.map(type);
        if (a === P || b === P) continue;
        if (b === K || (b === Q && a !== K && a !== Q)) out.push('Pin');
        else if (a === K || (worth(a) > worth(b) && worth(a) > worth(mine) + 50 && loose(pair[1]))) out.push('Skewer');
      }
    }
    return [...new Set(out)];
  }

  const api = { labelsOf, exchangeNet, attacksFrom, piecesOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessTactics = api;
})(typeof self !== 'undefined' ? self : globalThis);
