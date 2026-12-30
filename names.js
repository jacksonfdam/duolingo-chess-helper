// Opening names by position, and which move(s) turned one board into the next.
(function (root) {
  'use strict';
  const node = typeof require === 'function';
  const { Position } = node ? require('./engine.js') : root.ChessEngine;
  const { labelsOf } = node ? require('./tactics.js') : root.ChessTactics;
  const OPENINGS = node ? require('./openings.js') : root.ChessOpenings;
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

  // Castling and en passant rights are guesses when reading a screenshot, so they are not part of the key.
  const keyOf = (fen) => fen.split(' ').slice(0, 2).join(' ');
  function openingFor(fen) {
    const v = Object.hasOwn(OPENINGS, keyOf(fen)) ? OPENINGS[keyOf(fen)] : null;
    return v ? { eco: v.slice(0, 3), name: v.slice(4) } : null;
  }

  const count = (placement) => placement.replace(/[^a-z]/gi, '').length;
  const isNewGame = (prevFen, placement) => placement === START || (!!prevFen && count(placement) > count(prevFen.split(' ')[0]));

  function step(pos, m) {
    const fen = pos.fen(), side = pos.side === 1 ? 'w' : 'b', san = pos.san(m), uci = pos.uci(m);
    pos.make(m);
    const fenAfter = pos.fen();
    pos.unmake();
    return { san, side, labels: labelsOf(fen, uci), fenAfter };
  }

  // The one or two moves between two boards, or null if there is no single legal explanation.
  function playedMoves(prevFen, placement) {
    const parts = prevFen.split(' ');
    if (parts[0] === placement) return null;
    const placed = (pos) => pos.fen().split(' ')[0];
    const other = [parts[0], parts[1] === 'w' ? 'b' : 'w', parts[2] || '-', '-', '0', '1'].join(' ');
    for (const fen of [prevFen, other]) { // the side to move may have been guessed wrong
      const pos = new Position(fen);
      for (const m of pos.legal()) {
        pos.make(m); const hit = placed(pos) === placement; pos.unmake();
        if (hit) return [step(pos, m)];
      }
    }
    const pos = new Position(prevFen), found = [];
    for (const a of pos.legal()) {
      pos.make(a);
      for (const b of pos.legal()) {
        pos.make(b); const hit = placed(pos) === placement; pos.unmake();
        if (hit) found.push([a, b]);
      }
      pos.unmake();
    }
    if (found.length !== 1) return null;
    const first = step(pos, found[0][0]);
    pos.make(found[0][0]);
    return [first, step(pos, found[0][1])];
  }

  const api = { openingFor, playedMoves, isNewGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChessNames = api;
})(typeof self !== 'undefined' ? self : globalThis);
