/* Cloud Climb: browser glue. Input, drawing and screens. Logic lives in game.js. */
(function () {
  'use strict';
  const CC = window.CloudClimb;
  const W = CC.WIDTH;
  const H = CC.HEIGHT;
  const STEP = 1 / 120; // fixed physics step for consistent jumps on any monitor

  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const hud = $('hud');
  const hudTime = $('hud-time');
  const hudScore = $('hud-score');
  const screenStart = $('screen-start');
  const screenOver = $('screen-over');
  const nameForm = $('name-form');
  const nameInput = $('name-input');
  const overMsg = $('over-msg');
  const btnNext = $('btn-next');

  // localStorage can throw (private mode, blocked storage): fall back to memory.
  const storage = (function () {
    try {
      const k = '__cc_test__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return window.localStorage;
    } catch (e) {
      const mem = {};
      return {
        getItem: (k) => (k in mem ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); },
        removeItem: (k) => { delete mem[k]; },
      };
    }
  })();

  let board = CC.loadLeaderboard(storage);
  let mode = 'start'; // 'start' | 'playing' | 'over'
  let game = null;
  let overAt = 0;
  let bounceSquash = 0;
  let lastBounces = 0;

  // ---------- Input ----------
  const keys = { left: false, right: false };
  const touches = new Map(); // pointerId -> 'left' | 'right'

  function input() {
    let left = keys.left;
    let right = keys.right;
    for (const side of touches.values()) {
      if (side === 'left') left = true;
      else right = true;
    }
    return { left, right };
  }

  window.addEventListener('keydown', (e) => {
    if (e.target === nameInput) return; // let the player type their name
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { keys.left = true; e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { keys.right = true; e.preventDefault(); }
    if (mode === 'start' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); startGame(); }
    if (mode === 'start' && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      if (window.confirm('Clear the Cloud Climb leaderboard?')) {
        CC.clearLeaderboard(storage);
        board = [];
        renderBoard($('board-start'), -1);
      }
    }
    if (mode === 'over' && nameForm.classList.contains('hidden') &&
        (e.key === ' ' || e.key === 'Enter') && performance.now() - overAt > 1000) {
      e.preventDefault();
      showStart();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
  });
  window.addEventListener('blur', () => { keys.left = keys.right = false; touches.clear(); });

  function sideOf(e) {
    const r = canvas.getBoundingClientRect();
    return e.clientX - r.left < r.width / 2 ? 'left' : 'right';
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    e.preventDefault();
    touches.set(e.pointerId, sideOf(e));
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, sideOf(e));
  });
  const endTouch = (e) => touches.delete(e.pointerId);
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- Screens ----------
  function renderBoard(ol, highlight) {
    ol.textContent = '';
    if (board.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No scores yet. Be the first!';
      ol.appendChild(li);
      return;
    }
    board.forEach((entry, i) => {
      const li = document.createElement('li');
      if (i === highlight) li.className = 'me';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = entry.name; // textContent: names are never parsed as HTML
      const score = document.createElement('span');
      score.className = 'score';
      score.textContent = entry.score + ' m';
      li.append(name, score);
      ol.appendChild(li);
    });
  }

  function showStart() {
    mode = 'start';
    game = null;
    touches.clear();
    keys.left = keys.right = false;
    hud.classList.add('hidden');
    screenOver.classList.add('hidden');
    screenStart.classList.remove('hidden');
    renderBoard($('board-start'), -1);
    $('btn-start').focus();
  }

  function startGame() {
    game = CC.createGame();
    lastBounces = 0;
    mode = 'playing';
    screenStart.classList.add('hidden');
    screenOver.classList.add('hidden');
    hud.classList.remove('hidden');
    document.activeElement && document.activeElement.blur();
  }

  function endGame() {
    mode = 'over';
    overAt = performance.now();
    touches.clear();
    hud.classList.add('hidden');
    $('over-title').textContent = game.endReason === 'fell' ? 'You fell!' : "Time's up!";
    $('over-score').textContent = game.score;
    overMsg.textContent = '';
    screenOver.classList.remove('hidden');
    if (CC.qualifies(board, game.score)) {
      nameForm.classList.remove('hidden');
      btnNext.classList.add('hidden');
      nameInput.value = '';
      renderBoard($('board-over'), -1);
      setTimeout(() => nameInput.focus(), 50);
    } else {
      nameForm.classList.add('hidden');
      btnNext.classList.remove('hidden');
      overMsg.textContent = game.score > 0 ? 'Not quite top 10. Try again!' : 'Give it another go!';
      renderBoard($('board-over'), -1);
    }
  }

  nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = CC.addScore(board, nameInput.value, game.score);
    board = result.board;
    CC.saveLeaderboard(storage, board);
    nameInput.blur();
    nameForm.classList.add('hidden');
    btnNext.classList.remove('hidden');
    overMsg.textContent = 'You placed #' + (result.rank + 1) + '!';
    renderBoard($('board-over'), result.rank);
    btnNext.focus();
    overAt = performance.now();
  });

  $('btn-start').addEventListener('click', startGame);
  btnNext.addEventListener('click', showStart);

  // ---------- Drawing ----------
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(c1, c2, t) {
    return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' +
      Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')';
  }

  // Sky goes from daytime blue to dusk to space as you climb.
  const SKY = [
    { m: 0, top: [110, 195, 255], bottom: [200, 235, 255] },
    { m: 300, top: [255, 150, 120], bottom: [255, 215, 160] },
    { m: 700, top: [60, 40, 120], bottom: [180, 90, 140] },
    { m: 1200, top: [8, 10, 35], bottom: [30, 30, 80] },
  ];
  function skyAt(meters) {
    for (let i = 0; i < SKY.length - 1; i++) {
      const a = SKY[i];
      const b = SKY[i + 1];
      if (meters <= b.m) {
        const t = (meters - a.m) / (b.m - a.m);
        return { top: mix(a.top, b.top, t), bottom: mix(a.bottom, b.bottom, t), night: i >= 1 ? Math.max(0, (meters - 500) / 700) : 0 };
      }
    }
    const last = SKY[SKY.length - 1];
    return { top: mix(last.top, last.top, 1), bottom: mix(last.bottom, last.bottom, 1), night: 1 };
  }

  // Cheap hash for stable background decorations.
  function hash(n) {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }

  function drawBackground(cameraY, meters) {
    const sky = skyAt(meters);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky.top);
    g.addColorStop(1, sky.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Stars fade in high up
    if (sky.night > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, sky.night) + ')';
      const parallax = cameraY * 0.1;
      const band = Math.floor(parallax / 40);
      for (let b = band - 1; b < band + H / 40 + 1; b++) {
        for (let k = 0; k < 2; k++) {
          const sx = hash(b * 7 + k) * W;
          const sy = b * 40 + hash(b * 13 + k) * 40 - parallax;
          ctx.fillRect(sx, sy, 2, 2);
        }
      }
    }

    // Faint far-away clouds with parallax
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    const p = cameraY * 0.3;
    const row = Math.floor(p / 160);
    for (let r = row - 1; r < row + H / 160 + 2; r++) {
      const x = hash(r) * (W + 100) - 50;
      const y = r * 160 - p;
      puff(x, y, 70 + hash(r + 99) * 40, 16);
    }
  }

  function puff(x, y, w, h) {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.32, y + h * 0.1, w * 0.2, h * 0.75, 0, 0, Math.PI * 2);
    ctx.ellipse(x + w * 0.62, y - h * 0.05, w * 0.24, h * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCloud(c, cameraY) {
    const x = c.x;
    const y = c.y - cameraY;
    if (y < -60 || y > H + 40) return;
    // shadow
    ctx.fillStyle = 'rgba(30, 60, 110, 0.18)';
    puff(x + 3, y + 5, c.w, c.h);
    ctx.fillStyle = c.vx !== 0 ? '#ffeccf' : '#ffffff';
    puff(x, y, c.w, c.h);
  }

  function drawPlayer(p, cameraY, t) {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2 - cameraY;
    // squash on landing, stretch while rising fast
    const stretch = 1 + Math.max(-0.25, Math.min(0.15, -p.vy / 5000)) - bounceSquash;
    const sx = 1 / stretch;
    const sy = stretch;
    drawPlayerAt(cx, cy, p.w / 2, sx, sy, p.vx, t);
    // draw a ghost on the other side while wrapping
    if (cx < p.w) drawPlayerAt(cx + W, cy, p.w / 2, sx, sy, p.vx, t);
    if (cx > W - p.w) drawPlayerAt(cx - W, cy, p.w / 2, sx, sy, p.vx, t);
  }

  function drawPlayerAt(cx, cy, r, sx, sy, vx, t) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    // little propeller-leaf on top
    const spin = Math.sin(t * 25);
    ctx.fillStyle = '#3ccf8e';
    ctx.beginPath();
    ctx.ellipse(0, -r - 4, 12 * Math.abs(spin) + 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a9d6a';
    ctx.fillRect(-1.5, -r - 4, 3, 6);
    // body
    ctx.fillStyle = '#ff7a3d';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb28a';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.35, r * 0.22, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // eyes look where you're going
    const look = vx > 0 ? 3 : vx < 0 ? -3 : 0;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-6 + look, -3, 6, 0, Math.PI * 2);
    ctx.arc(6 + look, -3, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#12203a';
    ctx.beginPath();
    ctx.arc(-6 + look * 1.5, -2, 3, 0, Math.PI * 2);
    ctx.arc(6 + look * 1.5, -2, 3, 0, Math.PI * 2);
    ctx.fill();
    // smile
    ctx.strokeStyle = '#12203a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(look, 5, 5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  // Idle scene behind the start screen
  const demo = { cameraY: 0, t: 0 };

  function draw(now) {
    const t = now / 1000;
    if (game) {
      const meters = game.score;
      drawBackground(game.cameraY, meters);
      for (const c of game.clouds) drawCloud(c, game.cameraY);
      drawPlayer(game.player, game.cameraY, t);
    } else {
      demo.cameraY -= 0.4;
      drawBackground(demo.cameraY, 0);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 6; i++) {
        const y = ((i * 110 - demo.cameraY) % 660) - 40;
        puff(hash(i + Math.floor((i * 110 - demo.cameraY) / 660) * 6) * (W - 100), y, 100, 18);
      }
    }
  }

  // ---------- Resize (crisp on high-DPI screens) ----------
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Main loop ----------
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1; // tab was hidden; don't jump ahead

    if (mode === 'playing' && game) {
      acc += dt;
      const inp = input();
      while (acc >= STEP && game.status === 'playing') {
        CC.step(game, inp, STEP);
        acc -= STEP;
      }
      if (game.bounces !== lastBounces) {
        lastBounces = game.bounces;
        bounceSquash = 0.3;
      }
      hudTime.textContent = Math.ceil(game.timeLeft);
      hudScore.textContent = game.score + ' m';
      hud.classList.toggle('low', game.timeLeft <= 10);
      if (game.status === 'over') {
        acc = 0;
        endGame();
      }
    }
    bounceSquash = Math.max(0, bounceSquash - dt * 2);
    draw(now);
    requestAnimationFrame(frame);
  }

  showStart();
  requestAnimationFrame(frame);
})();
