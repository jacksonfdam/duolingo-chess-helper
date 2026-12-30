# Duolingo Chess Helper (local)

Works on Duolingo matches and on Chess.com bot games (chess.com/play/computer only).

![Side panel with ranked moves and arrows drawn on the Duolingo board](docs/screenshot.png)

![Same panel on a Chess.com bot game](docs/screenshot-chesscom.png)

Practice aid: reads the board from a screenshot of the tab and shows the best 1-3 moves as arrows
on the board plus a list in the side panel. Fully local, no network. Bundles Stockfish 19 Lite.

## Install
1. Chrome -> `chrome://extensions` -> enable **Developer mode**.
2. **Load unpacked** -> pick this folder.
3. Reload the Duolingo tab (content script is injected on page load).

## Use
1. Open a chess match, click the extension icon (opens the side panel).
2. **Select board**, then drag from the board's top-left corner to its bottom-right corner.
   Redo this if you resize the window or open/close the panel (the saved rect is per viewport size).
3. **Analyse now** for one suggestion, or **Auto** to follow the game (re-checks every ~1s,
   waits for the opponent's move, then suggests for you).
- **Style**: *balanced* shows the engine's best moves. *Aggressive* prefers checks, king attacks and sound
  sacrifices, but never a move more than 0.50 pawns worse than the best one.
- The panel names the opening, the last move played and known ideas (fork, pin, sacrifice, smothered mate...).
  It needs Auto, or an analysis on every move, to follow the game.
- "Suggest for": auto = only on your turn; bottom/top = force a side.
- Debug section shows the FEN and what each square was read as (red = white, green = black).

## How it works
- `vision.js`: per-square background detection, largest blob, normalised shape matched against
  `templates.js` (learned from a Duolingo screenshot). Orientation is auto-detected.
- `stockfish/` + `uci.js`: Stockfish 19 Lite finds the candidate moves.
- `style.js`: re-orders those candidates for the aggressive style.
- `tactics.js`, `names.js`, `openings.js`: move labels, played-move detection and opening names
  ([lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0).
- `engine.js`: own legal-move generator (perft-verified) + alpha-beta search, used if Stockfish fails.
- Castling rights are guessed from king/rook home squares; en passant from the last move.

## Licence
MIT, except the unmodified files in `stockfish/`, which are GPL-3.0 (see `stockfish/README.md`).

## If it misreads
Piece art or theme changed -> templates in `templates.js` no longer match. Send a new screenshot of a
fresh game and regenerate them.
