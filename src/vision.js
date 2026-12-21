// Webcam board vision: corner calibration, top-down warping, motion tracking and per-square change detection.
// Everything runs locally on plain canvas pixels; no images leave the device.
import { homography, applyH, sortClockwise } from './homography.js';
import { ALL_SQUARES } from './chessutil.js';

const CELL = 32;            // pixels per square in the warped board
const S = CELL * 8;         // warped board size
const BLOCKS = 5;           // blocks per side inside each square
const BLOCK = 4;            // block size in pixels
const INSET = (CELL - BLOCKS * BLOCK) / 2;
const FEAT = BLOCKS * BLOCKS * 3;
const MAX_SRC_W = 960;

export class BoardVision extends EventTarget {
  constructor() {
    super();
    this.source = null;
    this.work = document.createElement('canvas');
    this.wctx = this.work.getContext('2d', { willReadFrequently: true });
    this.corners = null;        // source-pixel corners in order a8, h8, h1, a1
    this.lut = null;
    this.prevFeat = null;
    this.refFeat = null;
    this.curFeat = null;
    this.warped = new Uint8ClampedArray(S * S * 4);
    this.lastMotion = 0;
    this.lastSettleEmit = 0;
    this.motionLevel = 0;
    this.running = false;
    this.settleMs = 900;
    this.motionThreshold = 11;
    this.timer = null;
  }

  setSource(el) {
    this.source = el;
    this.lut = null;
  }

  get calibrated() {
    return !!this.corners;
  }

  sourceSize() {
    const el = this.source;
    if (!el) return null;
    const w = el.videoWidth || el.width;
    const h = el.videoHeight || el.height;
    if (!w || !h) return null;
    const k = Math.min(1, MAX_SRC_W / w);
    return { w: Math.round(w * k), h: Math.round(h * k), k };
  }

  grabFrame() {
    const size = this.sourceSize();
    if (!size) return null;
    if (this.work.width !== size.w || this.work.height !== size.h) {
      this.work.width = size.w;
      this.work.height = size.h;
      this.lut = null;
    }
    this.wctx.drawImage(this.source, 0, 0, size.w, size.h);
    return this.wctx.getImageData(0, 0, size.w, size.h);
  }

