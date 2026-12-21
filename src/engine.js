// Stockfish (WASM, in a Web Worker) plus the adaptive move picker that keeps games close.

const MATE_CP = 10000;

export class Engine {
  constructor(url = `${import.meta.env?.BASE_URL ?? './'}engine/stockfish-19-lite-single.js`) {
    // Where the page can't serve its own WASM (e.g. a sandboxed artifact), load the pure-JS build from a CDN.
    const cdn = globalThis.STOCKFISH_CDN_URL;
    if (cdn) {
      const blob = new Blob([`importScripts(${JSON.stringify(cdn)});`], { type: 'text/javascript' });
      url = URL.createObjectURL(blob);
    }
    this.worker = new Worker(url);
    this.listeners = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const l of this.listeners) l(line);
    };
    this.busy = Promise.resolve();
    this.ready = this.init();
  }

  send(cmd) {
    this.worker.postMessage(cmd);
  }

  waitFor(pred, onLine) {
    return new Promise((resolve) => {
      const l = (line) => {
        onLine?.(line);
        if (pred(line)) { this.listeners.delete(l); resolve(line); }
      };
      this.listeners.add(l);
    });
  }

  async init() {
    const ok = this.waitFor((l) => l === 'uciok');
    this.send('uci');
    await ok;
    this.send('setoption name UCI_ShowWDL value false');
    await this.isReady();
  }

  async isReady() {
    const p = this.waitFor((l) => l === 'readyok');
    this.send('isready');
    await p;
  }

  /**
   * Analyse a position. Returns candidate moves sorted best-first, with scores in centipawns
   * from the point of view of the side to move.
   */
  analyse(fen, { multipv = 8, movetime = 900, depth = 14 } = {}) {
    const run = async () => {
      await this.ready;
      this.send('stop');
      await this.isReady();
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      const lines = new Map();
      const done = this.waitFor((l) => l.startsWith('bestmove'), (l) => {
        if (!l.startsWith('info') || !l.includes(' pv ')) return;
        const mpv = Number(/ multipv (\d+)/.exec(l)?.[1] ?? 1);
        const d = Number(/ depth (\d+)/.exec(l)?.[1] ?? 0);
        const cp = / score cp (-?\d+)/.exec(l);
        const mate = / score mate (-?\d+)/.exec(l);
        if (/ (lowerbound|upperbound)/.test(l)) return;
        const pv = l.split(' pv ')[1].trim().split(/\s+/);
        let score;
        if (mate) {
          const m = Number(mate[1]);
          score = m > 0 ? MATE_CP - m * 10 : -MATE_CP - m * 10;
        } else score = Number(cp[1]);
        lines.set(mpv, { move: pv[0], score, mate: mate ? Number(mate[1]) : null, pv, depth: d });
      });
      this.send(`go depth ${depth} movetime ${movetime}`);
      const best = await done;
      const out = [...lines.values()].sort((a, b) => b.score - a.score);
      if (!out.length) {
        const m = /bestmove (\S+)/.exec(best)?.[1];
        if (m && m !== '(none)') out.push({ move: m, score: 0, mate: null, pv: [m], depth: 0 });
      }
      return out;
    };
    this.busy = this.busy.then(run, run);
    return this.busy;
  }
}

/** Player strength estimate from recent move accuracy. */
export class StrengthModel {
  constructor(startElo = 1200) {
    this.elo = startElo;
    this.acpl = StrengthModel.eloToAcpl(startElo);
    this.moves = 0;
  }

  static eloToAcpl(elo) {
    return Math.log(2800 / elo) / 0.012;
  }

  static acplToElo(acpl) {
    return Math.max(400, Math.min(2800, 2800 * Math.exp(-0.012 * acpl)));
  }

  /** Record the centipawn loss of one player move. */
  record(loss) {
    const l = Math.max(0, Math.min(400, loss));
    this.moves++;
    const alpha = this.moves < 6 ? 0.25 : 0.12;
    this.acpl = this.acpl * (1 - alpha) + l * alpha;
    this.elo = Math.round(StrengthModel.acplToElo(this.acpl));
    return this.elo;
  }
}

/**
 * Choose the computer's move so the game stays close.
 * candidates: engine lines, best-first, scored from the computer's point of view.
 */
export function pickAdaptiveMove(candidates, { playerElo = 1200, target = 40, plyCount = 0, rng = Math.random } = {}) {
  if (candidates.length === 1) return { ...candidates[0], reason: 'only' };
  const best = candidates[0];
  // Never miss a forced mate for us when the player is strong; with weaker players, mate is still fine to play.
  if (best.mate && best.mate > 0 && best.mate <= 2) return { ...best, reason: 'mate' };
  // How much the computer may give away in one move: more for weaker players, little for strong ones.
  const maxDrop = Math.max(35, Math.min(260, (2300 - playerElo) / 4.5));
  const safe = candidates.filter((c) => !(c.mate && c.mate < 0) || candidates.every((x) => x.mate && x.mate < 0));
  if (best.score <= target) {
    // We are not ahead: play well, with a little variety between near-equal moves.
    const near = safe.filter((c) => c.score >= best.score - 15);
    return { ...near[Math.floor(rng() * near.length)] ?? best, reason: 'fight' };
  }
  // We are ahead of target: ease off by choosing the move whose evaluation is closest to the target,
  // within the allowed drop, so the advantage shrinks gradually rather than via an obvious blunder.
  const pool = safe.filter((c) => c.score >= best.score - maxDrop && c.score >= target - 60);
  const opening = plyCount < 10 ? 25 : 0;
  let pick = best, pickCost = Infinity;
  for (const c of pool.length ? pool : [best]) {
    const cost = Math.abs(c.score - target) + rng() * (20 + opening);
    if (cost < pickCost) { pick = c; pickCost = cost; }
  }
  return { ...pick, reason: pick === best ? 'best' : 'easing' };
}
