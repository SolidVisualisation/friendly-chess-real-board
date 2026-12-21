// App controller: ties together camera vision, the 2D board, the adaptive engine, voice and Master Elias.
import { Chess } from 'chess.js';
import { Board2D } from './board2d.js';
import { BoardVision } from './vision.js';
import { detectMove, normaliseDiffs, checkExpectedMove } from './movedetect.js';
import { Engine, StrengthModel, pickAdaptiveMove } from './engine.js';
import { Commentator } from './commentator.js';
import { Voice, NATURAL_VOICES } from './speech.js';
import { Grandmaster } from './grandmaster.js';
import { describeMove, moveInstructions } from './chessutil.js';

const $ = (id) => document.getElementById(id);

class App {
  constructor() {
    this.chess = new Chess();
    this.board = new Board2D($('board'));
    this.vision = new BoardVision();
    this.voice = new Voice();
    this.gm = new Grandmaster($('gm-canvas'));
    this.engine = null;
    this.state = 'setup';
    this.mode = 'camera';
    this.playerColor = 'w';
    this.commentator = new Commentator();
    this.strength = new StrengthModel(1100);
    this.evalExpected = 0;
    this.predictedReply = null;
    this.speech = Promise.resolve();
    this.cornerClicks = null;
    this.pendingDetect = null;
    this.unknownSince = null;
    this.lastComplaint = 0;
    this.turnStarted = performance.now();
    this.lastNudge = 0;
    this.history = [];

    this.voice.onSpeakStart = (text) => { this.showBubble(text); this.gm.startTalking(); };
    this.voice.onSpeakEnd = () => this.gm.stopTalking();
    this.voice.onBoundary = () => this.gm.pulse();
    this.gm.levelSource = () => (this.voice.hasLevel ? this.voice.level : null);
    this.voice.onStatus = (st) => this.onVoiceStatus(st);
    $('in-voice').innerHTML = [
      ...NATURAL_VOICES.map((v) => `<option value="natural:${v.id}">Natural: ${v.label}</option>`),
      '<option value="system">Built-in system voice</option>',
    ].join('');

    this.board.addEventListener('move', (e) => this.onBoardClickMove(e.detail));
    this.vision.addEventListener('settled', (e) => this.onSettled(e.detail));
    this.vision.addEventListener('frame', () => this.onVisionFrame());
    this.bindUi();
    this.board.render(this.chess);
    setInterval(() => this.idleCheck(), 5000);
    $('setup').showModal();
  }

  bindUi() {
    $('btn-start').addEventListener('click', (e) => { e.preventDefault(); $('setup').close(); this.startFromSetup(); });
    $('btn-new').addEventListener('click', () => $('setup').showModal());
    $('btn-voice').addEventListener('click', () => {
      this.voice.muted = !this.voice.muted;
      if (this.voice.muted) this.voice.cancel();
      $('btn-voice').textContent = this.voice.muted ? '🔇' : '🔊';
    });
    $('btn-camera-toggle').addEventListener('click', () => $('camera-panel').classList.toggle('hidden'));
    $('btn-corners').addEventListener('click', () => this.beginCornerMarking());
    $('btn-rotate').addEventListener('click', () => {
      this.vision.rotate(1);
      this.drawOverlay();
      this.say('Turned the board a quarter. Check the grid lines up with the squares.', 'thinking');
    });
    $('btn-resync').addEventListener('click', () => {
      this.vision.setReference();
      this.pendingDetect = null;
      this.unknownSince = null;
      if (this.state === 'awaitPhysical') this.confirmComputerMove();
      this.setStatus(this.state === 'playerTurn' ? 'Got it. Your move.' : this.statusText);
    });
    $('btn-done').addEventListener('click', () => this.confirmComputerMove());
    $('btn-undo').addEventListener('click', () => this.takeBack());
    $('camera-select').addEventListener('change', (e) => this.startCamera(e.target.value));
    $('overlay').addEventListener('click', (e) => this.onOverlayClick(e));
  }

  // ---------- Setup ----------
  onVoiceStatus(st) {
    const el = $('voice-status');
    if (st.state === 'loading') {
      const mb = (n) => (n / 1048576).toFixed(0);
      el.textContent = st.total ? `Loading Elias's natural voice… ${mb(st.loaded)} of ${mb(st.total)} MB (only the first time)` : "Loading Elias's natural voice…";
      el.classList.remove('hidden');
    } else if (st.state === 'ready') {
      el.textContent = 'Natural voice ready.';
      setTimeout(() => el.classList.add('hidden'), 2500);
    } else if (st.state === 'failed') {
      el.textContent = `The natural voice could not load here (${st.message}). Using the built-in voice.`;
      el.classList.remove('hidden');
    }
  }

