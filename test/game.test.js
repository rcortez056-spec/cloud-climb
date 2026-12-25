'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const CC = require('../game.js');

const DT = 1 / 120;
const NONE = { left: false, right: false };

function run(game, seconds, input = NONE) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps && game.status === 'playing'; i++) CC.step(game, input, DT);
  return game;
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

test('new game starts with a full timer, zero score and clouds above the player', () => {
  const g = CC.createGame(1);
  assert.equal(g.status, 'playing');
  assert.equal(g.timeLeft, CC.GAME_SECONDS);
  assert.equal(g.score, 0);
  assert.ok(g.clouds.length > 5);
  assert.ok(g.clouds.some((c) => c.y < g.player.y), 'expected clouds above the player');
});

test('same seed gives the same level', () => {
  const a = CC.createGame(42);
  const b = CC.createGame(42);
  assert.deepEqual(
    a.clouds.map((c) => [c.x, c.y, c.w]),
    b.clouds.map((c) => [c.x, c.y, c.w]),
  );
});

test('cloud gaps are always smaller than the jump height', () => {
  const apex = (CC.JUMP_SPEED * CC.JUMP_SPEED) / (2 * CC.GRAVITY);
  const rand = CC.createRng(7);
  for (const h of [0, 1000, 5000, 12000, 100000]) {
    for (let i = 0; i < 200; i++) assert.ok(CC.cloudGap(h, rand) < apex - 20);
  }
});

test('player bounces off the starting cloud instead of falling through', () => {
  const g = CC.createGame(3);
  run(g, 3);
  assert.equal(g.status, 'playing');
  assert.ok(g.bounces >= 2, `expected bounces, got ${g.bounces}`);
});

test('player only lands on clouds when falling (passes up through them)', () => {
  const g = CC.createGame(3);
  const p = g.player;
  g.clouds = [{ x: 0, y: p.y - 5, w: CC.WIDTH, h: 18, vx: 0 }];
  p.vy = -CC.JUMP_SPEED;
  CC.step(g, NONE, DT);
  assert.ok(p.vy < 0, 'still rising');
  assert.equal(g.bounces, 0);
});

test('timer counts down and the game ends when it hits zero', () => {
  const g = CC.createGame(5);
  run(g, 1);
  assert.ok(Math.abs(g.timeLeft - (CC.GAME_SECONDS - 1)) < 0.01);
  // Keep the player safe on a floor so only the timer can end the game.
  g.clouds.push({ x: -1000, y: g.player.y + g.player.h + 1, w: 5000, h: 18, vx: 0 });
  g.timeLeft = 0.05;
  run(g, 1);
  assert.equal(g.status, 'over');
  assert.equal(g.endReason, 'time');
  assert.equal(g.timeLeft, 0);
});

test('falling below the screen ends the game', () => {
  const g = CC.createGame(5);
  g.clouds = [];
  run(g, 5);
  assert.equal(g.status, 'over');
  assert.equal(g.endReason, 'fell');
});

test('step does nothing after the game is over', () => {
  const g = CC.createGame(5);
  g.status = 'over';
  const before = JSON.stringify(g.player);
  CC.step(g, { left: true, right: false }, DT);
  assert.equal(JSON.stringify(g.player), before);
});

test('arrow input moves the player and the screen wraps', () => {
  const g = CC.createGame(9);
  const x0 = g.player.x;
  CC.step(g, { left: false, right: true }, DT);
  assert.ok(g.player.x > x0);
  g.player.x = CC.WIDTH - 1;
  CC.step(g, { left: false, right: true }, DT);
  assert.ok(g.player.x < CC.WIDTH / 2, 'wrapped to the left side');
});

test('score tracks the best height and never goes down', () => {
  const g = CC.createGame(11);
  let best = 0;
  for (let i = 0; i < 600 && g.status === 'playing'; i++) {
    CC.step(g, NONE, DT);
    assert.ok(g.score >= best);
    best = g.score;
  }
  assert.ok(best > 0);
  assert.equal(CC.heightToMeters(-50), 0);
  assert.equal(CC.heightToMeters(125), 12);
});

