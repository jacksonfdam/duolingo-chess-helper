'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Position } = require('../engine.js');
const { openingFor, playedMoves, isNewGame } = require('../names.js');
const START = new Position().fen(), place = (fen) => fen.split(' ')[0];
const play = (fen, sans) => sans.reduce((f, s) => {
  const p = new Position(f), m = p.legal().find((x) => p.san(x).replace(/[+#]/g, '') === s.replace(/[+#]/g, ''));
  assert.notEqual(m, undefined, `${s} is not legal in ${f}`);
  p.make(m); return p.fen();
}, fen);
// The game from the feature request.
const GAME = 'e4 Nc6 Bc4 Nf6 Nf3 Nxe4 Nc3 Nxc3 bxc3 d5 Bb3 a5 Nd4 Nxd4 cxd4 a4 Bxa4+ Rxa4 c3 Bd7 O-O e6 Re1 Bd6 Rb1 Qh4 Qb3 Qxh2+ Kf1 Qh1+ Ke2 Qxg2 Qxb7 Qe4+ Kf1 Qh1+ Ke2 Qh5+ Kf1 O-O d3 Rxa2 Rb2 Ra1 Rc2 Ba4 Qc6 Bxc6'.split(' ');

test('names an opening by position', () => {
  assert.equal(openingFor(play(START, ['e4', 'Nc6'])).name, 'Nimzowitsch Defense');
  assert.equal(openingFor(START), null);
});
test('replays the whole game from boards alone', () => {
  let fen = START;
  GAME.forEach((san, i) => {
    const r = playedMoves(fen, place(play(fen, [san])));
    assert.equal(r.length, 1); assert.equal(r[0].san, san); assert.equal(r[0].side, i % 2 ? 'b' : 'w');
    fen = r[0].fenAfter;
  });
});
test('two moves between reads', () => {
  assert.deepEqual(playedMoves(START, place(play(START, ['e4', 'Nc6']))).map((m) => m.san), ['e4', 'Nc6']);
});
test('a wrong guess about whose turn it was', () => {
  const r = playedMoves(START.replace(' w ', ' b '), place(play(START, ['e4'])));
  assert.deepEqual([r.length, r[0].san, r[0].side], [1, 'e4', 'w']);
});
test('no guess when the change is not legal or nothing changed', () => {
  assert.equal(playedMoves(START, '4k3/8/8/8/8/8/8/4K3'), null);
  assert.equal(playedMoves(START, place(START)), null);
});
test('detects a new game', () => {
  assert.equal(isNewGame('4k3/8/8/8/8/8/8/4K3 w - - 0 1', place(play(START, ['e4']))), true);
  assert.equal(isNewGame(START, place(play(START, ['e4']))), false);
});
