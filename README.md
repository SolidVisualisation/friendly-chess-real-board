# Friendly Chess with Master Elias

Play chess against the computer on a **real board**. A webcam watches the board, the screen shows a live 2D copy with the move history, and **Master Elias**, an animated old chess master with a long white beard, announces his moves out loud, comments on the game, and checks that you moved his pieces correctly. The engine adapts to your level so games stay close.

Everything runs in the browser on the device: no server, no uploads.

## Run it

```bash
npm install        # also copies the Stockfish engine into public/engine
npm run dev        # open the printed URL (http://localhost:5173)
npm run build      # static site in dist/, host it anywhere
```

The camera needs `localhost` or HTTPS. To use an iPad, host `dist/` on any HTTPS static host (or run `npm run dev` and open it through an HTTPS tunnel).

## How a game goes

1. **Set up**: choose your name, colour, rough level and "Real board with webcam".
2. **Camera**: put the webcam above the board (straight down or at an angle, all four corners visible) with the pieces in the starting position.
3. **Mark corners**: tap the four corners of the playing area on the camera picture, in any order. The app works out which side is White by itself; if the grid is turned, press **Rotate ↻**.
4. **Play**: make your move on the real board and take your hand away. The move appears on the 2D board about a second later.
5. **Elias replies**: he says his move out loud, shows an arrow, and asks you to move his piece. When the camera sees the right move, it's your turn again. If you put it on the wrong square he tells you.

Fallbacks when the camera is unsure:
- Click your move on the 2D board (then make it on the real board too).
- **I've moved your piece** confirms the computer's move by hand.
- **Board matches screen** tells the camera that the real board is exactly as shown (use it after fixing anything).
- **Take back** undoes your last move and Elias's reply.

## How it works

| Part | File | Notes |
| --- | --- | --- |
| Board vision | `src/vision.js`, `src/homography.js` | The four corners give a perspective transform; each frame is straightened into a top-down 256×256 board. Each square is summarised as 5×5 colour blocks. When the picture has been still for ~1 s (hand gone), squares are compared with the last confirmed position. |
| Move detection | `src/movedetect.js` | Changed squares are matched against every legal move (castling, en passant and promotion included). A move must be read twice in a row before it is accepted. Changes next to a moved piece count less, because tall pieces seen at an angle spill onto neighbouring squares. Promotion is assumed to be a queen. |
| Engine | `src/engine.js` | Stockfish 19 "lite", single-threaded WASM in a Web Worker (~1.8 MB, no special headers needed). |
| Adaptive strength | `src/engine.js` | Your accuracy (centipawn loss per move) gives a running strength estimate. Elias looks at his 8 best moves; when he is ahead he picks the one that keeps the game closest to slightly-better-for-him, but he never gives away more per move than your level allows, so he eases off gradually rather than blundering. When behind, he plays his best. |
| Commentary | `src/comments.js`, `src/commentator.js` | ~150 lines in categories (good move, blunder, captures, checks, pressure, comebacks, openings, waiting, wrong piece placement, endings). No repeats until a category runs out. |
| Grandmaster | `src/grandmaster.js` | Built on a photo-scanned head (Lee Perry-Smith by Infinite-Realities, CC BY 3.0, see `public/elias/CREDITS.txt`), turned into an original old master: eye and mouth openings cut into the scan with real eyeballs, lids and teeth behind them, aged skin, hair-card beard, moustache, brows and side hair, gold spectacles and a robe. Jaw, smile and brows are animated in the vertex shader; he blinks, follows you with his eyes and has moods. The older stylised version is kept in `src/grandmaster-procedural.js`. |
| Voice | `src/speech.js`, `src/tts-worker.js` | Natural voice: the Kokoro 82M neural TTS model running on the device in a Web Worker (about 90 MB, downloaded from Hugging Face the first time, then cached). The mouth follows the real loudness of the audio. Fallback: the best built-in system voice. |
| 2D board | `src/board2d.js`, `src/pieces.js` | SVG board with original piece drawings. |

## Tips for good detection

- Even light without strong moving shadows. Avoid the camera's auto-exposure hunting (a lamp helps).
- A camera more overhead is better; at a low angle tall pieces hide the squares behind them.
- Keep pieces roughly centred on their squares.

## Not yet done

- Reading an arbitrary position from scratch (the game starts from the initial position, and moves are tracked from there).
- Watching the player's face.

## Hosting

Pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and deploys to GitHub Pages (turn Pages on in the repository settings with source "GitHub Actions").

## Licence

The engine (Stockfish.js) is GPL-3.0, see `public/engine/STOCKFISH-LICENSE.txt`, so this project is GPL-3.0-or-later.