test('a simple bot that steers toward the next cloud climbs and survives the full minute', () => {
  const g = CC.createGame(2026);
  const steps = Math.round(CC.GAME_SECONDS / DT) + 10;
  for (let i = 0; i < steps && g.status === 'playing'; i++) {
    const p = g.player;
    const feet = p.y + p.h;
    // target: lowest cloud above the feet while rising, closest below while falling
    const candidates = g.clouds.filter((c) => (p.vy < 0 ? c.y < feet - 10 : c.y >= feet));
    candidates.sort((a, b) => (p.vy < 0 ? b.y - a.y : a.y - b.y));
    const target = candidates[0];
    let input = NONE;
    if (target) {
      const cx = target.x + target.w / 2;
      const px = p.x + p.w / 2;
      if (cx < px - 8) input = { left: true, right: false };
      else if (cx > px + 8) input = { left: false, right: true };
    }
    CC.step(g, input, DT);
  }
  assert.equal(g.status, 'over');
  assert.equal(g.endReason, 'time', 'bot should survive until the timer runs out');
  assert.ok(g.score > 50, `bot only reached ${g.score} m (${g.endReason})`);
});

test('sanitizeName cleans up names', () => {
  assert.equal(CC.sanitizeName('  ada  '), 'ADA');
  assert.equal(CC.sanitizeName('<script>x</script>'), 'SCRIPTXSCR');
  assert.equal(CC.sanitizeName('a    b'), 'A B');
  assert.equal(CC.sanitizeName(''), 'PLAYER');
  assert.equal(CC.sanitizeName(null), 'PLAYER');
  assert.equal(CC.sanitizeName('!!!'), 'PLAYER');
  assert.ok(CC.sanitizeName('x'.repeat(50)).length <= CC.NAME_MAX);
});

test('leaderboard keeps the top 10 sorted, highest first', () => {
  let board = [];
  for (let s = 1; s <= 15; s++) board = CC.addScore(board, 'P' + s, s * 10).board;
  assert.equal(board.length, CC.LEADERBOARD_SIZE);
  assert.equal(board[0].score, 150);
  assert.equal(board[9].score, 60);
  for (let i = 1; i < board.length; i++) assert.ok(board[i - 1].score >= board[i].score);
});

test('addScore reports rank, rejects low scores and keeps earlier ties ahead', () => {
  let board = [];
  board = CC.addScore(board, 'A', 100).board;
  const r = CC.addScore(board, 'B', 100);
  assert.equal(r.rank, 1, 'tie goes behind the existing score');
  board = r.board;
  assert.equal(CC.addScore(board, 'C', 200).rank, 0);
  assert.equal(CC.addScore(board, 'Z', 0).rank, -1);

  const full = Array.from({ length: 10 }, (_, i) => ({ name: 'X', score: 100 - i }));
  assert.equal(CC.qualifies(full, 91), false, 'tie with last place does not qualify');
  assert.equal(CC.qualifies(full, 92), true);
  const res = CC.addScore(full, 'NEW', 50);
  assert.equal(res.rank, -1);
  assert.deepEqual(res.board, full);
});

test('leaderboard saves, loads and clears through storage', () => {
  const storage = memoryStorage();
  assert.deepEqual(CC.loadLeaderboard(storage), []);
  const board = CC.addScore([], 'ada', 321).board;
  assert.equal(CC.saveLeaderboard(storage, board), true);
  assert.deepEqual(CC.loadLeaderboard(storage), [{ name: 'ADA', score: 321 }]);
  CC.clearLeaderboard(storage);
  assert.deepEqual(CC.loadLeaderboard(storage), []);
});

test('loading ignores corrupt or tampered data', () => {
  const key = CC.LEADERBOARD_KEY;
  assert.deepEqual(CC.loadLeaderboard(memoryStorage({ [key]: '{not json' })), []);
  assert.deepEqual(CC.loadLeaderboard(memoryStorage({ [key]: '{"a":1}' })), []);
  const messy = JSON.stringify([
    { name: 'ok', score: 5 },
    { name: 'neg', score: -1 },
    { name: 7, score: 9 },
    null,
    { name: 'nan', score: 'lots' },
    { name: 'best', score: 50.7 },
  ]);
  assert.deepEqual(CC.loadLeaderboard(memoryStorage({ [key]: messy })), [
    { name: 'BEST', score: 50 },
    { name: 'OK', score: 5 },
  ]);
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(CC.loadLeaderboard(throwing), []);
  assert.equal(CC.saveLeaderboard(throwing, []), false);
});
