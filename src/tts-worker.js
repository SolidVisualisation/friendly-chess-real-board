// Natural voice: the Kokoro 82M neural text-to-speech model, run on this device in a worker.
// The model (~90 MB) downloads once from Hugging Face and is then cached by the browser.
import { KokoroTTS } from 'kokoro-js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null;

async function load() {
  // q8 on WASM: a ~90 MB download that runs comfortably on laptops and iPads (WebGPU needs the 320 MB fp32 model).
  const webgpu = false;
  const files = new Map();
  tts = await KokoroTTS.from_pretrained(MODEL, {
    dtype: webgpu ? 'fp32' : 'q8',
    device: webgpu ? 'webgpu' : 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) {
        files.set(p.file, [p.loaded, p.total]);
        let loaded = 0, total = 0;
        for (const [l, t] of files.values()) { loaded += l; total += t; }
        self.postMessage({ type: 'progress', loaded, total });
      }
    },
  });
  self.postMessage({ type: 'ready', device: webgpu ? 'webgpu' : 'wasm' });
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      if (!tts) await load();
      else self.postMessage({ type: 'ready' });
    } else if (msg.type === 'speak') {
      const audio = await tts.generate(msg.text, { voice: msg.voice, speed: msg.speed ?? 0.95 });
      const samples = audio.audio;
      self.postMessage({ type: 'audio', id: msg.id, samples, rate: audio.sampling_rate }, [samples.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err?.message ?? err) });
  }
};
