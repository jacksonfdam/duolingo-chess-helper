// Page side: board-region selection + arrow overlay. No game data leaves the page.
(function () {
  if (window.__chessHelperLoaded) return;
  window.__chessHelperLoaded = true;

  const key = () => `rect:${location.hostname}:${innerWidth}x${innerHeight}`;
  let lastDraw = null;
  let canvas = null;

  async function getRect() {
    const o = await chrome.storage.local.get(key());
    return o[key()] || null;
  }

  function ensureCanvas() {
    if (canvas && canvas.isConnected) return canvas;
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646;';
    document.documentElement.appendChild(canvas);
    return canvas;
  }

  function clearArrows() {
    lastDraw = null;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }

  function sqCenter(sq, rect, flipped) {
    const file = sq.charCodeAt(0) - 97, rank = +sq[1] - 1;
    const col = flipped ? 7 - file : file, row = flipped ? rank : 7 - rank;
    const s = rect.size / 8;
    return [rect.x + (col + 0.5) * s, rect.y + (row + 0.5) * s, s];
  }

  function drawArrow(ctx, from, to, s, color, width, label) {
    const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const head = s * 0.34, sx = from[0] + ux * s * 0.25, sy = from[1] + uy * s * 0.25;
    const ex = to[0] - ux * s * 0.12, ey = to[1] - uy * s * 0.12;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex - ux * head * 0.6, ey - uy * head * 0.6); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - ux * head - uy * head * 0.55, ey - uy * head + ux * head * 0.55);
    ctx.lineTo(ex - ux * head + uy * head * 0.55, ey - uy * head - ux * head * 0.55);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
    ctx.font = `bold ${Math.round(s * 0.22)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText(label, to[0], to[1]); ctx.fillText(label, to[0], to[1]);
  }

  function draw(arrows, flipped, rect) {
    lastDraw = { arrows, flipped, rect };
    const c = ensureCanvas(), dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const colors = ['rgba(88,204,2,.92)', 'rgba(255,200,0,.85)', 'rgba(255,140,40,.8)'];
    // draw weaker lines first so the best one is on top
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i];
      const f = sqCenter(a.from, rect, flipped), t = sqCenter(a.to, rect, flipped);
      drawArrow(ctx, f, t, f[2], colors[i] || colors[2], f[2] * (i === 0 ? 0.16 : 0.1), String(i + 1));
    }
  }

  window.addEventListener('resize', () => { if (lastDraw) clearArrows(); });

  function select() {
    return new Promise((resolve) => {
      const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:rgba(0,0,0,.25);';
      const tip = document.createElement('div');
      tip.textContent = 'Drag from the board\u2019s top-left corner to its bottom-right corner (Esc cancels)';
      tip.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);background:#131f24;color:#fff;font:600 14px sans-serif;padding:8px 14px;border-radius:8px;border:2px solid #58cc02;';
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;border:2px solid #58cc02;background:rgba(88,204,2,.12);display:none;';
      ov.append(tip, box); document.documentElement.appendChild(ov);
      let sx = 0, sy = 0, drag = false;
      const done = (r) => { ov.remove(); window.removeEventListener('keydown', onKey, true); resolve(r); };
      const onKey = (e) => { if (e.key === 'Escape') done(null); };
      window.addEventListener('keydown', onKey, true);
      ov.addEventListener('mousedown', (e) => { drag = true; sx = e.clientX; sy = e.clientY; box.style.display = 'block'; e.preventDefault(); });
      ov.addEventListener('mousemove', (e) => {
        if (!drag) return;
        const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
        Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - sx) + 'px', height: Math.abs(e.clientY - sy) + 'px' });
      });
      ov.addEventListener('mouseup', (e) => {
        if (!drag) return;
        const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
        if (w < 80 || h < 80) return done(null);
        done({ x: Math.min(sx, e.clientX), y: Math.min(sy, e.clientY), size: (w + h) / 2 });
      });
    });
  }

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    (async () => {
      if (msg.type === 'info') send({ innerWidth, innerHeight, dpr: devicePixelRatio, rect: await getRect() });
      else if (msg.type === 'select') {
        const r = await select();
        if (r) await chrome.storage.local.set({ [key()]: r });
        send({ rect: r });
      } else if (msg.type === 'arrows') { draw(msg.arrows, msg.flipped, msg.rect); send({ ok: true }); }
      else if (msg.type === 'clear') { clearArrows(); send({ ok: true }); }
      else if (msg.type === 'hide' || msg.type === 'show') {
        // Hide arrows while a screenshot is taken so they do not corrupt the board reading.
        if (canvas) canvas.style.visibility = msg.type === 'hide' ? 'hidden' : 'visible';
        setTimeout(() => send({ ok: true }), 60); // not rAF: it never fires in background tabs
      }
      else send({});
    })();
    return true;
  });
})();
