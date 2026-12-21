// Turns per-square change measurements from the camera into a chess move.
import { ALL_SQUARES, changedSquares } from './chessutil.js';

/**
 * Convert raw per-square differences into 0..1 "changed" confidences.
 * The thresholds adapt to the camera noise level, estimated from the quietest squares.
 */
export function normaliseDiffs(diffs) {
  const vals = ALL_SQUARES.map((s) => diffs[s] ?? 0).sort((a, b) => a - b);
  const noise = vals[32]; // most squares never change in a single move
  const lo = Math.max(4, noise * 2.5 + 1.5);
  const hi = lo + 10;
  const o = {};
  for (const s of ALL_SQUARES) o[s] = Math.min(1, Math.max(0, ((diffs[s] ?? 0) - lo) / (hi - lo)));
  return o;
}

function neighbours(sq) {
  const f = sq.charCodeAt(0), r = Number(sq[1]);
  const out = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const nf = f + df, nr = r + dr;
    if (nf >= 97 && nf <= 104 && nr >= 1 && nr <= 8) out.push(String.fromCharCode(nf) + nr);
  }
  return out;
}

/**
 * Cost of explaining the observation with a set of changed squares. Tall pieces seen at an angle
 * spill onto neighbouring squares, so changes right next to the move count for less.
 */
function scoreSet(o, set) {
  const near = new Set();
  for (const s of set) for (const n of neighbours(s)) if (!set.has(n)) near.add(n);
  let score = 0;
  for (const s of ALL_SQUARES) {
    if (set.has(s)) score += 1 - o[s];
    else score += near.has(s) ? 0.35 * o[s] : o[s];
  }
  return score;
}

/**
 * Find the legal move that best explains the observed changes.
 * @param {import('chess.js').Chess} chess position before the move
 * @param {Record<string, number>} diffs per-square difference from the last confirmed position
 * @returns {{type:'none'}|{type:'move', move, score, margin}|{type:'unknown', changed:string[]}|{type:'ambiguous', moves}}
 */
export function detectMove(chess, diffs) {
  const o = normaliseDiffs(diffs);
  const changed = ALL_SQUARES.filter((s) => o[s] > 0.5);
  const nullScore = scoreSet(o, new Set());
  const seen = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (m.promotion && m.promotion !== 'q') continue; // promotion piece can't be seen, default to queen
    const set = changedSquares(m);
    seen.set(m.lan, { move: m, score: scoreSet(o, set) });
  }
  const ranked = [...seen.values()].sort((a, b) => a.score - b.score);
  const best = ranked[0];
  if (!best || nullScore <= 0.9 || (best.score >= nullScore - 0.6 && changed.length < 2)) {
    return { type: 'none', nullScore };
  }
  const second = ranked[1];
  const margin = second ? second.score - best.score : 99;
  if (best.score > 1.6 + 0.15 * changed.length || best.score > nullScore - 1) {
    return { type: 'unknown', changed, nullScore, best };
  }
  if (margin < 0.35) return { type: 'ambiguous', moves: ranked.slice(0, 3).map((r) => r.move), changed };
  return { type: 'move', move: best.move, score: best.score, margin, changed };
}

/**
 * Check the board against one expected move (the computer's, which the player carries out).
 * Because we know what should happen, the expected move only has to be about as good as any other explanation.
 * @returns 'done' | 'waiting' | 'wrong'
 */
export function checkExpectedMove(chess, diffs, expected) {
  const o = normaliseDiffs(diffs);
  const nullScore = scoreSet(o, new Set());
  if (nullScore <= 0.9) return { status: 'waiting' };
  const mine = scoreSet(o, changedSquares(expected));
  let bestOther = Infinity, other = null;
  for (const m of chess.moves({ verbose: true })) {
    if (m.from === expected.from && m.to === expected.to) continue;
    const sc = scoreSet(o, changedSquares(m));
    if (sc < bestOther) { bestOther = sc; other = m; }
  }
  const changed = ALL_SQUARES.filter((s) => o[s] > 0.5).length;
  if (mine < nullScore - 1 && mine <= bestOther + 0.3 && mine < 2.2 + 0.15 * changed) return { status: 'done', score: mine };
  if (bestOther < mine - 0.5 && bestOther < nullScore - 1) return { status: 'wrong', other };
  return { status: 'unclear', changed };
}
