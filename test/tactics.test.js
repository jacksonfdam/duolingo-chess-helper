'use strict';
const test = require('node:test'), assert = require('node:assert');
const { labelsOf } = require('../tactics.js');
const cases = [
  ['castling', 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', 'e1g1', ['Castling']],
  ['en passant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6', ['En passant']],
  ['promotion', '8/P7/8/8/8/8/7k/K7 w - - 0 1', 'a7a8q', ['Promotion']],
  ['fork', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7', ['Check', 'Fork']],
  ['pin', '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5', ['Pin']],
  ['skewer', '4q3/8/8/4k3/8/8/8/K6R w - - 0 1', 'h1e1', ['Check', 'Skewer']],
  ['discovered check', '4k3/8/8/8/4B3/8/8/K3R3 w - - 0 1', 'e4b1', ['Discovered check']],
  ['double check', '4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1', 'e4f6', ['Double check']],
  ['sacrifice', 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', 'c4f7', ['Sacrifice', 'Check']],
  ['back-rank mate', '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1', 'd1d8', ['Back-rank mate']],
  ['smothered mate', '6rk/6pp/8/6N1/8/8/8/K7 w - - 0 1', 'g5f7', ['Smothered mate']],
  ['other mate', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1', 'h5f7', ['Checkmate']],
  ['quiet move', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4', []],
  ['illegal move', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e5', []],
];
for (const [name, fen, uci, want] of cases) test(name, () => assert.deepEqual(labelsOf(fen, uci), want));
