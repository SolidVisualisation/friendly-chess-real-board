import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { detectMove, checkExpectedMove } from '../src/movedetect.js';
import { ALL_SQUARES } from '../src/chessutil.js';

function diffs(changed, { noise = 1, spill = {} } = {}) {
  const d = {};
  for (const s of ALL_SQUARES) d[s] = noise * (0.5 + Math.random());
  for (const [s, v] of Object.entries(changed)) d[s] = v;
  for (const [s, v] of Object.entries(spill)) d[s] = v;
  return d;
}

test('reads a simple pawn move', () => {
  const r = detectMove(new Chess(), diffs({ e2: 18, e4: 30 }));
  assert.equal(r.type, 'move');
  assert.equal(r.move.san, 'e4');
});

test('tolerates a tall piece spilling onto the square behind it', () => {
  const r = detectMove(new Chess(), diffs({ g1: 40, f3: 25 }, { spill: { f4: 22 } }));
  assert.equal(r.type, 'move');
  assert.equal(r.move.san, 'Nf3');
});

test('reads castling from four changed squares', () => {
  const c = new Chess('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1');
  const r = detectMove(c, diffs({ e1: 30, g1: 30, h1: 30, f1: 30 }));
  assert.equal(r.type, 'move');
  assert.equal(r.move.san, 'O-O');
});

test('reports nothing when the board is unchanged', () => {
  assert.equal(detectMove(new Chess(), diffs({})).type, 'none');
});

test('flags an illegal change', () => {
  const r = detectMove(new Chess(), diffs({ e1: 30, e3: 30 }));
  assert.equal(r.type, 'unknown');
});

test('confirms the expected computer move and spots a wrong one', () => {
  const c = new Chess();
  c.move('e4');
  const expected = c.moves({ verbose: true }).find((m) => m.san === 'Nf6');
  assert.equal(checkExpectedMove(c, diffs({ g8: 30, f6: 25 }), expected).status, 'done');
  assert.equal(checkExpectedMove(c, diffs({ g8: 30, h6: 25 }), expected).status, 'wrong');
  assert.equal(checkExpectedMove(c, diffs({}), expected).status, 'waiting');
});
