# Aggressive mode and move names

Status: approved 2026-12-30

## Intent

Suggestions should be stronger and, when asked, attacking. The panel should name openings and
well-known moves as they are played.

**Goals:** stronger suggestions, an attacking style that stays sound, names shown in the panel.
**Non-goals:** a full move list, more engines, more than 3 lines, playing moves automatically.
**Anti-goals:** suggesting unsound attacks that lose; support for games against people; network calls.

## Approaches

1. Attacking style on the current engine. Smallest, but its judgement is too weak to trust sacrifices.
2. Stockfish Lite only. Much stronger, but no more aggressive.
3. **Both (picked).** Stockfish finds the good moves; a style layer picks the most attacking of them.

## Design

### Stockfish Lite
- Bundle `stockfish-19-lite-single.js` and `.wasm` from the stockfish.js v19.0.2 release (about
  1.7 MB). Single-threaded, because the threaded build needs cross-origin isolation.
- The manifest needs `'wasm-unsafe-eval'` in the extension-page CSP. No new permissions.
- A new `stockfish.js` adapter speaks UCI and returns the same result shape as `analyse()`, so the
  panel does not depend on which engine ran. The worker stays loaded between moves.
- If Stockfish fails to load or times out, the current engine answers and the panel says so.

### Style: Balanced / Aggressive
- A new select in the panel, remembered between sessions. Balanced shows Stockfish's own order.
- Aggressive asks Stockfish for 8 lines, then drops any move more than 0.50 pawns worse than the best.
- It ranks the rest by attack: checks, attackers near the enemy king, sound sacrifices, pawn
  storms, and opening lines toward the king.
- If there is a forced mate, the fastest one always comes first. A move that allows a forced mate is
  never promoted.
- Each suggestion shows what it costs compared with the best move, such as `-0.20 vs best`.

### Names
- Openings: the lichess-org/chess-openings list (CC0), converted once by a script in `tools/` into
  `openings.js`. Lookup uses piece placement and side to move, so it works without move history.
- The panel keeps the last known opening until a new game starts. Suggestions show the opening they
  lead to, when there is one.
- The move just played is worked out from two board reads and shown in standard notation with a label.
  If the reads do not match a legal move, the panel shows no name instead of guessing.
- Labels, also shown on suggestions: castling, en passant, promotion, fork, pin, skewer, discovered
  check, double check, sacrifice, back-rank mate, smothered mate.

```
Opening   Nimzowitsch Defense (B00)
Last move Nxe4
1  Bxf7+   Sacrifice, check    +0.40  -0.20 vs best
2  Nxe4                        +0.60  best
```

### Bot games only
- Remove the `chess.com/game` exception in `panel.js`, so the code matches `CONTRIBUTING.md`.

## Constraints

- Stockfish is GPL-3.0 and this project is MIT. It ships as unmodified separate files, with its
  licence text and a link to its source. README and CONTRIBUTING are updated to say so. Whether that is
  enough for a store release is worth a proper check before publishing.
- No build step and no network calls at runtime. Downloaded files are pinned and their SHA-256 recorded.

## Testing

- Node tests for the style ranking, UCI parsing, opening lookup, played-move detection and labels.
- Perft numbers from `CONTRIBUTING.md` must stay the same.
- The game in the first screenshot is replayed to check names and labels.
- A manual check of the loaded extension on a bot game.

## Left to the builder

Attack weights, exact panel styling, file layout inside the limits above.
