// Re-orders engine lines by playing style. Never looks outside the lines the engine already trusts.
(function (root) {
  'use strict';
  const node = typeof require === 'function';
  const { Position, mFrom, mTo } = node ? require('./engine.js') : root.ChessEngine;
  const { exchangeNet, attacksFrom, piecesOf } = node ? require('./tactics.js') : root.ChessTactics;
  const MARGIN = 50; // centipawns an attacking move may cost

  const dist = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 4) - (b >> 4)));

  // How many times `side` attacks the squares around the enemy king.
  function pressure(pos, side) {
    const king = pos.ks[side === 1 ? 2 : 1];
    let n = 0;
    for (const sq of piecesOf(pos, side)) for (const s of attacksFrom(pos, sq)) if (dist(s, king) <= 1) n++;
    return n;
  }

  // Attack score of a move, in rough centipawns.
  function attack(fen, uci) {
    const pos = new Position(fen), us = pos.side;
    const m = pos.legal().find((x) => pos.uci(x) === uci);
    if (m === undefined) return 0;
    const from = mFrom(m), to = mTo(m), t = Math.abs(pos.b[from]), king = pos.ks[us === 1 ? 2 : 1];
    const was = pressure(pos, us), given = -exchangeNet(pos, m);
    let s = 0;
    if (given >= 100) s += 15 + Math.min(given, 500) / 10; // sound: the engine still likes it
    if (pos.b[to] && dist(to, king) <= 2) s += 10;
    if (t === 1 && Math.abs((to & 7) - (king & 7)) <= 1) s += 8; // pawn storm
    if (t > 1 && t < 6) s += 3 * (dist(from, king) - dist(to, king));
    pos.make(m);
    s += 8 * (pressure(pos, us) - was);
    if (pos.inCheck(pos.side)) s += 30;
    pos.unmake();
    return s;
  }

  // One number per result, so mates sort above and below every normal score.
  const value = (m) => (m.mate === null || m.mate === undefined ? m.cp : m.mate > 0 ? 1e6 - m.mate : -1e6 - m.mate);

  // Returns up to `lines` moves, each with `loss`: centipawns behind the best move.
  function rank(fen, moves, { style = 'balanced', lines = 3, margin = MARGIN } = {}) {
    if (!moves.length) return [];
    const top = Math.max(...moves.map(value));
    const all = moves.map((m) => ({ ...m, loss: top - value(m) }));
    if (style !== 'aggressive') return all.slice(0, lines);
    if (Math.abs(top) > 9e5) return all.sort((a, b) => a.loss - b.loss).slice(0, lines); // forced mate either way
    return all.filter((m) => m.loss <= margin)
      .map((m) => ({ m, s: attack(fen, m.uci) - m.loss / 2 }))
      .sort((a, b) => b.s - a.s).slice(0, lines).map((x) => x.m);
  }

  const api = { rank, attack, MARGIN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessStyle = api;
})(typeof self !== 'undefined' ? self : globalThis);