  /** Build the lookup table from warped pixel to source pixel for given corners (in work-canvas pixels). */
  buildLut(corners, w, h) {
    const board = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S }, { x: 0, y: S }];
    const H = homography(board, corners);
    const lut = new Int32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const p = applyH(H, x + 0.5, y + 0.5);
        const sx = Math.min(w - 1, Math.max(0, Math.round(p.x)));
        const sy = Math.min(h - 1, Math.max(0, Math.round(p.y)));
        lut[y * S + x] = (sy * w + sx) * 4;
      }
    }
    return { lut, H };
  }

  warpInto(img, lut, out) {
    const d = img.data;
    for (let i = 0, j = 0; i < lut.length; i++, j += 4) {
      const k = lut[i];
      out[j] = d[k]; out[j + 1] = d[k + 1]; out[j + 2] = d[k + 2]; out[j + 3] = 255;
    }
    return out;
  }

  /** Block-mean features for every square (index 0 = a8 ... 63 = h1). */
  features(warped) {
    const f = new Float32Array(64 * FEAT);
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const base = (row * 8 + col) * FEAT;
        for (let by = 0; by < BLOCKS; by++) {
          for (let bx = 0; bx < BLOCKS; bx++) {
            let r = 0, g = 0, b = 0;
            const y0 = row * CELL + INSET + by * BLOCK;
            const x0 = col * CELL + INSET + bx * BLOCK;
            for (let y = y0; y < y0 + BLOCK; y++) {
              let j = (y * S + x0) * 4;
              for (let x = 0; x < BLOCK; x++, j += 4) { r += warped[j]; g += warped[j + 1]; b += warped[j + 2]; }
            }
            const n = BLOCK * BLOCK;
            const o = base + (by * BLOCKS + bx) * 3;
            f[o] = r / n; f[o + 1] = g / n; f[o + 2] = b / n;
          }
        }
      }
    }
    return f;
  }

  /** Per-square mean absolute difference between two feature sets, after removing a global colour shift. */
  static squareDiffs(a, b) {
    const shift = [0, 0, 0];
    for (let i = 0; i < a.length; i++) shift[i % 3] += a[i] - b[i];
    for (let c = 0; c < 3; c++) shift[c] /= a.length / 3;
    const out = new Float32Array(64);
    for (let s = 0; s < 64; s++) {
      let sum = 0;
      for (let i = s * FEAT; i < (s + 1) * FEAT; i++) sum += Math.abs(a[i] - b[i] - shift[i % 3]);
      out[s] = sum / FEAT;
    }
    return out;
  }

  /** Texture/occupancy score per square: block-luminance spread plus distance from the typical colour of that square shade. */
  static occupancy(feat) {
    const lum = new Float32Array(64);
    const spread = new Float32Array(64);
    for (let s = 0; s < 64; s++) {
      let mn = 1e9, mx = -1e9, sum = 0;
      for (let k = 0; k < BLOCKS * BLOCKS; k++) {
        const o = s * FEAT + k * 3;
        const l = 0.299 * feat[o] + 0.587 * feat[o + 1] + 0.114 * feat[o + 2];
        sum += l; mn = Math.min(mn, l); mx = Math.max(mx, l);
      }
      lum[s] = sum / (BLOCKS * BLOCKS);
      spread[s] = mx - mn;
    }
    const med = (arr) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const shade = [[], []];
    for (let s = 0; s < 64; s++) shade[((s >> 3) + (s & 7)) & 1].push(lum[s]);
    const shadeMed = [med(shade[0]), med(shade[1])];
    const occ = new Float32Array(64);
    for (let s = 0; s < 64; s++) occ[s] = spread[s] + Math.abs(lum[s] - shadeMed[((s >> 3) + (s & 7)) & 1]);
    return { occ, lum };
  }

  /**
   * Calibrate from four clicked corners (in source element pixels). The board must be in the starting position:
   * the rotation is chosen so that ranks 3-6 are empty and the lighter pieces sit on ranks 1-2.
   */
  calibrate(clickPoints, { assumeStart = true } = {}) {
    const img = this.grabFrame();
    if (!img) throw new Error('Camera is not ready yet');
    const size = this.sourceSize();
    const pts = sortClockwise(clickPoints.map((p) => ({ x: p.x * size.k, y: p.y * size.k })));
    let best = null;
    for (let r = 0; r < 4; r++) {
      const corners = [0, 1, 2, 3].map((i) => pts[(i + r) % 4]);
      const { lut } = this.buildLut(corners, img.width, img.height);
      const warped = this.warpInto(img, lut, new Uint8ClampedArray(S * S * 4));
      const feat = this.features(warped);
      const { occ, lum } = BoardVision.occupancy(feat);
      // Middle rows should be empty, outer rows full.
      let mid = 0, outer = 0, top = 0, bottom = 0;
      for (let s = 0; s < 64; s++) {
        const row = s >> 3;
        if (row >= 2 && row <= 5) mid += occ[s]; else outer += occ[s];
        if (row <= 1) top += lum[s];
        if (row >= 6) bottom += lum[s];
      }
      const score = outer / 32 - mid / 32 + (assumeStart ? (bottom - top) / 32 * 0.5 : 0);
      if (!best || score > best.score) best = { score, corners };
    }
    this.setCorners(best.corners);
    return { corners: this.cornersInSource() };
  }

  /** Rotate the board mapping by 90° steps (if auto-orientation guessed wrong). */
  rotate(steps = 1) {
    if (!this.corners) return;
    const c = this.corners;
    this.setCorners([0, 1, 2, 3].map((i) => c[(i + steps + 4) % 4]));
  }

  setCorners(corners) {
    this.corners = corners;
    const size = this.sourceSize();
    const built = this.buildLut(corners, this.work.width || size.w, this.work.height || size.h);
    this.lut = built.lut;
    this.H = built.H;
    this.prevFeat = null;
    this.refFeat = null;
    this.tick(true);
    this.setReference();
  }

  cornersInSource() {
    const size = this.sourceSize();
    return this.corners?.map((p) => ({ x: p.x / size.k, y: p.y / size.k }));
  }

  /** Grid points in source-element pixels for drawing the overlay. */
  gridLines() {
    if (!this.H) return null;
    const size = this.sourceSize();
    const pt = (x, y) => {
      const p = applyH(this.H, x * CELL, y * CELL);
      return { x: p.x / size.k, y: p.y / size.k };
    };
    const lines = [];
    for (let i = 0; i <= 8; i++) {
      lines.push([pt(i, 0), pt(i, 8)]);
      lines.push([pt(0, i), pt(8, i)]);
    }
    return { lines, center: (sq) => {
      const col = sq.charCodeAt(0) - 97, row = 8 - Number(sq[1]);
      return pt(col + 0.5, row + 0.5);
    } };
  }

  /** Remember the current view as the confirmed position. */
  setReference() {
    if (this.curFeat) this.refFeat = Float32Array.from(this.curFeat);
    this.lastSettleEmit = 0;
  }

  /** Per-square difference from the reference, keyed by square name. */
  diffsFromReference() {
    if (!this.refFeat || !this.curFeat) return null;
    const d = BoardVision.squareDiffs(this.curFeat, this.refFeat);
    const out = {};
    ALL_SQUARES.forEach((s, i) => { out[s] = d[i]; });
    return out;
  }

  start(fps = 8) {
    if (this.timer) return;
    this.running = true;
    this.timer = setInterval(() => this.tick(), 1000 / fps);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.running = false;
  }

  tick(force = false) {
    if (!this.corners || !this.source) return;
    const img = this.grabFrame();
    if (!img) return;
    if (!this.lut) {
      const built = this.buildLut(this.corners, img.width, img.height);
      this.lut = built.lut; this.H = built.H;
    }
    this.warpInto(img, this.lut, this.warped);
    const feat = this.features(this.warped);
    const now = performance.now();
    if (this.prevFeat) {
      const m = BoardVision.squareDiffs(feat, this.prevFeat);
      let max = 0;
      for (const v of m) max = Math.max(max, v);
      this.motionLevel = max;
      if (max > this.motionThreshold) this.lastMotion = now;
    }
    this.prevFeat = feat;
    this.curFeat = feat;
    this.dispatchEvent(new CustomEvent('frame', { detail: { moving: now - this.lastMotion < this.settleMs } }));
    if (force) return;
    const stableFor = now - this.lastMotion;
    if (stableFor > this.settleMs && now - this.lastSettleEmit > 450) {
      this.lastSettleEmit = now;
      const diffs = this.diffsFromReference();
      if (diffs) this.dispatchEvent(new CustomEvent('settled', { detail: { diffs, stableFor } }));
    }
  }

  /** Draw the warped top-down board (optionally highlighting squares) into a canvas. */
  drawWarped(canvas, highlight = {}, flipped = false) {
    canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext('2d');
    const img = new ImageData(Uint8ClampedArray.from(this.warped), S, S);
    ctx.putImageData(img, 0, 0);
    if (flipped) {
      ctx.save();
      ctx.translate(S, S); ctx.rotate(Math.PI);
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(S, i * CELL); ctx.stroke();
    }
    for (const [sq, v] of Object.entries(highlight)) {
      if (v <= 0.05) continue;
      let col = sq.charCodeAt(0) - 97, row = 8 - Number(sq[1]);
      if (flipped) { col = 7 - col; row = 7 - row; }
      ctx.fillStyle = `rgba(255, 200, 40, ${0.55 * v})`;
      ctx.fillRect(col * CELL, row * CELL, CELL, CELL);
    }
  }
}
