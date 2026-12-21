// Small chess helpers shared by the vision, engine and commentary code.
export const FILES = 'abcdefgh';
export const ALL_SQUARES = [];
for (let r = 8; r >= 1; r--) for (const f of FILES) ALL_SQUARES.push(f + r);

export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Squares whose contents change when a verbose chess.js move is played. */
export function changedSquares(move) {
  const sq = new Set([move.from, move.to]);
  if (move.flags.includes('k') || move.flags.includes('q')) {
    const rank = move.color === 'w' ? '1' : '8';
    if (move.flags.includes('k')) { sq.add('h' + rank); sq.add('f' + rank); }
    else { sq.add('a' + rank); sq.add('d' + rank); }
  }
  if (move.flags.includes('e')) sq.add(move.to[0] + move.from[1]);
  return sq;
}

/** Spoken/written description of a move, e.g. "Knight g8 to f6, check". */
export function describeMove(move, { spoken = false } = {}) {
  const sq = (s) => (spoken ? `${s[0].toUpperCase()} ${s[1]}` : s);
  let text;
  if (move.flags.includes('k')) text = 'Castles king side';
  else if (move.flags.includes('q')) text = 'Castles queen side';
  else {
    const name = PIECE_NAMES[move.piece];
    const cap = move.captured ? ` takes ${PIECE_NAMES[move.captured]} on ` : ' to ';
    text = `${cap1(name)} ${sq(move.from)}${cap}${sq(move.to)}`;
    if (move.flags.includes('e')) text += ', en passant';
    if (move.promotion) text += `, promoting to a ${PIECE_NAMES[move.promotion]}`;
  }
  if (move.san.endsWith('#')) text += ', checkmate';
  else if (move.san.endsWith('+')) text += ', check';
  return text;
}

/** Instructions for the player to carry out the computer's move on the real board. */
export function moveInstructions(move) {
  if (move.flags.includes('k') || move.flags.includes('q')) {
    const rank = move.color === 'w' ? '1' : '8';
    const [rf, rt] = move.flags.includes('k') ? ['h', 'f'] : ['a', 'd'];
    return `Move my king ${move.from} → ${move.to} and my rook ${rf}${rank} → ${rt}${rank}.`;
  }
  let t = `Move my ${PIECE_NAMES[move.piece]} ${move.from} → ${move.to}`;
  if (move.captured) {
    const capSq = move.flags.includes('e') ? move.to[0] + move.from[1] : move.to;
    t += ` and take your ${PIECE_NAMES[move.captured]} off ${capSq}`;
  }
  if (move.promotion) t += `, then swap the pawn for a ${PIECE_NAMES[move.promotion]}`;
  return t + '.';
}

export function cap1(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function materialBalance(chess) {
  let w = 0, b = 0;
  for (const row of chess.board()) for (const p of row) {
    if (!p) continue;
    if (p.color === 'w') w += PIECE_VALUES[p.type]; else b += PIECE_VALUES[p.type];
  }
  return w - b;
}
