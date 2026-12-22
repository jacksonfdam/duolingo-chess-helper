(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const statusEl = $('status'), movesEl = $('moves');
  let skin = 'duolingo', lastSkin = 'chesscom_classic';
  let auto = false, busy = false, busySince = 0, timer = null;
  let worker = null, reqId = 0;
  let arrowsShown = false;
  let lastKey = null, pendingKey = null, prevBoard = null, lastAnalysedKey = null;

  function setStatus(text, cls) { statusEl.textContent = text; statusEl.className = cls || ''; }

  async function tab() {
    const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!t) throw new Error('No active tab');
    let u; try { u = new URL(t.url); } catch (_) { throw new Error('This tab has no readable address.'); }
    const host = u.hostname;
    if (/(^|\.)duolingo\.com$/.test(host)) skin = 'duolingo';
    else if (/(^|\.)chess\.com$/.test(host) && /^\/play\/computer(\/|$)/.test(u.pathname)) skin = 'chesscom'
    else if (/(^|\.)chess\.com$/.test(host) && /^\/game(\/|$)/.test(u.pathname)) skin = 'chesscom'
    else throw new Error('Only works on Duolingo matches and Chess.com bot games (chess.com/play/computer).');
    return t;
  }
  // Send to the page; if the content script is missing (tab opened before install), inject it and retry.
  async function send(tabId, msg) {
    const call = () => Promise.race([chrome.tabs.sendMessage(tabId, msg), new Promise((_, rej) => setTimeout(() => rej(new Error('page did not answer')), msg.type === 'select' ? 120000 : 3000))]);
    try { return await call(); } catch (_) { /* fall through */ }
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      return await call();
    } catch (e) { lastSendError = String(e && e.message || e); return null; }
  }
  let lastSendError = '';
  const unreachable = async () => {
    const t = await tab().catch(() => null);
    const host = t && t.url ? new URL(t.url).host : 'unknown';
    return `Cannot reach the page (${host}). ${lastSendError}`;
  };

  async function capture(t) {
    const url = await chrome.tabs.captureVisibleTab(t.windowId, { format: 'png' });
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, bmp.width, bmp.height);
  }

  function runEngine(fen) {
    if (worker) worker.terminate();
    worker = new Worker('engine-worker.js');
    const id = ++reqId, w = worker;
    return new Promise((res, rej) => {
      w.onmessage = (e) => (e.data.id === id ? (e.data.error ? rej(new Error(e.data.error)) : res(e.data.result)) : null);
      w.onerror = (e) => rej(new Error(e.message));
      w.postMessage({ id, fen, opts: { lines: +$('lines').value, timeMs: +$('time').value, maxDepth: 9 } });
    });
  }

  const keyOf = (board) => Object.keys(board).sort().map((s) => s + board[s].color + board[s].type).join(',');

  // Who just moved, from the squares whose content changed to a piece.
  function moverAndEp(prev, cur) {
    if (!prev) return { mover: null, ep: null };
    const colors = new Set(); let ep = null;
    for (const sq of Object.keys(cur)) {
      const a = prev[sq], b = cur[sq];
      if (!a || a.color !== b.color || a.type !== b.type) colors.add(b.color);
    }
    if (colors.size !== 1) return { mover: null, ep: null };
    const mover = [...colors][0];
    for (const f of 'abcdefgh') {
      const [r0, r1, rm] = mover === 'w' ? [2, 4, 3] : [7, 5, 6];
      if (prev[f + r0] && prev[f + r0].type === 'P' && !cur[f + r0] && cur[f + r1] && cur[f + r1].type === 'P' && !prev[f + r1]) ep = f + rm;
    }
    return { mover, ep };
  }

  function drawDebug(img, rect, grid) {
    const c = $('dbg'), ctx = c.getContext('2d');
    const t = new OffscreenCanvas(img.width, img.height); t.getContext('2d').putImageData(img, 0, 0);
    ctx.drawImage(t, rect.x, rect.y, rect.size, rect.size, 0, 0, 320, 320);
    ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) {
      const p = grid[r][q]; if (!p) continue;
      ctx.fillStyle = p.color === 'w' ? '#ff4b4b' : '#58cc02';
      ctx.fillText(p.type, q * 40 + 20, r * 40 + 20);
    }
  }

  function showMoves(res) {
    movesEl.innerHTML = '';
    res.moves.forEach((m) => {
      const li = document.createElement('li');
      const ev = m.mate != null ? `mate in ${Math.abs(m.mate)}${m.mate < 0 ? ' (against)' : ''}` : (m.cp >= 0 ? '+' : '') + (m.cp / 100).toFixed(2);
      li.innerHTML = `<span class="n"></span><span class="san"></span><span class="ev"></span>`;
      li.querySelector('.n').textContent = movesEl.children.length + 1;
      li.querySelector('.san').textContent = m.san;
      li.querySelector('.ev').textContent = `${m.from}\u2192${m.to}  ${ev}  d${m.depth}`;
      movesEl.appendChild(li);
    });
  }

  async function cycle(force) {
    if (busy && Date.now() - busySince < 20000) return;
    busy = true; busySince = Date.now();
    try {
      const t = await tab();
      const info = await send(t.id, { type: 'info' });
      if (!info) { setStatus(await unreachable(), 'err'); return; }
      if (!info.rect) { setStatus('Select the board first.', 'warn'); return; }
      let img;
      if (arrowsShown) await send(t.id, { type: 'hide' });
      try { img = await capture(t); } finally { if (arrowsShown) send(t.id, { type: 'show' }); }
      const k = img.width / info.innerWidth;
      const rect = { x: info.rect.x * k, y: info.rect.y * k, size: info.rect.size * k };
      const skins = skin === 'chesscom' ? [lastSkin, ...['chesscom_classic', 'chesscom'].filter((s) => s !== lastSkin)] : ['duolingo'];
      const read = ChessVision.readBoardBest(img, rect.x, rect.y, rect.size, skins);
      if (!read) { setStatus('No piece templates for this site.', 'err'); return; }
      lastSkin = read.skin;
      const grid = read.grid;
      drawDebug(img, rect, grid);
      const pos = ChessVision.gridToPosition(grid);
      const key = keyOf(pos.board);

      if (!force) {
        if (key !== pendingKey) { pendingKey = key; return; } // wait until two identical reads (piece animation)
        if (key === lastKey) return; // nothing new
      }
      pendingKey = key;

      const chk = ChessVision.boardToFen(pos.board, 'w');
      if (!chk.ok) { await send(t.id, { type: 'clear' }); arrowsShown = false; movesEl.innerHTML = ''; setStatus(`Board not read correctly (kings found: white ${chk.kw}, black ${chk.kb}). Re-select the board.`, 'err'); return; }

      const { mover, ep } = moverAndEp(prevBoard, pos.board);
      const who = $('who').value;
      let side;
      if (who === 'bottom') side = pos.bottom; else if (who === 'top') side = pos.bottom === 'w' ? 'b' : 'w';
      else side = force || !mover ? pos.bottom : (mover === 'w' ? 'b' : 'w');

      lastKey = key; prevBoard = pos.board;
      const mine = side === pos.bottom;
      if (who === 'auto' && !force && !mine) {
        movesEl.innerHTML = ''; await send(t.id, { type: 'clear' }); arrowsShown = false;
        setStatus('Opponent\u2019s turn\u2026', 'warn'); return;
      }
      const { fen } = ChessVision.boardToFen(pos.board, side, null, ep && ((side === 'w') === (ep[1] === '6')) ? ep : null);
      $('fen').textContent = fen;
      setStatus('Thinking\u2026', 'warn');
      const res = await runEngine(fen);
      lastAnalysedKey = key;
      if (!res.moves.length) { setStatus('No legal moves (game over?).', 'warn'); movesEl.innerHTML = ''; await send(t.id, { type: 'clear' }); arrowsShown = false; return; }
      showMoves(res);
      setStatus(`${side === 'w' ? 'White' : 'Black'} to move${res.inCheck ? ' (in check)' : ''}. Best: ${res.moves[0].san}`, 'ok');
      await send(t.id, { type: 'arrows', arrows: res.moves.map((m) => ({ from: m.from, to: m.to })), flipped: pos.flipped, rect: info.rect });
      arrowsShown = true;
    } catch (e) {
      const msg = String(e && e.message || e);
      if (/permission/i.test(msg)) {
        const has = await chrome.permissions.contains({ origins: ['<all_urls>'] });
        $('grant').style.display = '';
        setStatus(`Screenshot permission missing (all-sites access granted: ${has}). Click \u201cGrant screenshot access\u201d. If that does nothing: chrome://extensions -> this extension -> Details -> Site access -> \u201cOn all sites\u201d.`, 'err');
      } else setStatus('Error: ' + msg, 'err');
    } finally { busy = false; }
  }

  $('select').onclick = async () => {
    const t = await tab();
    setStatus('Switch to the page and drag over the board\u2026', 'warn');
    const r = await send(t.id, { type: 'select' });
    if (r && r.rect) { lastKey = pendingKey = prevBoard = null; setStatus('Board saved. Click \u201cAnalyse now\u201d or turn Auto on.', 'ok'); }
    else setStatus(r ? 'Selection cancelled.' : await unreachable(), r ? 'warn' : 'err');
  };
  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;
  $('grant').onclick = async () => {
    const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
    if (ok) { $('grant').style.display = 'none'; setStatus('Access granted. Click Analyse now.', 'ok'); }
    else setStatus('Access not granted.', 'err');
  };
  $('analyse').onclick = () => cycle(true);
  $('auto').onclick = () => {
    auto = !auto;
    $('auto').textContent = 'Auto: ' + (auto ? 'on' : 'off');
    clearInterval(timer);
    if (auto) { lastKey = pendingKey = null; timer = setInterval(() => cycle(false), 900); cycle(false); }
  };
})();
