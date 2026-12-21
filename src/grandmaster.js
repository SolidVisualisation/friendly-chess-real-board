// Master Elias, realistic edition.
// Built on a photo-scanned head (Lee Perry-Smith by Infinite-Realities, CC BY 3.0) that we turn into an
// original old chess master: aged skin, cut-open eyes with real eyeballs and lids, a long white beard,
// moustache, bushy brows and side hair made from hair cards, gold spectacles and a robe.
// Facial animation (jaw, smile, brows) is done in the vertex shader using the scan's UV layout.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = (import.meta.env?.BASE_URL ?? './') + 'elias/';

const MOODS = {
  neutral:   { brow: 0, inner: 0, lid: -0.6, smile: 0.05, tilt: 0, jaw: 0 },
  pleased:   { brow: 0.1, inner: 0, lid: -0.55, smile: 0.55, tilt: 0.04, jaw: 0 },
  impressed: { brow: 0.6, inner: 0.2, lid: -0.95, smile: 0.25, tilt: -0.03, jaw: 0.15 },
  smug:      { brow: 0.15, inner: -0.3, lid: -0.45, smile: 0.7, tilt: 0.07, jaw: 0, asym: 0.4 },
  gleeful:   { brow: 0.4, inner: 0, lid: -0.5, smile: 1, tilt: 0.05, jaw: 0.2 },
  worried:   { brow: 0.3, inner: 0.8, lid: -0.9, smile: -0.4, tilt: -0.05, jaw: 0 },
  surprised: { brow: 1, inner: 0.2, lid: -1.05, smile: 0, tilt: 0, jaw: 0.5 },
  shocked:   { brow: 1, inner: 0.5, lid: -1.1, smile: -0.3, tilt: -0.05, jaw: 0.6 },
  grumpy:    { brow: -0.4, inner: -0.6, lid: -0.5, smile: -0.5, tilt: 0, jaw: 0 },
  thinking:  { brow: 0.2, inner: 0.1, lid: -0.5, smile: 0, tilt: 0.06, jaw: 0, asym: 0.5 },
};

// Landmarks in the scan's texture space (u right, v up).
const LIP = { left: 0.446, right: 0.556, v: 0.535 };

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// The same landmarks in the scan's 3D space (x right, y up, z towards the viewer).
const EYES3D = [
  { inner: [-0.46, 1.752], outer: [-1.09, 1.672], sag: 0.1 },
  { inner: [0.28, 1.735], outer: [0.876, 1.627], sag: 0.1 },
];
const LIPS3D = { left: [-0.473, 0.387], mid: [-0.089, 0.446], right: [0.327, 0.418] };

/** Is a point on the front of the face inside an eye opening (almond between the lids)? */
function inEye3D(x, y, z, e) {
  if (z < 1.2) return false;
  const [ix, iy] = e.inner, [ox, oy] = e.outer;
  const t = (x - ox) / (ix - ox);
  if (t < 0 || t > 1) return false;
  const sn = Math.sin(Math.PI * t);
  const base = oy + (iy - oy) * t - e.sag * sn;
  return y < base + 0.2 * Math.pow(sn, 0.7) && y > base - 0.035 * Math.pow(sn, 0.8);
}

function inLips3D(x, y, z) {
  if (z < 1.6) return false;
  const { left: L, mid: M, right: R } = LIPS3D;
  if (x < L[0] || x > R[0]) return false;
  const t = (x - L[0]) / (R[0] - L[0]);
  const line = (1 - t) * (1 - t) * L[1] + 2 * t * (1 - t) * (2 * M[1] - (L[1] + R[1]) / 2) + t * t * R[1];
  return Math.abs(y - line) < 0.02 * Math.pow(Math.sin(Math.PI * t), 0.6);
}

