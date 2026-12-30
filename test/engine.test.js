'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Position } = require('../engine.js');
test('perft numbers from CONTRIBUTING.md', () => {
  assert.equal(new Position().perft(4), 197281);
  assert.equal(new Position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1').perft(3), 97862);
});
