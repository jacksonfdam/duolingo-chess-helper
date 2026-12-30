'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path');
const { spawn } = require('child_process');
const { parseInfo, lastFullSet, StockfishEngine } = require('../uci.js');

// Runs the bundled engine as a process behind the Worker interface.
function nodeWorker() {
  const p = spawn(process.execPath, [path.join(__dirname, '../stockfish/stockfish-19-lite-single.js')]);
  const w = { postMessage: (s) => p.stdin.write(s + '\n'), terminate: () => p.kill() };
  let rest = '';
  p.stdout.on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop(); if (l.length) w.onmessage({ data: l.join('\n') }); });
  return w;
}
const MATE1 = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1';

test('parses scores and ignores bounds', () => {
  assert.deepEqual(parseInfo('info depth 5 seldepth 8 multipv 3 score cp -89 nodes 1 time 9 pv h5f3 c6d4'),
    { multipv: 3, depth: 5, cp: -89, mate: null, pv: ['h5f3', 'c6d4'] });
  assert.equal(parseInfo('info depth 1 seldepth 3 multipv 1 score mate -2 pv h5f7').mate, -2);
  assert.equal(parseInfo('info depth 9 multipv 1 score cp 20 lowerbound nodes 1 pv e2e4'), null);
  assert.equal(parseInfo('info string hello'), null);
});
test('real engine: mate in one, several lines, reuse, game over', async () => {
  const e = new StockfishEngine(nodeWorker);
  try {
    const r = await e.analyse(MATE1, { lines: 3, timeMs: 200 });
    assert.equal(r.moves[0].uci, 'h5f7'); assert.equal(r.moves[0].san, 'Qxf7#'); assert.equal(r.moves[0].mate, 1);
    assert.equal(r.moves.length, 3);
    const [a, b] = await Promise.all([e.analyse(MATE1, { lines: 1, timeMs: 100 }), e.analyse('4k3/8/8/8/8/8/8/4K2R w K - 0 1', { lines: 8, timeMs: 100 })]);
    assert.equal(a.moves.length, 1); assert.equal(b.moves.length, 8);
    assert.deepEqual((await e.analyse('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', {})).moves, []);
    await assert.rejects(e.analyse('4k3/8/8/8/8/8/8/4RK2 w - - 0 1', {}), /in check/);
  } finally { e.reset(); }
});
test('a silent worker is replaced on the next call', async () => {
  let made = 0;
  const e = new StockfishEngine(() => (++made === 1 ? { postMessage() {}, terminate() {} } : nodeWorker()), { loadMs: 2000 });
  try {
    await assert.rejects(e.analyse(MATE1, { timeMs: 100 }), /did not answer/);
    assert.equal((await e.analyse(MATE1, { timeMs: 100 })).moves[0].uci, 'h5f7');
  } finally { e.reset(); }
});
test('a search stopped halfway uses the last complete depth', () => {
  const i = (depth, multipv, move) => ({ depth, multipv, cp: 0, mate: null, pv: [move] });
  const got = lastFullSet([i(8, 1, 'e7e5'), i(8, 2, 'e7e6'), i(8, 3, 'c7c5'), i(9, 1, 'c7c5'), i(9, 2, 'e7e5')]);
  assert.deepEqual(got.map((x) => x.pv[0]), ['e7e5', 'e7e6', 'c7c5']);
  assert.deepEqual(lastFullSet([]), []);
});
