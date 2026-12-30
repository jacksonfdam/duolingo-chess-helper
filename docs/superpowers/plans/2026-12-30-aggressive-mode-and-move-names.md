# Aggressive Mode and Move Names Implementation Plan

> **For agentic workers:** execute natively with superpowers:executing-plans, one task at a time.

**Goal:** Stockfish-backed suggestions with an optional attacking style, and names for openings and moves.

**Architecture:** `uci.js` wraps the Stockfish worker and returns the shape `analyse()` returns. `style.js`
re-ranks those lines. `tactics.js` and `names.js` are pure functions over `Position`. `panel.js` only wires them.

**Tech Stack:** Plain JavaScript, MV3, `node --test`. No build step.

**Spec:** `docs/superpowers/specs/2026-12-30-aggressive-mode-and-move-names-design.md`

## Global Constraints

- No network at runtime; no new permissions. Stockfish files stay unmodified, with licence and SHA-256.
- Aggressive: 8 lines, 0.50 pawn margin, fastest forced mate first. The panel shows at most 3 lines.
- `chess.com/game` is not supported. Perft: start d4 = 197281, Kiwipete d3 = 97862.

## Review Focus

- A misread or illegal position reaches Stockfish: no hang; clear message or fallback.
- Two moves happen between board reads: both are named, or neither if ambiguous.
- A new game starts while Auto is on: old opening and last move are cleared.
- Every move loses, or only one move is within the margin: still a sensible list.
- Stockfish fails mid-session: the built-in engine answers and the status says so.

## Tasks

### 1. Bot games only
- [x] Remove the `/game` branch in `panel.js` `tab()`.

### 2. Stockfish
**Files:** `stockfish/*`, `uci.js`, `manifest.json`, `test/uci.test.js`
**Produces:** `parseInfo(line) -> {multipv, depth, cp, mate, pv}|null`;
`new StockfishEngine(makeWorker).analyse(fen, {lines, timeMs}) -> Promise<{fen, legalCount, inCheck, moves}>`
- [x] Tests: cp, mate and bound lines parse; a fake silent worker rejects and the next call gets a new worker;
  the real engine finds `h5f7` as mate 1 in the Scholar's mate position.
- [x] Implement; add `'wasm-unsafe-eval'` to the extension-page CSP.

### 3. Labels
**Files:** `tactics.js`, `engine.js` (exports only), `test/tactics.test.js`
**Produces:** `labelsOf(fen, uci) -> string[]`, `exchangeNet(pos, move) -> centipawns`, `attacksFrom(pos, sq)`
- [x] Tests: one position per label in the spec, plus a quiet move with no labels.

### 4. Attacking style
**Files:** `style.js`, `test/style.test.js`
**Produces:** `rank(fen, moves, {style, lines, margin}) -> moves` with `loss` in centipawns on each move
- [x] Tests: balanced keeps order; a check beats a quiet move inside the margin; a move 51 worse is dropped;
  fastest mate first; moves that allow mate are dropped unless every move does.

### 5. Openings and played moves
**Files:** `tools/build-openings.js`, `openings.js`, `names.js`, `test/names.test.js`
**Produces:** `openingFor(fen) -> {eco, name}|null`, `playedMoves(prevFen, placement) -> [{san, side, labels, fenAfter}]|null`
- [x] Tests: 1.e4 Nc6 is Nimzowitsch Defense; one and two ply detection; wrong side guess; illegal change is null;
  the full screenshot game replays with every move identified.

### 6. Panel and docs
**Files:** `panel.html`, `panel.js`, `README.md`, `CONTRIBUTING.md`, `manifest.json` (0.2.0)
- [x] Style select, opening and last-move rows, labels and cost on each suggestion, fallback notice.
- [x] Load the extension in Chrome and check it end to end.
