// Decides what Master Elias says and how he looks, based on what just happened on the board.
import { COMMENTS, OPENINGS } from './comments.js';
import { PIECE_NAMES } from './chessutil.js';

export class Commentator {
  constructor({ playerName = 'my friend', rng = Math.random } = {}) {
    this.playerName = playerName;
    this.rng = rng;
    this.bags = {};
    this.lastPressure = 'balanced';
    this.lastOpening = null;
    this.movesSinceComment = 0;
  }

  /** Pick a line from a category without repeating until the category is exhausted. */
  line(category, vars = {}) {
    const pool = COMMENTS[category];
    if (!pool?.length) return '';
    let bag = this.bags[category];
    if (!bag?.length) {
      bag = pool.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      this.bags[category] = bag;
    }
    const text = pool[bag.pop()];
    return text.replace(/\{(\w+)\}/g, (_, k) => (k === 'player' ? this.playerName : vars[k] ?? ''));
  }

  static classifyLoss(loss, wasBest) {
    if (wasBest && loss < 25) return 'brilliantOrBest';
    if (loss < 25) return 'good';
    if (loss < 70) return 'ok';
    if (loss < 150) return 'inaccuracy';
    if (loss < 320) return 'mistake';
    return 'blunder';
  }

  openingName(history) {
    const sans = history.map((m) => m.san.replace(/[+#]/g, '')).join(' ');
    let found = null;
    for (const [seq, name] of OPENINGS) if (sans.startsWith(seq) && (!found || seq.length > found[0].length)) found = [seq, name];
    return found?.[1] ?? null;
  }

  /**
   * After the player's move. Returns { text, mood } or null to stay quiet.
   * evalAfter: evaluation from the computer's point of view after the player's move.
   */
  afterPlayerMove({ move, loss, wasBest, evalAfter, evalBefore, history, onlyMove }) {
    this.movesSinceComment++;
    const say = (category, mood, vars) => { this.movesSinceComment = 0; return { text: this.line(category, vars), mood }; };
    const quality = Commentator.classifyLoss(loss, wasBest);
    const captured = move.captured ? PIECE_NAMES[move.captured] : '';

    if (quality === 'blunder') return say('blunder', 'gleeful');
    if (quality === 'mistake' && this.rng() < 0.8) return say('mistake', 'smug');
    if (move.san.endsWith('+') && this.rng() < 0.6) return say('playerCheck', 'surprised');
    if (quality === 'brilliantOrBest' && !onlyMove && evalBefore - evalAfter > 60) return say('brilliant', 'impressed');
    if (move.captured && (move.captured === 'q' || move.captured === 'r')) return say('playerBigCapture', 'shocked', { captured });

    const opening = history.length <= 12 ? this.openingName(history) : null;
    if (opening && opening !== this.lastOpening) {
      this.lastOpening = opening;
      return say('opening', 'pleased', { opening });
    }
    if (move.promotion) return say('playerPromotes', 'surprised');
    if (move.flags.includes('k') || move.flags.includes('q')) {
      if (this.rng() < 0.6) return say('playerCastles', 'pleased');
    }
    if (move.captured && this.rng() < 0.45) return say('playerCapture', 'grumpy', { captured });

    // Momentum
    const pressure = evalAfter > 180 ? 'player' : evalAfter < -180 ? 'computer' : 'balanced';
    if (pressure !== this.lastPressure) {
      const prev = this.lastPressure;
      this.lastPressure = pressure;
      if (pressure === 'computer') return say(prev === 'player' ? 'comeback' : 'computerUnderPressure', 'worried');
      if (pressure === 'player') return say(prev === 'computer' ? 'computerComeback' : 'playerUnderPressure', 'smug');
      if (this.rng() < 0.5) return say('balanced', 'pleased');
    }
    if (quality === 'brilliantOrBest' && this.rng() < 0.3) return say('good', 'impressed');
    if (quality === 'good' && this.rng() < 0.2) return say('good', 'pleased');
    if (quality === 'inaccuracy' && this.rng() < 0.5) return say('inaccuracy', 'thinking');
    if (this.movesSinceComment > 4 && this.rng() < 0.5) {
      if (pressure === 'player') return say('playerUnderPressure', 'smug');
      if (pressure === 'computer') return say('computerUnderPressure', 'worried');
      return say('balanced', 'neutral');
    }
    return null;
  }

  /** A short remark to put before announcing the computer's own move (or null). */
  beforeComputerMove({ move, evalAfter }) {
    const captured = move.captured ? PIECE_NAMES[move.captured] : '';
    if (move.san.endsWith('#')) return null;
    if (move.san.endsWith('+') && this.rng() < 0.5) return { text: this.line('computerCheck'), mood: 'smug' };
    if (move.captured && this.rng() < 0.4) return { text: this.line('computerCapture', { captured }), mood: 'gleeful' };
    if (move.promotion) return { text: this.line('computerPromotes'), mood: 'gleeful' };
    if ((move.flags.includes('k') || move.flags.includes('q')) && this.rng() < 0.5) return { text: this.line('computerCastles'), mood: 'pleased' };
    return null;
  }
}