  async startFromSetup() {
    this.voice.unlock();
    const vsel = $('in-voice').value;
    if (vsel === 'system') this.voice.setEngine('system');
    else this.voice.setEngine('natural', vsel.split(':')[1]);
    const name = $('in-name').value.trim();
    this.commentator = new Commentator({ playerName: name || 'my friend' });
    this.playerColor = $('in-color').value;
    this.mode = $('in-mode').value;
    this.strength = new StrengthModel(Number($('in-level').value));
    this.board.flipped = this.playerColor === 'b';
    if (!this.engine) this.engine = new Engine();
    this.voice.cancel();
    this.say(this.commentator.line('greeting'), 'pleased');
    if (this.mode === 'camera') {
      $('camera-panel').classList.remove('hidden');
      try {
        await this.startCamera();
      } catch (err) {
        this.setStatus(`I couldn't open the camera (${err.message}). You can still play on screen.`, true);
        this.mode = 'screen';
      }
    } else {
      $('camera-panel').classList.add('hidden');
      this.vision.stop();
    }
    this.newGame();
  }

  async startCamera(deviceId) {
    const constraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    };
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    const video = $('video');
    video.srcObject = this.stream;
    await video.play().catch(() => {});
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    this.vision.setSource(video);
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const current = this.stream.getVideoTracks()[0]?.getSettings().deviceId;
    $('camera-select').innerHTML = devices.map((d, i) => `<option value="${d.deviceId}" ${d.deviceId === current ? 'selected' : ''}>${d.label || `Camera ${i + 1}`}</option>`).join('');
    if (this.vision.corners) this.vision.setCorners(this.vision.corners);
  }

  /** For testing or demos: use any canvas/video element as the camera. */
  useSource(el) {
    this.vision.setSource(el);
  }

  newGame() {
    this.chess = new Chess();
    this.history = [];
    this.board.lastMove = null;
    this.board.pending = null;
    this.board.highlights = {};
    this.evalExpected = this.playerColor === 'w' ? -25 : 25;
    this.predictedReply = null;
    this.pendingDetect = null;
    this.renderAll();
    if (this.mode === 'camera' && !this.vision.calibrated) {
      this.state = 'calibrating';
      this.beginCornerMarking();
      return;
    }
    if (this.mode === 'camera') { this.vision.setReference(); this.vision.start(); }
    this.beginGame();
  }

  beginGame() {
    if (this.playerColor === 'w') {
      this.state = 'playerTurn';
      this.turnStarted = performance.now();
      this.board.interactive = true;
      this.setStatus('Your move. Play it on the board.');
      this.say(this.commentator.line('yourTurnFirst'), 'neutral');
    } else {
      this.say(this.commentator.line('computerOpens'), 'neutral');
      this.computerTurn(null);
    }
  }

  // ---------- Calibration ----------
  beginCornerMarking() {
    if (this.mode !== 'camera') return;
    $('camera-panel').classList.remove('hidden');
    this.cornerClicks = [];
    this.state = this.state === 'setup' ? 'calibrating' : this.state;
    this.prevStateBeforeCal = this.state === 'calibrating' ? null : this.state;
    this.state = 'calibrating';
    this.board.interactive = false;
    $('cam-hint').textContent = 'Set up the pieces in the starting position, then tap the four corners of the playing area on the camera picture.';
    this.setStatus('Tap the 4 corners of the board on the camera picture (any order).');
    this.drawOverlay();
  }

  onOverlayClick(e) {
    if (!this.cornerClicks) return;
    const video = $('video');
    const rect = e.target.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * video.videoWidth;
    const y = ((e.clientY - rect.top) / rect.height) * video.videoHeight;
    this.cornerClicks.push({ x, y });
    this.drawOverlay();
    if (this.cornerClicks.length === 4) this.finishCalibration(this.cornerClicks);
  }

  finishCalibration(points) {
    try {
      this.vision.calibrate(points);
    } catch (err) {
      this.setStatus(`Those corners did not work (${err.message}). Try again.`, true);
      this.cornerClicks = [];
      return;
    }
    this.cornerClicks = null;
    this.drawOverlay();
    $('cam-hint').textContent = 'Check the grid sits on the squares and White is at the bottom of the small picture. Use Rotate if not.';
    this.say(this.commentator.line('calibrated'), 'pleased');
    this.vision.start();
    if (this.prevStateBeforeCal) {
      this.state = this.prevStateBeforeCal;
      this.vision.setReference();
      this.setStatus(this.statusText);
    } else {
      this.beginGame();
    }
  }

  drawOverlay() {
    const video = $('video');
    const c = $('overlay');
    if (!video.videoWidth) return;
    c.width = video.videoWidth; c.height = video.videoHeight;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const lw = Math.max(2, c.width / 400);
    if (this.cornerClicks) {
      ctx.fillStyle = '#e8a13a';
      for (const p of this.cornerClicks) { ctx.beginPath(); ctx.arc(p.x, p.y, lw * 4, 0, Math.PI * 2); ctx.fill(); }
      return;
    }
    const grid = this.vision.gridLines();
    if (!grid) return;
    ctx.strokeStyle = 'rgba(232,161,58,0.8)';
    ctx.lineWidth = lw;
    for (const [a, b] of grid.lines) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    ctx.fillStyle = '#fff';
    ctx.font = `${lw * 8}px sans-serif`;
    for (const sq of ['a1', 'h1', 'a8', 'h8']) {
      const p = grid.center(sq);
      ctx.fillText(sq, p.x - lw * 6, p.y + lw * 3);
    }
  }

  onVisionFrame() {
    if (!$('camera-panel').classList.contains('hidden')) {
      const diffs = this.vision.diffsFromReference();
      this.vision.drawWarped($('warped'), diffs ? normaliseDiffs(diffs) : {}, this.playerColor === 'b');
    }
  }

  // ---------- Reading moves from the camera ----------
  onSettled({ diffs }) {
    if (this.state === 'playerTurn') this.readPlayerMove(diffs);
    else if (this.state === 'awaitPhysical') this.readComputerMoveOnBoard(diffs);
  }

  readPlayerMove(diffs) {
    const res = detectMove(this.chess, diffs);
    this.board.render(this.chess, { highlights: res.type === 'none' ? {} : normaliseDiffs(diffs) });
    if (res.type === 'none') {
      this.pendingDetect = null;
      this.unknownSince = null;
      if (res.nullScore < 0.3) this.vision.setReference(); // absorb slow lighting changes
      return;
    }
    if (res.type === 'move') {
      this.unknownSince = null;
      if (this.pendingDetect === res.move.lan) {
        this.pendingDetect = null;
        this.playerMove(res.move);
      } else {
        this.pendingDetect = res.move.lan;
      }
      return;
    }
    if (res.type === 'ambiguous') {
      this.showChoices('Which move did you play?', res.moves, (m) => this.playerMove(m));
      return;
    }
    // unknown: something changed that is not a legal move
    this.unknownSince ??= performance.now();
    if (performance.now() - this.unknownSince > 3500 && performance.now() - this.lastComplaint > 12000) {
      this.lastComplaint = performance.now();
      const category = res.changed.length > 4 ? 'unclear' : 'illegalMove';
      this.say(this.commentator.line(category), 'thinking');
      this.setStatus('That does not look like a legal move. Put the pieces back as on screen, or click your move on the 2D board.', true);
    }
  }

  readComputerMoveOnBoard(diffs) {
    const before = new Chess(this.fenBeforeComputer);
    const expected = this.pendingComputerMove;
    const res = checkExpectedMove(before, diffs, expected);
    this.board.render(this.chess, { highlights: res.status === 'waiting' ? {} : normaliseDiffs(diffs) });
    if (res.status === 'waiting') { this.pendingDetect = null; this.unknownSince = null; return; }
    if (res.status === 'done') {
      if (this.pendingDetect !== 'done') { this.pendingDetect = 'done'; return; }
      this.pendingDetect = null;
      this.confirmComputerMove();
      return;
    }
    this.pendingDetect = null;
    this.unknownSince ??= performance.now();
    const waitMs = res.status === 'wrong' ? 1500 : 5000;
    if (performance.now() - this.unknownSince > waitMs && performance.now() - this.lastComplaint > 10000) {
      this.lastComplaint = performance.now();
      this.say(this.commentator.line('wrongMoveForMe'), res.status === 'wrong' ? 'grumpy' : 'thinking');
      this.setStatus(`That is not quite my move. ${moveInstructions(expected)}`, true);
    }
  }

  confirmComputerMove() {
    if (this.state !== 'awaitPhysical') return;
    if (this.mode === 'camera') this.vision.setReference();
    this.board.pending = null;
    $('btn-done').classList.add('hidden');
    if (Math.random() < 0.25) this.say(this.commentator.line('moveConfirmed'), 'pleased');
    if (this.checkGameOver()) return;
    this.state = 'playerTurn';
    this.board.interactive = true;
    this.turnStarted = performance.now();
    this.setStatus('Your move.');
    this.renderAll();
  }

  onBoardClickMove({ from, to, promotion }) {
    if (this.state !== 'playerTurn') return;
    const m = this.chess.moves({ verbose: true }).find((x) => x.from === from && x.to === to && (!x.promotion || x.promotion === (promotion || 'q')));
    if (m) this.playerMove(m, { fromClick: true });
  }

  // ---------- Game flow ----------
  async playerMove(moveObj, { fromClick = false } = {}) {
    if (this.state !== 'playerTurn') return;
    this.hideChoices();
    const legalCount = this.chess.moves().length;
    const fenBefore = this.chess.fen();
    const move = this.chess.move({ from: moveObj.from, to: moveObj.to, promotion: moveObj.promotion || 'q' });
    this.history.push({ ...move, by: 'player', fenBefore });
    if (this.mode === 'camera' && !fromClick) this.vision.setReference();
    if (this.mode === 'camera' && fromClick) {
      this.setStatus('Got it. Please make the same move on the real board too.');
    }
    this.board.interactive = false;
    this.board.lastMove = move;
    this.renderAll();
    if (this.checkGameOver()) return;
    await this.computerTurn({ move, legalCount, fromClick });
  }

  async computerTurn(playerInfo) {
    this.state = 'thinking';
    this.gm.look('board');
    this.gm.setMood('thinking');
    if (!playerInfo || !playerInfo.fromClick) this.setStatus('Master Elias is thinking…');
    const fen = this.chess.fen();
    const lines = await this.engine.analyse(fen, { multipv: 8, movetime: 900 });
    if (this.chess.fen() !== fen) return; // game changed (new game / take back) while thinking
    const evalNow = lines[0]?.score ?? 0;
    let comment = null;
    if (playerInfo) {
      const loss = evalNow - this.evalExpected;
      const wasBest = this.predictedReply && this.predictedReply.slice(0, 4) === playerInfo.move.lan.slice(0, 4);
      if (Math.abs(evalNow) < 5000 && Math.abs(this.evalExpected) < 5000) this.strength.record(loss);
      comment = this.commentator.afterPlayerMove({
        move: playerInfo.move, loss, wasBest, evalAfter: evalNow, evalBefore: this.evalExpected,
        history: this.history, onlyMove: playerInfo.legalCount === 1,
      });
    }
    const pick = pickAdaptiveMove(lines, { playerElo: this.strength.elo, plyCount: this.history.length });
    const uci = pick.move;
    const fenBefore = this.chess.fen();
    const move = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.history.push({ ...move, by: 'computer', fenBefore });
    this.evalExpected = pick.score;
    this.predictedReply = pick.pv?.[1] ?? null;
    this.fenBeforeComputer = fenBefore;
    this.pendingComputerMove = move;
    this.board.lastMove = move;
    this.gm.look('player');

    const pre = this.commentator.beforeComputerMove({ move, evalAfter: pick.score });
    if (comment) this.say(comment.text, comment.mood);
    if (pre) this.say(pre.text, pre.mood);
    this.say(`${describeMove(move, { spoken: true })}.`, pre?.mood ?? comment?.mood ?? 'neutral', describeMove(move));

    if (this.mode === 'camera') {
      this.state = 'awaitPhysical';
      this.board.pending = move;
      this.pendingDetect = null;
      this.unknownSince = null;
      $('btn-done').classList.remove('hidden');
      this.setStatus(moveInstructions(move));
      this.renderAll();
    } else {
      this.renderAll();
      if (this.checkGameOver()) return;
      this.state = 'playerTurn';
      this.board.interactive = true;
      this.turnStarted = performance.now();
      this.setStatus(`I played ${move.san}. Your move.`);
    }
  }

  checkGameOver() {
    const c = this.chess;
    if (!c.isGameOver()) return false;
    this.state = 'over';
    this.board.interactive = false;
    $('btn-done').classList.add('hidden');
    if (c.isCheckmate()) {
      const playerWon = c.turn() !== this.playerColor;
      this.say(this.commentator.line(playerWon ? 'playerWins' : 'computerWins'), playerWon ? 'impressed' : 'gleeful');
      this.setStatus(playerWon ? 'Checkmate. You win!' : 'Checkmate. Master Elias wins this one.');
    } else if (c.isStalemate()) {
      this.say(this.commentator.line('stalemate'), 'surprised');
      this.setStatus('Stalemate. It is a draw.');
    } else {
      this.say(this.commentator.line('draw'), 'pleased');
      this.setStatus('Draw.');
    }
    return true;
  }

  takeBack() {
    if (!['playerTurn', 'awaitPhysical'].includes(this.state) || !this.history.length) return;
    // Undo back to the player's last move.
    let undone = 0;
    while (this.history.length) {
      const last = this.history.pop();
      this.chess.undo();
      undone++;
      if (last.by === 'player') break;
    }
    this.board.pending = null;
    this.board.lastMove = this.history.at(-1) ?? null;
    const lastComputer = [...this.history].reverse().find((h) => h.by === 'computer');
    this.evalExpected = lastComputer ? this.evalExpected : (this.playerColor === 'w' ? -25 : 25);
    this.predictedReply = null;
    this.state = 'playerTurn';
    this.board.interactive = true;
    $('btn-done').classList.add('hidden');
    this.say('Very well, we take it back. Put the pieces back as they are on the screen.', 'neutral');
    this.setStatus(this.mode === 'camera'
      ? 'Put the pieces back as shown, then press "Board matches screen".'
      : 'Move taken back. Your move.');
    this.renderAll();
  }

  idleCheck() {
    if (this.state !== 'playerTurn') return;
    const waited = performance.now() - this.turnStarted;
    if (waited > 90000 && performance.now() - this.lastNudge > 90000) {
      this.lastNudge = performance.now();
      this.say(this.commentator.line('longThink'), 'neutral');
    }
  }

  // ---------- UI helpers ----------
  say(text, mood = 'neutral', bubbleText = null) {
    if (!text) return;
    this.speech = this.speech.then(() => {
      this.gm.setMood(mood);
      this.showBubble(bubbleText ?? text);
      return this.voice.speak(text);
    });
    this.voice.onSpeakStart = () => { this.gm.startTalking(); };
  }

  showBubble(text) {
    $('bubble-text').textContent = text;
    $('bubble').classList.remove('hidden');
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => $('bubble').classList.add('hidden'), 9000);
  }

  setStatus(text, alert = false) {
    this.statusText = text;
    $('status').textContent = text;
    $('status').classList.toggle('alert', alert);
  }

  showChoices(prompt, moves, onPick) {
    const el = $('choices');
    el.innerHTML = `<span>${prompt}</span>`;
    for (const m of moves) {
      const b = document.createElement('button');
      b.className = 'ghost';
      b.textContent = m.san;
      b.onclick = () => { this.hideChoices(); onPick(m); };
      el.appendChild(b);
    }
    el.classList.remove('hidden');
  }

  hideChoices() { $('choices').classList.add('hidden'); }

  renderAll() {
    this.board.render(this.chess);
    const rows = [];
    const h = this.history;
    let i = 0;
    // If the computer (white) moved first, pair moves by ply number.
    while (i < h.length) {
      const num = Math.floor(i / 2) + 1;
      const w = h[i], b = h[i + 1];
      rows.push(`<li><span class="${w.by === 'computer' ? 'ai' : ''}">${w.san}</span>${b ? `<span class="${b.by === 'computer' ? 'ai' : ''}">${b.san}</span>` : ''}</li>`);
      i += 2;
      void num;
    }
    $('moves').innerHTML = rows.join('');
    $('moves').scrollTop = 1e6;
    $('elo').textContent = this.strength.moves ? `about ${Math.round(this.strength.elo / 50) * 50}` : '–';
    const ev = this.evalExpected; // computer's point of view
    const playerAdv = -ev;
    const label = Math.abs(playerAdv) < 60 ? 'even' : playerAdv > 0 ? (playerAdv > 250 ? 'you are winning' : 'you are a bit better') : (playerAdv < -250 ? 'Elias is winning' : 'Elias is a bit better');
    $('balance').textContent = label;
    const whiteAdv = this.playerColor === 'w' ? playerAdv : -playerAdv;
    const pct = 50 + 50 * Math.tanh(whiteAdv / 600);
    $('evalfill').style.height = `${pct}%`;
  }
}

window.app = new App();
