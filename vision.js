// Reads a chess position from a screenshot of the board (no DOM access needed).
// Each square: find background colour, mask pixels that differ, keep largest blob,
// normalise by centroid/baseline/scale, then compare against learned templates.
(function (root) {
  'use strict';
  const G = 28;
  // Templates per site skin: { duolingo: {'w:K': bits}, chesscom: {...} }
  const TEMPL = {};
  function templFor(skin) {
    if (TEMPL[skin]) return TEMPL[skin];
    const out = {};
    for (const [k, v] of Object.entries((root.PIECE_TEMPLATES || {})[skin] || {})) {
      const a = new Uint8Array(G * G);
      for (let i = 0; i < G * G; i++) a[i] = v.charCodeAt(i) === 49 ? 1 : 0;
      out[k] = a;
    }
    return (TEMPL[skin] = out);
  }

  function modeBg(d, w, h) {
    const bins = new Map();
    for (let i = 0; i < w * h; i++) {
      const o = i * 4, key = ((d[o] >> 4) << 8) | ((d[o + 1] >> 4) << 4) | (d[o + 2] >> 4);
      const e = bins.get(key);
      if (e) { e.n++; e.r += d[o]; e.g += d[o + 1]; e.b += d[o + 2]; } else bins.set(key, { n: 1, r: d[o], g: d[o + 1], b: d[o + 2] });
    }
    let best = null;
    for (const e of bins.values()) if (!best || e.n > best.n) best = e;
    return [best.r / best.n, best.g / best.n, best.b / best.n];
  }

  function largestBlob(mask, w, h) {
    const seen = new Uint8Array(w * h);
    let best = null;
    const stack = [];
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || seen[i]) continue;
      const pts = [];
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const c = stack.pop(); pts.push(c);
        const x = c % w, y = (c / w) | 0;
        if (x > 0 && mask[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
        if (x < w - 1 && mask[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
        if (y > 0 && mask[c - w] && !seen[c - w]) { seen[c - w] = 1; stack.push(c - w); }
        if (y < h - 1 && mask[c + w] && !seen[c + w]) { seen[c + w] = 1; stack.push(c + w); }
      }
      if (!best || pts.length > best.length) best = pts;
    }
    return best;
  }

  // Per-skin reading parameters.
  //  tol: L1 distance from any empty-square colour that still counts as background
  //  inset: ignore this fraction of each cell edge (Chess.com squares have bevelled borders)
  //  lum: how to judge piece colour (mean or 90th-percentile brightness) against lumThr
  const SKINS = {
    duolingo: { tol: 30, inset: 0, lum: 'mean', lumThr: 140 },
    chesscom: { tol: 60, inset: 0.07, lum: 'p90', lumThr: 150 }, // 'Endgame Heroes' bot theme
    chesscom_classic: { tol: 45, inset: 0.05, lum: 'p90', lumThr: 150 }, // default Chess.com pieces
  };

  function cellData(img, cx0, cy0, cx1, cy1) {
    const W = img.width, src = img.data;
    cx0 = Math.max(0, cx0); cy0 = Math.max(0, cy0); cx1 = Math.min(W, cx1); cy1 = Math.min(img.height, cy1);
    const w = cx1 - cx0, h = cy1 - cy0;
    if (w < 8 || h < 8) return null;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const so = ((cy0 + y) * W + cx0) * 4;
      d.set(src.subarray(so, so + w * 4), y * w * 4);
    }
    return { d, w, h };
  }

  // Colours of empty squares (light, dark, highlights): the dominant colour of every cell, merged.
  function buildPalette(cells) {
    const pal = [];
    for (const c of cells) {
      if (!c) continue;
      const b = modeBg(c.d, c.w, c.h);
      if (!pal.some((p) => Math.abs(p[0] - b[0]) + Math.abs(p[1] - b[1]) + Math.abs(p[2] - b[2]) < 12)) pal.push(b);
    }
    return pal;
  }

  function cellFeature(c, s, pal, cfg) {
    if (!c) return null;
    const { d, w, h } = c;
    const ix = Math.round(w * cfg.inset), iy = Math.round(h * cfg.inset);
    const mask = new Uint8Array(w * h);
    let cnt = 0;
    for (let i = 0; i < w * h; i++) {
      const px = i % w, py = (i / w) | 0;
      if (px < ix || px >= w - ix || py < iy || py >= h - iy) continue;
      const o = i * 4;
      let best = 1e9;
      for (const p of pal) {
        const v = Math.abs(d[o] - p[0]) + Math.abs(d[o + 1] - p[1]) + Math.abs(d[o + 2] - p[2]);
        if (v < best) best = v;
      }
      if (best > cfg.tol) { mask[i] = 1; cnt++; }
    }
    if (cnt < 0.04 * w * h) return null;
    const pts = largestBlob(mask, w, h);
    if (!pts || pts.length < 0.04 * w * h) return null;
    let sx = 0, yb = 0, lum = 0;
    const ls = [];
    for (const p of pts) {
      const x = p % w, y = (p / w) | 0, o = p * 4, l = (d[o] + d[o + 1] + d[o + 2]) / 3;
      sx += x; if (y > yb) yb = y; lum += l; ls.push(l);
    }
    ls.sort((a, b) => a - b);
    const lumP90 = ls[Math.floor(0.9 * (ls.length - 1))];
    const xc = sx / pts.length, u = s / G;
    const acc = new Float32Array(G * G);
    for (const p of pts) {
      const x = p % w, y = (p / w) | 0;
      const gx = Math.floor(G / 2 + (x - xc) / u), gy = Math.floor(G - 2 - (yb - y) / u);
      if (gx >= 0 && gx < G && gy >= 0 && gy < G) acc[gy * G + gx]++;
    }
    const g = new Uint8Array(G * G), thr = u * u * 0.35;
    for (let i = 0; i < G * G; i++) g[i] = acc[i] > thr ? 1 : 0;
    return { g, lumMean: lum / pts.length, lumP90 };
  }

  function sim(a, b) {
    let best = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      let inter = 0, uni = 0;
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const av = a[y * G + x];
        const bx = x - dx, by = y - dy;
        const bv = bx >= 0 && bx < G && by >= 0 && by < G ? b[by * G + bx] : 0;
        if (av && bv) inter++;
        if (av || bv) uni++;
      }
      const v = inter / Math.max(1, uni);
      if (v > best) best = v;
    }
    return best;
  }

  // Similarity of a feature to every template of its colour: {type: score}
  function scores(f, skin) {
    const cfg = SKINS[skin], col = (cfg.lum === 'p90' ? f.lumP90 : f.lumMean) > cfg.lumThr ? 'w' : 'b', out = {};
    for (const [k, t] of Object.entries(templFor(skin))) if (k[0] === col) out[k[2]] = sim(f.g, t);
    return { col, out };
  }

  // Returns grid[8][8] of null | {color:'w'|'b', type:'PNBRQK', score} in screen order (row 0 = top).
  function readBoard(img, x0, y0, size, skin) {
    skin = skin || 'duolingo';
    const cfg = SKINS[skin];
    if (!Object.keys(templFor(skin)).length) throw new Error('No piece templates for ' + skin);
    const s = size / 8, cells = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      cells.push(cellData(img, Math.round(x0 + c * s), Math.round(y0 + r * s), Math.round(x0 + (c + 1) * s), Math.round(y0 + (r + 1) * s)));
    }
    const pal = buildPalette(cells);
    const items = [];
    cells.forEach((c, i) => {
      const f = cellFeature(c, s, pal, cfg);
      if (!f) return;
      const sc = scores(f, skin);
      let bt = null;
      for (const [t, v] of Object.entries(sc.out)) if (!bt || v > sc.out[bt]) bt = t;
      items.push({ i, col: sc.col, sc: sc.out, type: bt && sc.out[bt] >= 0.45 ? bt : null });
    });
    // Each side has exactly one king: fix misreads (e.g. king on a highlighted square read as a pawn).
    for (const col of ['w', 'b']) {
      const mine = items.filter((it) => it.col === col);
      const kings = mine.filter((it) => it.type === 'K').sort((a, b) => b.sc.K - a.sc.K);
      if (!kings.length) {
        const cand = mine.slice().sort((a, b) => b.sc.K - a.sc.K)[0];
        if (cand && cand.sc.K >= 0.3) cand.type = 'K';
      } else {
        for (const extra of kings.slice(1)) {
          let bt = null;
          for (const [t, v] of Object.entries(extra.sc)) if (t !== 'K' && (!bt || v > extra.sc[bt])) bt = t;
          extra.type = bt && extra.sc[bt] >= 0.45 ? bt : null;
        }
      }
    }
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (const it of items) if (it.type) grid[(it.i / 8) | 0][it.i % 8] = { color: it.col, type: it.type, score: it.sc[it.type] };
    return grid;
  }

  // Try several skins and keep the one that yields a legal-looking board (one king each, best match scores).
  function readBoardBest(img, x0, y0, size, skins) {
    let best = null;
    for (const skin of skins) {
      let grid;
      try { grid = readBoard(img, x0, y0, size, skin); } catch (_) { continue; }
      let kw = 0, kb = 0, n = 0, sum = 0;
      for (const row of grid) for (const p of row) {
        if (!p) continue;
        n++; sum += p.score;
        if (p.type === 'K') { if (p.color === 'w') kw++; else kb++; }
      }
      const score = (kw === 1 && kb === 1 ? 1000 : 0) + (n ? sum / n : 0) * 10 + n * 0.01;
      if (!best || score > best.score) best = { grid, skin, score };
    }
    return best;
  }

  // Resolve orientation, build FEN. `sideToMove`: 'w' | 'b' | null (null -> bottom side).
  function gridToPosition(grid, opts) {
    opts = opts || {};
    let wBottom = 0, bBottom = 0;
    for (let r = 4; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = grid[r][c]; if (!p) continue;
      if (p.color === 'w') wBottom++; else bBottom++;
    }
    const bottom = opts.bottom || (wBottom >= bBottom ? 'w' : 'b');
    const flipped = bottom === 'b';
    const board = {}; // 'e4' -> {color,type}
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = grid[r][c]; if (!p) continue;
      const file = flipped ? 7 - c : c, rank = flipped ? r : 7 - r;
      board['abcdefgh'[file] + (rank + 1)] = p;
    }
    return { board, flipped, bottom };
  }

  function boardToFen(board, side, castleOverride, ep) {
    let rows = [];
    let kw = 0, kb = 0;
    for (let rank = 8; rank >= 1; rank--) {
      let s = '', e = 0;
      for (const f of 'abcdefgh') {
        const p = board[f + rank];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        s += p.color === 'w' ? p.type : p.type.toLowerCase();
        if (p.type === 'K') { if (p.color === 'w') kw++; else kb++; }
      }
      if (e) s += e;
      rows.push(s);
    }
    const at = (sq, col, t) => board[sq] && board[sq].color === col && board[sq].type === t;
    let c = '';
    if (at('e1', 'w', 'K') && at('h1', 'w', 'R')) c += 'K';
    if (at('e1', 'w', 'K') && at('a1', 'w', 'R')) c += 'Q';
    if (at('e8', 'b', 'K') && at('h8', 'b', 'R')) c += 'k';
    if (at('e8', 'b', 'K') && at('a8', 'b', 'R')) c += 'q';
    return { fen: `${rows.join('/')} ${side} ${c || '-'} ${ep || '-'} 0 1`, ok: kw === 1 && kb === 1, kw, kb };
  }

  root.ChessVision = { readBoard, readBoardBest, gridToPosition, boardToFen };
})(typeof self !== 'undefined' ? self : globalThis);
