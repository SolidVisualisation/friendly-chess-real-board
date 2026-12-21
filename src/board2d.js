// Interactive 2D board drawn in SVG. Shows the position, last moves, and lets you click moves when no camera is used.
import { pieceSvg } from './pieces.js';
import { FILES } from './chessutil.js';

const SQ = 45;

export class Board2D extends EventTarget {
  constructor(container) {
    super();
    this.el = container;
    this.flipped = false;
    this.selected = null;
    this.interactive = false;
    this.highlights = {};
    this.chess = null;
    this.lastMove = null;
    this.pending = null;   // computer move waiting to be played on the real board
    this.el.addEventListener('click', (e) => this.onClick(e));
  }

  squareAt(col, row) {
    const f = this.flipped ? 7 - col : col;
    const r = this.flipped ? row + 1 : 8 - row;
    return FILES[f] + r;
  }

  xy(sq) {
    let col = sq.charCodeAt(0) - 97;
    let row = 8 - Number(sq[1]);
    if (this.flipped) { col = 7 - col; row = 7 - row; }
    return { x: col * SQ, y: row * SQ };
  }

  render(chess, { lastMove = this.lastMove, pending = this.pending, highlights = this.highlights } = {}) {
    this.chess = chess;
    this.lastMove = lastMove;
    this.pending = pending;
    this.highlights = highlights;
    const parts = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = this.squareAt(col, row);
        const light = (row + col) % 2 === 0;
        parts.push(`<rect x="${col * SQ}" y="${row * SQ}" width="${SQ}" height="${SQ}" class="${light ? 'sq-l' : 'sq-d'}" data-sq="${sq}"/>`);
      }
    }
    const mark = (sq, cls) => {
      const { x, y } = this.xy(sq);
      parts.push(`<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" class="${cls}" pointer-events="none"/>`);
    };
    if (lastMove) { mark(lastMove.from, 'hl-last'); mark(lastMove.to, 'hl-last'); }
    if (pending) { mark(pending.from, 'hl-pending'); mark(pending.to, 'hl-pending'); }
    for (const [sq, v] of Object.entries(highlights)) if (v > 0.05) {
      const { x, y } = this.xy(sq);
      parts.push(`<rect x="${x + 2}" y="${y + 2}" width="${SQ - 4}" height="${SQ - 4}" class="hl-seen" style="opacity:${(0.25 + 0.6 * v).toFixed(2)}" pointer-events="none"/>`);
    }
    if (this.selected) mark(this.selected, 'hl-sel');
    if (chess.inCheck()) {
      for (const [r, rowArr] of chess.board().entries()) for (const [c, p] of rowArr.entries()) {
        if (p && p.type === 'k' && p.color === chess.turn()) mark(FILES[c] + (8 - r), 'hl-check');
      }
    }
    // Coordinates
    for (let i = 0; i < 8; i++) {
      const file = this.flipped ? FILES[7 - i] : FILES[i];
      const rank = this.flipped ? i + 1 : 8 - i;
      parts.push(`<text x="${i * SQ + SQ - 3}" y="${8 * SQ - 3}" class="coord ${(i + 7) % 2 ? 'on-d' : 'on-l'}" text-anchor="end">${file}</text>`);
      parts.push(`<text x="3" y="${i * SQ + 11}" class="coord ${i % 2 ? 'on-d' : 'on-l'}">${rank}</text>`);
    }
    // Pieces
    chess.board().forEach((rowArr, r) => rowArr.forEach((p, c) => {
      if (!p) return;
      const { x, y } = this.xy(FILES[c] + (8 - r));
      parts.push(`<g transform="translate(${x},${y})" pointer-events="none">${pieceSvg(p.type, p.color)}</g>`);
    }));
    if (this.selected) {
      for (const m of chess.moves({ square: this.selected, verbose: true })) {
        const { x, y } = this.xy(m.to);
        parts.push(`<circle cx="${x + SQ / 2}" cy="${y + SQ / 2}" r="${m.captured ? 19 : 6}" class="${m.captured ? 'dot-cap' : 'dot'}" pointer-events="none"/>`);
      }
    }
    if (pending) parts.push(this.arrow(pending.from, pending.to));
    this.el.innerHTML = `<svg viewBox="0 0 ${8 * SQ} ${8 * SQ}" class="board-svg">
      <defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#e8a13a"/></marker></defs>
      ${parts.join('')}</svg>`;
  }

  arrow(from, to) {
    const a = this.xy(from), b = this.xy(to);
    const ax = a.x + SQ / 2, ay = a.y + SQ / 2, bx = b.x + SQ / 2, by = b.y + SQ / 2;
    const len = Math.hypot(bx - ax, by - ay);
    const k = (len - 12) / len;
    return `<line x1="${ax}" y1="${ay}" x2="${ax + (bx - ax) * k}" y2="${ay + (by - ay) * k}" class="arrow" marker-end="url(#ah)" pointer-events="none"/>`;
  }

  onClick(e) {
    if (!this.interactive || !this.chess) return;
    const t = e.target.closest('[data-sq]');
    if (!t) return;
    const sq = t.dataset.sq;
    const piece = this.chess.get(sq);
    if (this.selected) {
      const moves = this.chess.moves({ square: this.selected, verbose: true }).filter((m) => m.to === sq);
      if (moves.length) {
        const m = moves.find((x) => !x.promotion || x.promotion === 'q') ?? moves[0];
        this.selected = null;
        this.dispatchEvent(new CustomEvent('move', { detail: { from: m.from, to: m.to, promotion: m.promotion } }));
        return;
      }
    }
    this.selected = piece && piece.color === this.chess.turn() ? sq : null;
    this.render(this.chess);
  }
}