/** A strand texture for hair cards: many fine white/grey hairs with fading tips. */
function hairTexture(seed = 3) {
  const r = rand(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 1024;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 1024);
  for (let i = 0; i < 1400; i++) {
    const x = r() * 256;
    const len = 500 + r() * 524;
    const shade = 150 + Math.floor(r() * 100);
    const warm = Math.floor(r() * 14);
    g.strokeStyle = `rgba(${shade},${shade - warm / 2},${shade - warm},${0.3 + r() * 0.6})`;
    g.lineWidth = 0.6 + r() * 1.3;
    g.beginPath();
    g.moveTo(x, 0);
    const wob = (r() - 0.5) * 30;
    g.bezierCurveTo(x + wob, len * 0.33, x - wob, len * 0.66, x + wob * 0.5, len);
    g.stroke();
  }
  // fade the tips and the card edges
  const img = g.getImageData(0, 0, 256, 1024);
  for (let y = 0; y < 1024; y++) {
    const fy = y > 700 ? Math.max(0, 1 - (y - 700) / 324) : 1;
    for (let x = 0; x < 256; x++) {
      const fx = Math.min(1, Math.min(x, 255 - x) / 30);
      img.data[(y * 256 + x) * 4 + 3] *= fy * fx;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** An iris texture: radial fibres in grey-blue with a dark limbal ring. */
function irisTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rand(11);
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, '#1a1410');
  grd.addColorStop(0.22, '#3d3528');
  grd.addColorStop(0.35, '#5f7a8c');
  grd.addColorStop(0.8, '#4c6577');
  grd.addColorStop(0.93, '#26323b');
  grd.addColorStop(1, '#e9e2d8');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) {
    const a = r() * Math.PI * 2;
    const r0 = 30 + r() * 20, r1 = 80 + r() * 38;
    g.strokeStyle = r() < 0.5 ? `rgba(160,185,200,${0.15 + r() * 0.25})` : `rgba(30,40,50,${0.15 + r() * 0.2})`;
    g.lineWidth = 0.6 + r() * 1.4;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
    g.lineTo(128 + Math.cos(a + (r() - 0.5) * 0.2) * r1, 128 + Math.sin(a + (r() - 0.5) * 0.2) * r1);
    g.stroke();
  }
  g.fillStyle = '#050505';
  g.beginPath(); g.arc(128, 128, 30, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A ribbon (hair card) along a curve, oriented using a reference normal. */
function card(curve, normal, width, segments = 10, taper = 0.55) {
  const pos = [], uv = [], idx = [], col = [];
  const tint = 0.85 + Math.random() * 0.15;
  const pts = curve.getSpacedPoints(segments);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const tan = curve.getTangentAt(Math.min(0.999, t)).normalize();
    const side = new THREE.Vector3().crossVectors(tan, normal).normalize();
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const w = width * (1 - taper * t) * 0.5;
    const p = pts[i];
    pos.push(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
    uv.push(0, 1 - t, 1, 1 - t);
    const shade = (0.55 + 0.45 * Math.min(1, t * 2.5)) * tint;   // darker near the roots, like real hair
    col.push(shade, shade, shade * 0.98, shade, shade, shade * 0.98);
    if (i < segments) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Grandmaster {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    this.camera = new THREE.PerspectiveCamera(22, 1, 0.5, 200);

    this.state = { ...MOODS.neutral, asym: 0 };
    this.target = { ...MOODS.neutral, asym: 0 };
    this.mouthOpen = 0;
    this.talking = false;
    this.talkPulse = 0;
    this.lookMode = 'player';
    this.nextBlink = 1.5;
    this.blinkT = -1;
    this.saccade = new THREE.Vector2();
    this.nextSaccade = 1;
    this.levelSource = null;   // () => loudness 0..1 of the voice actually playing, or null
    this.clock = new THREE.Clock();
    this.t = 0;
    this.uniforms = {
      uJaw: { value: 0 }, uSmile: { value: 0 }, uBrowL: { value: 0 }, uBrowR: { value: 0 }, uInner: { value: 0 },
      uJawPivot: { value: new THREE.Vector3(0, 1.0, -0.6) },
    };

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.head = new THREE.Group();     // rotates for nods and glances
    this.root.add(this.head);
    this.buildLights();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.ready = this.load().catch((err) => console.error('Could not build Master Elias', err));
    this.running = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff1e0, 0x2a1d24, 0.5));
    const key = new THREE.DirectionalLight(0xffe4c8, 2.6);
    key.position.set(6, 8, 12);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xc8d4ff, 0.5);
    fill.position.set(-10, 2, 8);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xbfd0ff, 2.2);
    rim.position.set(-6, 6, -10);
    this.scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffd8a8, 1.2);
    rim2.position.set(8, 3, -8);
    this.scene.add(rim2);
  }

  async load() {
    const tl = new THREE.TextureLoader();
    const [gltf, map, normalMap] = await Promise.all([
      new GLTFLoader().loadAsync(BASE + 'head.glb'),
      tl.loadAsync(BASE + 'head-color.jpg'),
      tl.loadAsync(BASE + 'head-normal.jpg'),
    ]);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    let src = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry.clone();
    src.updateMatrixWorld(true);
    geo.applyMatrix4(src.matrixWorld);
    this.skinColor = this.sampleSkin(map.image);
    this.buildHead(geo, map, normalMap);
    this.buildEyes(geo);
    this.buildMouth(geo);
    this.buildHair(geo);
    this.buildGlasses();
    this.loaded = true;
  }

  /** Average skin colour around the eyes, for the eyelids. */
  sampleSkin(image) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.drawImage(image, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (const [u, v] of [[0.42, 0.67], [0.58, 0.67], [0.42, 0.73], [0.58, 0.73]]) {
      const x = Math.floor(u * 64), y = Math.floor((1 - v) * 64);
      const i = (y * 64 + x) * 4;
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
    return new THREE.Color(`rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(b / n)})`);
  }

  buildHead(geo, map, normalMap) {
    // Cut the eye and mouth openings.
    const P = geo.attributes.position;
    const idx = geo.index.array;
    const keep = [];
    this.eyeRims = [[], []];
    this.lipRim = [];
    for (let i = 0; i < idx.length; i += 3) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { cx += P.getX(idx[i + k]); cy += P.getY(idx[i + k]); cz += P.getZ(idx[i + k]); }
      cx /= 3; cy /= 3; cz /= 3;
      const e = EYES3D.findIndex((eye) => inEye3D(cx, cy, cz, eye));
      if (e >= 0) { this.eyeRims[e].push(idx[i], idx[i + 1], idx[i + 2]); continue; }
      if (inLips3D(cx, cy, cz)) { this.lipRim.push(idx[i], idx[i + 1], idx[i + 2]); continue; }
      keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    geo.setIndex(keep);
    geo.computeBoundingBox();
    this.headGeo = geo;

    const mat = new THREE.MeshPhysicalMaterial({
      map, normalMap, normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.58, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffb8a0),
    });
    const U = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uJaw, uSmile, uBrowL, uBrowR, uInner;
          uniform vec3 uJawPivot;
          varying vec3 vObjPos;
          float g2(vec2 p, vec2 c, vec2 s) { vec2 d = (p - c) / s; return exp(-dot(d, d)); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 tuv = uv;
          float side = smoothstep(0.31, 0.39, tuv.x) * smoothstep(0.69, 0.61, tuv.x);
          float wj = smoothstep(${LIP.v.toFixed(3)} + 0.001, ${LIP.v.toFixed(3)} - 0.025, tuv.y) * smoothstep(0.25, 0.40, tuv.y) * side;
          vec3 pj = transformed - uJawPivot;
          float a = uJaw * wj;
          transformed = uJawPivot + vec3(pj.x, pj.y * cos(a) - pj.z * sin(a), pj.y * sin(a) + pj.z * cos(a));
          float wsL = g2(tuv, vec2(${LIP.left.toFixed(3)}, ${LIP.v.toFixed(3)}), vec2(0.028, 0.03));
          float wsR = g2(tuv, vec2(${LIP.right.toFixed(3)}, ${LIP.v.toFixed(3)}), vec2(0.028, 0.03));
          transformed += vec3(-0.06 * wsL + 0.06 * wsR, 0.16 * (wsL + wsR), -0.04 * (wsL + wsR)) * uSmile;
          float wbL = g2(tuv, vec2(0.425, 0.755), vec2(0.055, 0.03));
          float wbR = g2(tuv, vec2(0.575, 0.755), vec2(0.055, 0.03));
          float innerL = g2(tuv, vec2(0.465, 0.75), vec2(0.03, 0.03));
          float innerR = g2(tuv, vec2(0.535, 0.75), vec2(0.03, 0.03));
          transformed.y += 0.22 * (uBrowL * wbL + uBrowR * wbR) + 0.16 * uInner * (innerL + innerR);
          transformed.z += 0.05 * uInner * (innerL + innerR) * -1.0;
          vObjPos = transformed;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vObjPos;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            float l = dot(c, vec3(0.299, 0.587, 0.114));
            c = mix(c, vec3(l), 0.18) * vec3(1.06, 1.0, 0.97);           // older, paler skin
            vec2 t = vMapUv;
            // grey the original dark brows and stubble so the white hair cards sit on pale skin
            float brows = smoothstep(0.035, 0.0, abs(t.y - 0.752)) * smoothstep(0.36, 0.40, t.x) * smoothstep(0.64, 0.60, t.x);
            float stubble = smoothstep(0.60, 0.52, t.y) * smoothstep(0.30, 0.42, t.y) * smoothstep(0.30, 0.38, t.x) * smoothstep(0.70, 0.62, t.x);
            c = mix(c, c * 0.35 + vec3(0.5, 0.42, 0.38) * (0.7 + 0.5 * l), brows * 0.7 + stubble * 0.3);
            // age spots on the scalp and temples
            float spots = smoothstep(0.72, 0.8, vnoise(t * 90.0)) * smoothstep(0.78, 0.9, t.y);
            c = mix(c, c * vec3(0.86, 0.76, 0.68), spots * 0.35);
            // robe over the shoulders and chest
            float neck = -2.15 + 0.22 * abs(vObjPos.x);
            float robe = smoothstep(neck + 0.03, neck - 0.03, vObjPos.y);
            float trim = smoothstep(neck + 0.03, neck - 0.03, vObjPos.y) * smoothstep(neck - 0.33, neck - 0.27, vObjPos.y);
            float folds = 0.6 + 0.45 * vnoise(vec2(vObjPos.x * 2.2, vObjPos.y * 0.3)) + 0.1 * vnoise(vObjPos.xy * 14.0);
            vec3 cloth = vec3(0.07, 0.035, 0.11) * folds;
            c = mix(c, cloth, robe);
            c = mix(c, vec3(0.75, 0.55, 0.2) * (0.85 + 0.15 * vnoise(vObjPos.xy * 30.0)), trim);
            diffuseColor.rgb = c;
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          { float neck = -2.15 + 0.22 * abs(vObjPos.x);
            float robe = smoothstep(neck + 0.03, neck - 0.03, vObjPos.y);
            float trim = robe * smoothstep(neck - 0.33, neck - 0.27, vObjPos.y);
            roughnessFactor = mix(roughnessFactor, 0.85, robe);
            roughnessFactor = mix(roughnessFactor, 0.35, trim); }`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          { float neck = -2.15 + 0.22 * abs(vObjPos.x);
            float trim = smoothstep(neck + 0.03, neck - 0.03, vObjPos.y) * smoothstep(neck - 0.33, neck - 0.27, vObjPos.y);
            metalnessFactor = mix(metalnessFactor, 0.9, trim); }`);
    };
    this.headMesh = new THREE.Mesh(geo, mat);
    this.head.add(this.headMesh);
  }

  /** Centre, outward normal and width of an opening, from the triangles we removed. */
  openingFrame(tris) {
    const P = this.headGeo.attributes.position, N = this.headGeo.attributes.normal;
    const c = new THREE.Vector3(), n = new THREE.Vector3();
    const pts = [];
    for (const i of tris) {
      const p = new THREE.Vector3().fromBufferAttribute(P, i);
      pts.push(p); c.add(p);
      n.add(new THREE.Vector3().fromBufferAttribute(N, i));
    }
    c.divideScalar(tris.length);
    // The scan's normals around closed lids are unreliable; face openings point forward and a little outward.
    n.set(c.x * 0.22, 0.08, 1).normalize();
    let w = 0;
    for (const a of pts) for (const b of pts) w = Math.max(w, Math.abs(a.x - b.x));
    let h = 0;
    for (const a of pts) h = Math.max(h, Math.abs(a.y - c.y));
    return { c, n, w, h };
  }

  buildEyes() {
    const irisTex = irisTexture();
    const sclera = new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xf2ece4, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    const irisMat = new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03 });
    const lidMat = new THREE.MeshPhysicalMaterial({ color: this.skinColor, roughness: 0.6, sheen: 0.3, sheenColor: new THREE.Color(0xffb8a0) });
    const lashMat = new THREE.MeshStandardMaterial({ color: 0x8a7f78, roughness: 0.8 });
    this.eyes = [];
    this.upperLids = [];
    this.eyeFrames = [];
    for (let e = 0; e < 2; e++) {
      const f = this.openingFrame(this.eyeRims[e]);
      const R = f.w * 0.55;
      const center = f.c.clone().addScaledVector(f.n, -R * 0.92);
      this.eyeFrames.push({ ...f, R, center });
      const socket = new THREE.Group();
      socket.position.copy(center);
      this.head.add(socket);
      const eye = new THREE.Group();
      socket.add(eye);
      const ball = new THREE.SphereGeometry(R, 48, 32);
      const bp = ball.attributes.position, bc = [];
      for (let i = 0; i < bp.count; i++) {
        const front = Math.max(0, bp.getZ(i) / R);           // shade the sides of the eyeball, as the lids do
        const k = 0.45 + 0.55 * Math.pow(front, 0.6);
        bc.push(k, k * 0.96, k * 0.94);
      }
      ball.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
      eye.add(new THREE.Mesh(ball, sclera));
      // iris as a slightly domed cap on the front of the eyeball
      const irisGeo = new THREE.SphereGeometry(R * 1.003, 48, 16, 0, Math.PI * 2, 0, 0.52);
      irisGeo.rotateX(Math.PI / 2);
      const iris = new THREE.Mesh(irisGeo, irisMat);
      // map the cap's UVs to a disc
      const pos = irisGeo.attributes.position, uvs = irisGeo.attributes.uv;
      const rad = Math.sin(0.52) * R;
      for (let i = 0; i < pos.count; i++) uvs.setXY(i, 0.5 + pos.getX(i) / (2 * rad), 0.5 + pos.getY(i) / (2 * rad));
      eye.add(iris);
      this.eyes.push(eye);
      const lidGeo = new THREE.SphereGeometry(R * 1.06, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
      const upper = new THREE.Mesh(lidGeo, lidMat);
      socket.add(upper);
      this.upperLids.push(upper);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(R * 1.06, R * 0.035, 6, 40, Math.PI), lashMat);
      lash.rotation.x = Math.PI / 2;
      upper.add(lash);
      const lower = new THREE.Mesh(lidGeo, lidMat);
      lower.rotation.x = Math.PI + 0.85;
      socket.add(lower);
    }
  }

  buildMouth() {
    const f = this.lipRim.length ? this.openingFrame(this.lipRim) : null;
    if (!f) return;
    this.mouthFrame = f;
    const cavity = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: 0x3a1210, roughness: 1 }));
    cavity.scale.set(f.w * 0.5, f.w * 0.3, f.w * 0.25);
    cavity.position.copy(f.c).addScaledVector(f.n, -f.w * 0.22);
    this.head.add(cavity);
    const teeth = new THREE.Mesh(new THREE.CylinderGeometry(f.w * 0.34, f.w * 0.34, f.w * 0.07, 24, 1, true, -1.1, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.4 }));
    teeth.rotation.y = Math.PI;
    teeth.position.copy(f.c).addScaledVector(f.n, -f.w * 0.3).add(new THREE.Vector3(0, f.w * 0.04, 0));
    this.head.add(teeth);
    this.uniforms.uJawPivot.value.set(0, f.c.y + 0.75, f.c.z - 2.6);
  }

  /** Hair cards: beard, moustache, brows and side hair, rooted on the scan's surface. */
  buildHair(geo) {
    const r = rand(5);
    const P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv;
    const tex = hairTexture(3);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.45, sheen: 0.3,
      sheenColor: new THREE.Color(0xfff6ea), color: 0xe8e3dc, alphaToCoverage: true, vertexColors: true,
    });
    const matShadow = mat.clone();
    matShadow.color = new THREE.Color(0xd2ccc2);
    // Front-most surface of the head per height, to keep the beard on top of the chin and chest.
    const front = new Map();
    for (let i = 0; i < P.count; i++) {
      if (Math.abs(P.getX(i)) > 1.6) continue;
      const k = Math.round(P.getY(i) * 4);
      front.set(k, Math.max(front.get(k) ?? -9, P.getZ(i)));
    }
    const frontZ = (y) => front.get(Math.round(y * 4)) ?? -9;
    const roots = (pred, n) => {
      const cand = [];
      for (let i = 0; i < P.count; i++) if (pred(UV.getX(i), UV.getY(i))) cand.push(i);
      const out = [];
      for (let k = 0; k < n && cand.length; k++) {
        const i = cand[Math.floor(r() * cand.length)];
        out.push({ p: new THREE.Vector3().fromBufferAttribute(P, i), n: new THREE.Vector3().fromBufferAttribute(N, i), u: UV.getX(i), v: UV.getY(i) });
      }
      return out;
    };
    const layers = [[], []];
    const down = new THREE.Vector3(0, -1, 0);

    // Beard
    const beardMask = (u, v) => {
      const du = Math.abs(u - 0.5);
      if (du > 0.2) return false;
      const top = 0.515 + 0.11 * Math.pow(du / 0.19, 2);
      if (v > top || v < 0.37) return false;
      const m = ((u - 0.5) / 0.07) ** 2 + ((v - LIP.v) / 0.016) ** 2;
      return m > 1;
    };
    for (const root of roots(beardMask, 2000)) {
      const { p, n } = root;
      const centre = 1 - Math.min(1, Math.abs(p.x) / 2.4);
      const L = 2.2 + 3.6 * centre * centre + r() * 0.8;
      const pts = [p.clone().addScaledVector(n, -0.03)];
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const q = p.clone()
          .addScaledVector(n, 0.25 * Math.sin(t * Math.PI * 0.7) + 0.15 * t)
          .addScaledVector(down, L * t);
        q.x = p.x * (1 - 0.55 * t * t) + Math.sin(t * 6 + p.y * 3) * 0.06;
        q.z = Math.max(q.z, frontZ(q.y) + 0.12 + 0.2 * t + 0.25 * centre * t);
        pts.push(q);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      layers[r() < 0.7 ? 0 : 1].push(card(curve, n.clone().lerp(new THREE.Vector3(0, 0, 1), 0.5).normalize(), 0.14 + r() * 0.16, 12, 0.6));
    }
    // Moustache: from under the nose, drooping past the mouth corners
    for (const root of roots((u, v) => Math.abs(u - 0.5) < 0.065 && v > LIP.v + 0.012 && v < LIP.v + 0.04, 450)) {
      const { p, n } = root;
      const sx = Math.sign(p.x || (r() - 0.5));
      const L = 1.1 + r() * 0.8;
      const pts = [p.clone().addScaledVector(n, -0.02)];
      for (let s = 1; s <= 5; s++) {
        const t = s / 5;
        const q = new THREE.Vector3(
          p.x + sx * (0.55 * t + 0.1) * L * 0.6,
          p.y - 0.15 * t - L * t * t * 0.75,
          p.z + 0.12 * Math.sin(t * Math.PI) + 0.05 - t * 0.25,
        );
        q.z = Math.max(q.z, frontZ(q.y) + 0.1);
        pts.push(q);
      }
      layers[0].push(card(new THREE.CatmullRomCurve3(pts), n, 0.13 + r() * 0.1, 8, 0.7));
    }
    // Eyebrows: bushy, long at the outer ends
    this.browCards = [[], []];
    for (const root of roots((u, v) => Math.abs(v - 0.752) < 0.012 && ((u > 0.385 && u < 0.468) || (u > 0.532 && u < 0.615)), 420)) {
      const { p, n, u } = root;
      const sx = u < 0.5 ? -1 : 1;
      const outer = sx < 0 ? (0.468 - u) / 0.083 : (u - 0.532) / 0.083;
      const L = 0.22 + 0.4 * outer * outer + r() * 0.1;
      const pts = [p.clone().addScaledVector(n, -0.02)];
      for (let s = 1; s <= 4; s++) {
        const t = s / 4;
        pts.push(p.clone().addScaledVector(n, 0.08 * Math.sin(t * Math.PI) + 0.03)
          .add(new THREE.Vector3(sx * L * t * 0.9, 0.06 * t - outer * outer * 0.25 * t * t, 0)));
      }
      const g = card(new THREE.CatmullRomCurve3(pts), n, 0.05 + r() * 0.04, 5, 0.5);
      this.browCards[sx < 0 ? 0 : 1].push(g);
    }
    // Side and back hair: a white fringe around the bald crown
    for (const root of roots((u, v) => v > 0.6 && v < 0.76 && (u < 0.2 || u > 0.8), 1100)) {
      const { p, n } = root;
      const L = 1.0 + r() * 1.3;
      const pts = [p.clone().addScaledVector(n, -0.03)];
      for (let s = 1; s <= 5; s++) {
        const t = s / 5;
        pts.push(p.clone().addScaledVector(n, 0.22 * Math.sin(t * Math.PI * 0.8) + 0.04).addScaledVector(down, L * t)
          .add(new THREE.Vector3(Math.sin(t * 4 + p.z) * 0.08, 0, -0.15 * t)));
      }
      layers[r() < 0.6 ? 0 : 1].push(card(new THREE.CatmullRomCurve3(pts), n, 0.16 + r() * 0.14, 8, 0.6));
    }
    this.head.add(new THREE.Mesh(mergeGeometries(layers[0]), mat));
    this.head.add(new THREE.Mesh(mergeGeometries(layers[1]), matShadow));
    this.browMeshes = this.browCards.map((list) => {
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      this.head.add(m);
      return m;
    });
  }

  buildGlasses() {
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 1, roughness: 0.25 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.02, clearcoat: 1, metalness: 0 });
    const g = new THREE.Group();
    const rims = [];
    for (const f of this.eyeFrames) {
      const pos = f.center.clone().addScaledVector(f.n, f.R * 2.7).add(new THREE.Vector3(0, -f.R * 0.2, 0));
      const radius = f.R * 1.3;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 10, 64), gold);
      rim.position.copy(pos);
      rim.lookAt(pos.clone().add(new THREE.Vector3(f.n.x * 0.3, 0, 1)));
      g.add(rim);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), glass);
      lens.position.copy(pos);
      lens.quaternion.copy(rim.quaternion);
      g.add(lens);
      rims.push({ pos, radius });
    }
    if (rims.length === 2) {
      const [a, b] = rims.sort((x, y) => x.pos.x - y.pos.x);
      const bridge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
        a.pos.clone().add(new THREE.Vector3(a.radius, 0.05, 0)),
        new THREE.Vector3((a.pos.x + b.pos.x) / 2, a.pos.y + 0.2, a.pos.z + 0.05),
        b.pos.clone().add(new THREE.Vector3(-b.radius, 0.05, 0))), 12, 0.022, 6), gold);
      g.add(bridge);
      for (const [rim, sx] of [[a, -1], [b, 1]]) {
        const start = rim.pos.clone().add(new THREE.Vector3(sx * rim.radius, 0.05, 0));
        const end = new THREE.Vector3(sx * 1.72, rim.pos.y + 0.12, rim.pos.z - 2.3);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(start, end), 4, 0.02, 6), gold));
      }
    }
    this.head.add(g);
  }

  resize() {
    const w = this.container.clientWidth || 400;
    const h = this.container.clientHeight || 400;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Frame from the top of the head to the chest; pull back on narrow panels.
    const dist = 21 / Math.min(1, Math.max(0.55, w / h * 1.05));
    this.camera.position.set(0, 1.2, dist);
    this.camera.lookAt(0, 0.1, 0);
    this.camera.updateProjectionMatrix();
  }

  setMood(name) {
    this.target = { ...MOODS.neutral, asym: 0, ...(MOODS[name] ?? {}) };
    this.moodName = name;
    clearTimeout(this.moodTimer);
    if (name !== 'neutral' && name !== 'thinking') this.moodTimer = setTimeout(() => this.setMood('neutral'), 6000);
  }

  look(mode) { this.lookMode = mode; }
  startTalking() { this.talking = true; }
  stopTalking() { this.talking = false; }
  pulse() { this.talkPulse = 1; }

  loop() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.t += dt;
    this.animate(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }

  animate(dt) {
    const t = this.t;
    const s = this.state, g = this.target;
    const k = 1 - Math.exp(-dt * 6);
    for (const key of Object.keys(g)) s[key] = (s[key] ?? 0) + ((g[key] ?? 0) - (s[key] ?? 0)) * k;

    // Head: slow idle sway, nods while talking, glances
    let yaw = Math.sin(t * 0.31) * 0.04, pitch = Math.sin(t * 0.23) * 0.025;
    let eyeX = 0, eyeY = 0;
    if (this.lookMode === 'board') { yaw += 0.22; pitch += 0.1; eyeX = 0.35; eyeY = -0.25; }
    if (this.lookMode === 'up') { yaw -= 0.08; pitch -= 0.08; eyeX = -0.25; eyeY = 0.3; }
    if (this.talking) { pitch += Math.sin(t * 4.1) * 0.012; yaw += Math.sin(t * 2.3) * 0.015; }
    const hk = 1 - Math.exp(-dt * 2.5);
    this.head.rotation.y += (yaw - this.head.rotation.y) * hk;
    this.head.rotation.x += (pitch - this.head.rotation.x) * hk;
    this.head.rotation.z += (s.tilt - this.head.rotation.z) * hk;
    this.root.position.y = Math.sin(t * 1.3) * 0.02;

    // Small eye saccades make the gaze feel alive
    this.nextSaccade -= dt;
    if (this.nextSaccade <= 0) {
      this.saccade.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.05);
      this.nextSaccade = 0.6 + Math.random() * 2;
    }
    if (this.eyes) {
      // aim the eyes at the camera (the player), compensating for head rotation
      const camLocal = this.head.worldToLocal(this.camera.position.clone());
      for (const [i, eye] of this.eyes.entries()) {
        const c = this.eyeFrames[i].center;
        const d = camLocal.clone().sub(c);
        const ty = Math.atan2(d.x, d.z) + eyeX * 0.5 + this.saccade.x;
        const tx = -Math.atan2(d.y, Math.hypot(d.x, d.z)) - eyeY * 0.5 + this.saccade.y;
        eye.rotation.y += (ty - eye.rotation.y) * Math.min(1, dt * 20);
        eye.rotation.x += (tx - eye.rotation.x) * Math.min(1, dt * 20);
      }
      // Blink
      this.nextBlink -= dt;
      if (this.nextBlink <= 0 && this.blinkT < 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 4; }
      let blink = 0;
      if (this.blinkT >= 0) {
        this.blinkT += dt;
        blink = Math.sin(Math.min(1, this.blinkT / 0.17) * Math.PI);
        if (this.blinkT > 0.17) this.blinkT = -1;
      }
      this.upperLids.forEach((lid, i) => {
        const asym = (i === 0 ? 1 : -1) * s.asym * 0.5;
        const open = s.lid + asym + 0.12 * Math.max(0, s.smile);  // smiling squints a little
        lid.rotation.x = open + (1.35 - open) * blink;
      });
    }

    // Brows
    const asymB = s.asym * 0.6;
    this.uniforms.uBrowL.value = s.brow + asymB;
    this.uniforms.uBrowR.value = s.brow - asymB;
    this.uniforms.uInner.value = s.inner;
    this.browMeshes?.forEach((m, i) => {
      const b = i === 0 ? s.brow + asymB : s.brow - asymB;
      m.position.y = 0.22 * b * 0.9 + 0.12 * s.inner * 0.5;
      m.rotation.z = (i === 0 ? -1 : 1) * s.inner * 0.04;
    });
    this.uniforms.uSmile.value = s.smile;

    // Mouth: follow the real loudness of the voice when we have it
    this.talkPulse = Math.max(0, this.talkPulse - dt * 4);
    let open = s.jaw * 0.6;
    const level = this.levelSource?.();
    if (this.talking) {
      if (level != null) open += Math.min(1, level * 1.4);
      else {
        const n = (Math.sin(t * 17) + Math.sin(t * 11.3 + 1) + Math.sin(t * 23.7 + 2)) / 3;
        open += 0.35 + 0.35 * n + 0.3 * this.talkPulse;
      }
    }
    this.mouthOpen += (Math.max(0, open) - this.mouthOpen) * (1 - Math.exp(-dt * 20));
    this.uniforms.uJaw.value = this.mouthOpen * 0.11;
  }
}
