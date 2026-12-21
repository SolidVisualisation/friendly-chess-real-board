import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickAdaptiveMove, StrengthModel } from '../src/engine.js';

const lines = [
  { move: 'a', score: 600, pv: ['a'] },
  { move: 'b', score: 420, pv: ['b'] },
  { move: 'c', score: 250, pv: ['c'] },
  { move: 'd', score: 60, pv: ['d'] },
  { move: 'e', score: -300, pv: ['e'] },
];

test('plays its best when it is not ahead', () => {
  const l = [{ move: 'x', score: -100, pv: [] }, { move: 'y', score: -400, pv: [] }];
  assert.equal(pickAdaptiveMove(l, { playerElo: 800 }).move, 'x');
});

test('eases off against a beginner without throwing the game', () => {
  const pick = pickAdaptiveMove(lines, { playerElo: 700, rng: () => 0.5, plyCount: 30 });
  assert.notEqual(pick.move, 'a');
  assert.notEqual(pick.move, 'e');
});

test('barely eases off against an expert', () => {
  const pick = pickAdaptiveMove(lines, { playerElo: 2300, rng: () => 0.5, plyCount: 30 });
  assert.equal(pick.move, 'a');
});

test('strength estimate falls with big mistakes and rises with accuracy', () => {
  const s = new StrengthModel(1500);
  for (let i = 0; i < 10; i++) s.record(250);
  const low = s.elo;
  for (let i = 0; i < 20; i++) s.record(10);
  assert.ok(low < 1200 && s.elo > low + 500, `${low} -> ${s.elo}`);
});
