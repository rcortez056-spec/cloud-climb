/*
 * Cloud Climb: game logic.
 *
 * Everything in here is pure state + math, with no DOM or canvas, so it can be
 * tested with node:test. main.js draws the state and feeds in input.
 *
 * Works as a plain <script> (exposes window.CloudClimb) and as a CommonJS
 * module (for the tests). No build step needed.
 *
 * Coordinates: world units are pixels of a 400x600 view. y grows downward,
 * like canvas, so climbing means y gets smaller.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.CloudClimb = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const WIDTH = 400;
  const HEIGHT = 600;
  const GAME_SECONDS = 60;
  const GRAVITY = 1500; // px/s^2
  const JUMP_SPEED = 820; // px/s, apex is about 224px
  const MOVE_SPEED = 320; // px/s
  const CAMERA_LINE = HEIGHT * 0.4; // keep the player at 40% from the top
  const PLAYER_W = 34;
  const PLAYER_H = 34;
  const CLOUD_H = 18;
  const PX_PER_METER = 10;
  const LEADERBOARD_SIZE = 10;
  const LEADERBOARD_KEY = 'cloudClimb.leaderboard.v1';
  const NAME_MAX = 10;

  /** Small seeded RNG (mulberry32) so runs and tests are reproducible. */
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** How difficult things are at a given climbed height (0..1). */
  function difficulty(heightPx) {
    return Math.min(1, Math.max(0, heightPx / 12000));
  }

  /** Vertical gap to the next cloud. Always reachable (< jump apex). */
  function cloudGap(heightPx, rand) {
    const d = difficulty(heightPx);
    const min = 60 + d * 70; // 60 -> 130
    const max = 95 + d * 85; // 95 -> 180
    return min + (max - min) * rand();
  }

  function makeCloud(y, heightPx, rand) {
    const d = difficulty(heightPx);
    const w = 110 - d * 45 + rand() * 20; // clouds shrink as you climb
    const x = rand() * (WIDTH - w);
    const moving = rand() < d * 0.6;
    const vx = moving ? (rand() < 0.5 ? -1 : 1) * (40 + rand() * 60 * d) : 0;
    return { x, y, w, h: CLOUD_H, vx };
  }

  function createGame(seed) {
    const rand = createRng(seed === undefined ? Date.now() : seed);
    const groundY = HEIGHT - 60;
    const player = {
      x: WIDTH / 2 - PLAYER_W / 2,
      y: groundY - PLAYER_H,
      vx: 0,
      vy: -JUMP_SPEED,
      w: PLAYER_W,
      h: PLAYER_H,
    };
    const state = {
      rand,
      player,
      clouds: [{ x: 40, y: groundY, w: WIDTH - 80, h: CLOUD_H, vx: 0 }],
      startY: player.y,
      cameraY: 0,
      nextCloudY: groundY,
      maxHeight: 0,
      score: 0,
      timeLeft: GAME_SECONDS,
      status: 'playing', // 'playing' | 'over'
      endReason: null, // 'time' | 'fell'
      bounces: 0,
    };
    spawnClouds(state);
    return state;
  }

  function spawnClouds(state) {
    const limit = state.cameraY - HEIGHT; // keep one screen of clouds ready above
    while (state.nextCloudY > limit) {
      const heightPx = state.startY - state.nextCloudY;
      const y = state.nextCloudY - cloudGap(heightPx, state.rand);
      state.clouds.push(makeCloud(y, heightPx, state.rand));
      state.nextCloudY = y;
    }
    const bottom = state.cameraY + HEIGHT + 50;
    state.clouds = state.clouds.filter((c) => c.y < bottom);
  }

  function heightToMeters(px) {
    return Math.max(0, Math.floor(px / PX_PER_METER));
  }

  /**
   * Advance the game by dt seconds.
   * input: { left: boolean, right: boolean }
   */
  function step(state, input, dt) {
    if (state.status !== 'playing') return state;
    const p = state.player;
    const dir = (input && input.right ? 1 : 0) - (input && input.left ? 1 : 0);

    // Timer
    state.timeLeft = Math.max(0, state.timeLeft - dt);

    // Moving clouds bounce off the walls
    for (const c of state.clouds) {
      if (c.vx === 0) continue;
      c.x += c.vx * dt;
      if (c.x < 0) { c.x = 0; c.vx = -c.vx; }
      if (c.x + c.w > WIDTH) { c.x = WIDTH - c.w; c.vx = -c.vx; }
    }

    // Player physics
    p.vx = dir * MOVE_SPEED;
    p.x += p.vx * dt;
    // Wrap around the sides
    if (p.x + p.w / 2 < 0) p.x += WIDTH;
    if (p.x + p.w / 2 > WIDTH) p.x -= WIDTH;

    const prevBottom = p.y + p.h;
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;
    const bottom = p.y + p.h;

    // Land on a cloud only while falling and only from above
    if (p.vy > 0) {
      for (const c of state.clouds) {
        const overlapsX = p.x + p.w * 0.8 > c.x && p.x + p.w * 0.2 < c.x + c.w;
        if (overlapsX && prevBottom <= c.y && bottom >= c.y) {
          p.y = c.y - p.h;
          p.vy = -JUMP_SPEED;
          state.bounces += 1;
          break;
        }
      }
    }

    // Camera only goes up
    if (p.y < state.cameraY + CAMERA_LINE) {
      state.cameraY = p.y - CAMERA_LINE;
    }

    // Score is the best height reached
    const height = state.startY - p.y;
    if (height > state.maxHeight) state.maxHeight = height;
    state.score = heightToMeters(state.maxHeight);

    spawnClouds(state);

    if (p.y > state.cameraY + HEIGHT) {
      state.status = 'over';
      state.endReason = 'fell';
    } else if (state.timeLeft <= 0) {
      state.status = 'over';
      state.endReason = 'time';
    }
    return state;
  }

  // ---------- Leaderboard ----------

  function sanitizeName(raw) {
    const clean = String(raw == null ? '' : raw)
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, NAME_MAX)
      .trim();
    return clean || 'PLAYER';
  }

  function isValidEntry(e) {
    return (
      e !== null &&
      typeof e === 'object' &&
      typeof e.name === 'string' &&
      Number.isFinite(e.score) &&
      e.score >= 0
    );
  }

  function sortBoard(board) {
    // Higher score first; on ties, whoever got there first stays ahead.
    return board
      .map((e, i) => ({ e, i }))
      .sort((a, b) => b.e.score - a.e.score || a.i - b.i)
      .map((x) => x.e);
  }

  function qualifies(board, score) {
    if (!(score > 0)) return false;
    if (board.length < LEADERBOARD_SIZE) return true;
    return score > board[board.length - 1].score;
  }

  /** Returns { board, rank } where rank is 0-based, or -1 if it didn't make it. */
  function addScore(board, name, score) {
    if (!qualifies(board, score)) return { board: board.slice(), rank: -1 };
    const entry = { name: sanitizeName(name), score: Math.floor(score) };
    const next = sortBoard(board.concat([entry])).slice(0, LEADERBOARD_SIZE);
    return { board: next, rank: next.indexOf(entry) };
  }

  function loadLeaderboard(storage) {
    try {
      const raw = storage && storage.getItem(LEADERBOARD_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid = parsed
        .filter(isValidEntry)
        .map((e) => ({ name: sanitizeName(e.name), score: Math.floor(e.score) }));
      return sortBoard(valid).slice(0, LEADERBOARD_SIZE);
    } catch (err) {
      return [];
    }
  }

  function saveLeaderboard(storage, board) {
    try {
      storage.setItem(LEADERBOARD_KEY, JSON.stringify(board));
      return true;
    } catch (err) {
      return false;
    }
  }

  function clearLeaderboard(storage) {
    try {
      storage.removeItem(LEADERBOARD_KEY);
      return true;
    } catch (err) {
      return false;
    }
  }

  return {
    WIDTH,
    HEIGHT,
    GAME_SECONDS,
    GRAVITY,
    JUMP_SPEED,
    MOVE_SPEED,
    LEADERBOARD_SIZE,
    LEADERBOARD_KEY,
    NAME_MAX,
    createRng,
    cloudGap,
    createGame,
    step,
    heightToMeters,
    sanitizeName,
    qualifies,
    addScore,
    loadLeaderboard,
    saveLeaderboard,
    clearLeaderboard,
  };
});
