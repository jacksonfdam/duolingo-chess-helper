# Contributing

Thanks for taking an interest. This is a small, local-only practice aid, so the bar for changes is
simple: keep it small, keep it local, keep it working.

## Scope

- The extension is for **Duolingo matches and Chess.com bot games** (`chess.com/play/computer`).
- Support for live games against other people will not be accepted. The URL gating in `panel.js`
  is deliberate and must not be loosened.
- No network calls, no analytics, no runtime dependencies. Everything runs in the browser.

## Setup

1. Clone the repo.
2. Open `chrome://extensions`, enable **Developer mode**, then **Load unpacked** and pick the folder.
3. After editing code, click the reload icon on the extension card and reload the game tab.

There is no build step. Files are plain JavaScript loaded as is.

## How it is laid out

- `engine.js`, `engine-worker.js`: move generation and search, run in a Web Worker.
- `vision.js`, `templates.js`: read the board from a screenshot using per-skin piece templates.
- `content.js`: board selection and arrow overlay on the page.
- `panel.html`, `panel.js`: side panel UI and the analysis loop.
- `manifest.json`, `background.js`: MV3 manifest and service worker.

## Changing the engine

Move generation must stay correct. If you touch `engine.js`, check it with perft against known
positions and mention the results in your pull request:

| Position | Depth | Nodes |
|----------|-------|-------|
| Start position | 4 | 197281 |
| Kiwipete (`r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -`) | 3 | 97862 |

## Adding a board theme (skin)

Piece recognition uses templates learned from screenshots, so a new theme needs:

1. A screenshot of the **starting position** with the extension's arrows hidden or not yet drawn.
2. A new entry in `SKINS` in `vision.js` and matching templates in `templates.js`.
3. A check that the existing skins still read their boards correctly.

Please open an issue with the screenshot first if you are not sure how to generate the templates.

## Pull requests

- One focused change per commit, each self-contained. Prefer several small commits to one large one.
- Write commit messages in English, in the imperative ("Fix king detection on highlighted squares").
- Describe what you tested and on which site and theme.
- Do not commit screenshots that show usernames, ratings or other personal details.

## Reporting bugs

Open an issue with the site, the board theme, whether you were playing white or black, the FEN
shown under **Debug** in the side panel, and a screenshot with personal details removed.

## License

By contributing you agree that your work is released under the [MIT License](LICENSE).
