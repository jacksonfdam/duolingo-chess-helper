'use strict';
const test = require('node:test'), assert = require('node:assert');
const { rank } = require('../style.js');
const FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
const mv = (uci, cp, mate = null) => ({ uci, cp, mate });
const order = (moves, o) => rank(FEN, moves, { style: 'aggressive', ...o }).map((m) => m.uci);

test('balanced keeps the engine order and adds the loss', () => {
  const r = rank(FEN, [mv('d2d3', 40), mv('c4f7', 0)], { style: 'balanced', lines: 1 });
  assert.deepEqual(r.map((m) => [m.uci, m.loss]), [['d2d3', 0]]);
});
test('aggressive prefers a sacrifice with check inside the margin', () => {
  assert.deepEqual(order([mv('d2d3', 40), mv('a2a3', 35), mv('c4f7', -10)]), ['c4f7', 'd2d3', 'a2a3']);
});
test('aggressive drops a move past the margin', () => assert.deepEqual(order([mv('d2d3', 40), mv('c4f7', -11)]), ['d2d3']));
test('the fastest mate comes first', () => assert.deepEqual(order([mv('d2d3', null, 4), mv('c4f7', 900), mv('a2a3', null, 2)]), ['a2a3', 'd2d3', 'c4f7']));
test('moves that allow mate are dropped, unless every move does', () => {
  assert.deepEqual(order([mv('d2d3', -300), mv('c4f7', null, -3)]), ['d2d3']);
  assert.deepEqual(order([mv('c4f7', null, -1), mv('d2d3', null, -5)]), ['d2d3', 'c4f7']);
});
test('no moves', () => assert.deepEqual(order([]), []));
