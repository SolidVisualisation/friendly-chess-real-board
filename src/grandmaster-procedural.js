// Master Elias: an original, procedurally built 3D old chess master with a long white beard.
// He looks at the player, blinks, talks (mouth follows speech) and changes expression with the game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const MOODS = {
  neutral:  { brow: 0, inner: 0, lid: -0.75, smile: 0.1, tilt: 0, squint: 0, jaw: 0 },
  pleased:  { brow: 0.03, inner: 0, lid: -0.7, smile: 0.6, tilt: 0.04, squint: 0.2, jaw: 0 },
  impressed:{ brow: 0.08, inner: 0.03, lid: -1.0, smile: 0.35, tilt: -0.03, squint: 0, jaw: 0.1 },
  smug:     { brow: 0.02, inner: -0.04, lid: -0.35, smile: 0.7, tilt: 0.08, squint: 0.35, jaw: 0, asym: 0.06 },
  gleeful:  { brow: 0.06, inner: 0, lid: -0.4, smile: 1, tilt: 0.06, squint: 0.6, jaw: 0.15 },
  worried:  { brow: 0.04, inner: 0.09, lid: -0.95, smile: -0.3, tilt: -0.05, squint: 0, jaw: 0 },
  surprised:{ brow: 0.1, inner: 0.02, lid: -1.1, smile: 0, tilt: 0, squint: 0, jaw: 0.35 },
  shocked:  { brow: 0.12, inner: 0.06, lid: -1.15, smile: -0.2, tilt: -0.06, squint: 0, jaw: 0.45 },
  grumpy:   { brow: -0.04, inner: -0.08, lid: -0.45, smile: -0.4, tilt: 0, squint: 0.1, jaw: 0 },
  thinking: { brow: 0.02, inner: 0.02, lid: -0.55, smile: 0, tilt: 0.07, squint: 0.1, jaw: 0, asym: 0.07 },
};

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Add vertical "combed hair" ridges to a rounded geometry. */
function combed(geo, freq, amp) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.x, v.z);
    const k = 1 + amp * (Math.sin(a * freq + Math.sin(v.y * 9) * 1.5) + 0.5 * Math.sin(a * freq * 2.3 + v.y * 4));
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

const BEARD_VOLUMES = [
  { c: new THREE.Vector3(0, -1.05, 0.5), r: new THREE.Vector3(0.6, 1.05, 0.42) },
  { c: new THREE.Vector3(0, -0.78, 0.38), r: new THREE.Vector3(0.66, 0.42, 0.5) },
];

/** Push a point out of the beard's inner volumes so strands lie on top of them. */
function outside(p) {
  for (const { c, r } of BEARD_VOLUMES) {
    const d = new THREE.Vector3((p.x - c.x) / r.x, (p.y - c.y) / r.y, (p.z - c.z) / r.z);
    const len = d.length();
    if (len < 1.04 && d.z > -0.2) {
      const k = 1.04 / Math.max(len, 1e-3);
      p.set(c.x + d.x * k * r.x, c.y + d.y * k * r.y, c.z + d.z * k * r.z);
    }
  }
  return p;
}

/** A hair strand: a tube along a smooth curve that tapers towards its tip. */
function strand(points, radius, segments, taper = 0.85) {
  const curve = new THREE.CatmullRomCurve3(points);
  const radial = 5;
  const g = new THREE.TubeGeometry(curve, segments, radius, radial);
  const pos = g.attributes.position;
  for (let s = 0; s <= segments; s++) {
    const c = curve.getPointAt(s / segments);
    const k = 1 - taper * (s / segments);
    for (let q = 0; q <= radial; q++) {
      const idx = s * (radial + 1) + q;
      pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k);
    }
  }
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
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    this.camera.position.set(0, -0.35, 7.4);
    this.camera.lookAt(0, -0.55, 0);

    this.state = { ...MOODS.neutral };
    this.target = { ...MOODS.neutral };
    this.mouthOpen = 0;
    this.talking = false;
    this.talkPulse = 0;
    this.lookMode = 'player';
    this.nextBlink = 1.5;
    this.blinkT = -1;
    this.clock = new THREE.Clock();
    this.t = 0;

    this.buildLights();
    this.buildCharacter();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.running = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xffe9d0, 0x302028, 0.9));
    const key = new THREE.DirectionalLight(0xffe2c0, 2.2);
    key.position.set(3, 4, 6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 1.6);
    rim.position.set(-5, 3, -3);
    this.scene.add(rim);
    const fill = new THREE.PointLight(0xffc080, 0.8, 20);
    fill.position.set(-3, -1.5, 4);
    this.scene.add(fill);
  }

  buildCharacter() {
    const r = rand(7);
    const skin = new THREE.MeshPhysicalMaterial({ color: 0xe6b49c, roughness: 0.6, sheen: 0.35, sheenColor: new THREE.Color(0xff9a80), sheenRoughness: 0.6 });
    const skinDark = new THREE.MeshStandardMaterial({ color: 0xc99580, roughness: 0.7 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.85 });
    const hairShade = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 });
    this.root = new THREE.Group();
    this.scene.add(this.root);

    // Body and robe
    this.body = new THREE.Group();
    this.root.add(this.body);
    const robeMat = new THREE.MeshStandardMaterial({ color: 0x3b2357, roughness: 0.8 });
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 2.1, 2.6, 48, 1, true), robeMat);
    robe.position.y = -2.45;
    this.body.add(robe);
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), robeMat);
    shoulders.scale.set(1.75, 0.55, 0.9);
    shoulders.position.set(0, -1.45, -0.15);
    this.body.add(shoulders);
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: 0.9, roughness: 0.35 });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 12, 64), gold);
    collar.rotation.x = Math.PI / 2 - 0.2;
    collar.position.set(0, -1.12, 0.02);
    collar.scale.set(1, 0.8, 1);
    this.body.add(collar);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.7, 24), skinDark);
    neck.position.set(0, -0.95, -0.05);
    this.body.add(neck);

    // Head pivot
    this.head = new THREE.Group();
    this.head.position.set(0, 0, 0);
    this.root.add(this.head);

    const headGeo = new THREE.SphereGeometry(1, 72, 56);
    const p = headGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      let { x, y, z } = v;
      x *= 0.86; y *= 1.0; z *= 0.95;
      if (y < 0) x *= 1 - 0.22 * Math.min(1, -y);           // narrower jaw
      if (z > 0.5 && y > 0.12 && y < 0.42) z += 0.05 * Math.sin(((y - 0.12) / 0.3) * Math.PI); // brow ridge
      for (const sx of [-1, 1]) {                            // eye sockets
        const d = Math.hypot(x - 0.3 * sx, y - 0.12);
        if (z > 0.4) z -= 0.07 * Math.exp(-(d * d) / 0.012);
        const c = Math.hypot(x - 0.42 * sx, y + 0.12);        // cheekbones
        if (z > 0.3) z += 0.05 * Math.exp(-(c * c) / 0.03);
      }
      if (y > 0.55) y -= 0.08 * (y - 0.55);                   // less of an egg on top
      p.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();
    this.head.add(new THREE.Mesh(headGeo, skin));

    // Forehead wrinkles
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.42 - i * 0.03, 0.008, 6, 40, Math.PI * 0.55), skinDark);
      w.position.set(0, 0.24 + i * 0.09, 0.62 - i * 0.04);
      w.rotation.set(-0.35 - i * 0.12, 0, Math.PI * 0.225);
      this.head.add(w);
    }

    // Ears
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin);
      ear.scale.set(0.07, 0.24, 0.15);
      ear.position.set(0.83 * sx, 0.02, -0.02);
      ear.rotation.y = 0.35 * sx;
      this.head.add(ear);
    }

    // Nose
    const nose = new THREE.Group();
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.26, 8, 16), skin);
    bridge.position.set(0, 0.0, 0.92);
    bridge.rotation.x = -0.35;
    nose.add(bridge);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 16), skin);
    tip.position.set(0, -0.17, 1.0);
    tip.scale.set(1, 0.9, 0.9);
    nose.add(tip);
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), skin);
      wing.position.set(0.1 * sx, -0.2, 0.92);
      nose.add(wing);
    }
    this.head.add(nose);

    // Eyes with lids
    const sclera = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.25 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x3d5f80, roughness: 0.4 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.2 });
    this.eyes = [];
    this.upperLids = [];
    for (const sx of [-1, 1]) {
      const socket = new THREE.Group();
      socket.position.set(0.3 * sx, 0.12, 0.74);
      this.head.add(socket);
      const eye = new THREE.Group();
      socket.add(eye);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 24), sclera));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.068, 32), irisMat);
      iris.position.z = 0.131;
      eye.add(iris);
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.032, 24), pupilMat);
      pupil.position.z = 0.1316;
      eye.add(pupil);
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.01, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.022, 0.024, 0.1322);
      eye.add(glint);
      this.eyes.push(eye);
      const lidGeo = new THREE.SphereGeometry(0.142, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      const upper = new THREE.Mesh(lidGeo, skin);
      socket.add(upper);
      this.upperLids.push(upper);
      const lower = new THREE.Mesh(lidGeo, skin);
      lower.rotation.x = Math.PI + 0.7;
      socket.add(lower);
      // bags under the eyes
      const bag = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 24, Math.PI * 0.8), skinDark);
      bag.position.set(0, -0.08, 0.1);
      bag.rotation.set(0.2, 0, Math.PI * 1.1);
      socket.add(bag);
    }

    // Round gold spectacles
    const wire = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1, roughness: 0.3 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0.1 });
    this.glasses = new THREE.Group();
    for (const sx of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.011, 8, 48), wire);
      rim.position.set(0.31 * sx, 0.06, 0.97);
      this.glasses.add(rim);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), glass);
      lens.position.copy(rim.position);
      this.glasses.add(lens);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.95, 6), wire);
      arm.rotation.x = Math.PI / 2;
      arm.rotation.y = 0.0;
      arm.position.set(0.47 * sx, 0.09, 0.5);
      arm.rotation.z = 0;
      this.glasses.add(arm);
    }
    const bridgeWire = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 16, Math.PI), wire);
    bridgeWire.position.set(0, 0.07, 1.0);
    this.glasses.add(bridgeWire);
    this.head.add(this.glasses);

    // Eyebrows: bushy tufts, long at the outer ends
    this.brows = [];
    const tuftGeo = new THREE.SphereGeometry(1, 8, 6);
    for (const sx of [-1, 1]) {
      const brow = new THREE.Group();
      brow.position.set(0.3 * sx, 0.34, 0.86);
      for (let i = 0; i < 70; i++) {
        const u = (i % 35) / 34; // 0 inner .. 1 outer
        const tuft = new THREE.Mesh(tuftGeo, r() < 0.3 ? hairShade : hairMat);
        const len = 0.06 + 0.07 * u * u + r() * 0.02;
        tuft.scale.set(len * 1.1, 0.024 + r() * 0.014, 0.03);
        tuft.position.set((u - 0.45) * 0.36 * sx, 0.03 * Math.sin(u * Math.PI) - 0.02 * u * u + (r() - 0.5) * 0.03, (r() - 0.5) * 0.03 - u * 0.08);
        tuft.rotation.z = sx * (0.15 - 0.5 * u * u + (r() - 0.5) * 0.4);
        tuft.rotation.y = -sx * 0.3 * u;
        brow.add(tuft);
      }
      this.head.add(brow);
      this.brows.push(brow);
    }

    // Side and back hair: a soft mass covered by wavy strands, bald on top
    const fluff = combed(new THREE.SphereGeometry(1, 20, 14), 18, 0.06);
    const tufts = [];
    for (let i = 0; i < 70; i++) {
      const ang = (0.45 + r() * 1.1) * Math.PI * (r() < 0.5 ? 1 : -1); // avoid the face
      const y = -0.2 + r() * 0.6;
      const rad = 0.8 - Math.max(0, y - 0.2) * 0.3;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.sin(ang) * rad * 0.9, y, Math.cos(ang) * rad * 0.95 - 0.05),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 0.4, ang, r() * 0.4)),
        new THREE.Vector3(0.16 + r() * 0.08, 0.2 + r() * 0.1, 0.14 + r() * 0.06),
      );
      tufts.push(m);
    }
    const hair = new THREE.InstancedMesh(fluff, hairShade, tufts.length);
    tufts.forEach((m, i) => hair.setMatrixAt(i, m));
    this.head.add(hair);
    const hairStrands = [];
    for (let i = 0; i < 320; i++) {
      const ang = (0.42 + r() * 1.16) * Math.PI * (r() < 0.5 ? 1 : -1);
      const y0 = 0.15 + r() * 0.45;
      const rad0 = 0.84 - Math.max(0, y0 - 0.2) * 0.35;
      const out = 0.12 + r() * 0.12;
      const y1 = -0.35 + r() * 0.3;
      const pts = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const rr = rad0 + out * Math.sin(t * Math.PI * 0.8) + 0.02;
        const a = ang + Math.sin(t * 5 + i) * 0.05;
        pts.push(new THREE.Vector3(Math.sin(a) * rr * 0.92, y0 + (y1 - y0) * t, Math.cos(a) * rr * 0.96 - 0.05));
      }
      hairStrands.push(strand(pts, 0.03 + r() * 0.025, 10));
    }
    this.head.add(new THREE.Mesh(mergeGeometries(hairStrands), hairMat));

    // Mouth (inside the beard): lips and opening are rebuilt from curves as he talks and smiles
    this.mouth = new THREE.Group();
    this.mouth.position.set(0, -0.52, 0.88);
    this.lipMat = new THREE.MeshStandardMaterial({ color: 0x9e5d55, roughness: 0.55 });
    this.mouthMat = new THREE.MeshStandardMaterial({ color: 0x220a0a, roughness: 0.9, side: THREE.DoubleSide });
    this.upperLip = new THREE.Mesh(new THREE.BufferGeometry(), this.lipMat);
    this.lowerLip = new THREE.Mesh(new THREE.BufferGeometry(), this.lipMat);
    this.mouthInner = new THREE.Mesh(new THREE.BufferGeometry(), this.mouthMat);
    this.mouth.add(this.mouthInner, this.upperLip, this.lowerLip);
    this.lipKey = '';
    this.head.add(this.mouth);

    // Cheeks that lift when he smiles
    this.cheeks = [];
    for (const sx of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), skin);
      ch.position.set(0.37 * sx, -0.16, 0.7);
      ch.scale.set(1, 0.8, 0.7);
      this.head.add(ch);
      this.cheeks.push(ch);
    }

    // Beard: a soft base volume plus hundreds of wavy strands
    this.beard = new THREE.Group();
    this.head.add(this.beard);
    const beardBase = new THREE.Mesh(combed(new THREE.SphereGeometry(1, 64, 40), 60, 0.025), hairShade);
    beardBase.scale.set(0.6, 1.05, 0.42);
    beardBase.position.set(0, -1.05, 0.5);
    this.beard.add(beardBase);
    const chin = new THREE.Mesh(combed(new THREE.SphereGeometry(1, 64, 40), 70, 0.02), hairMat);
    chin.scale.set(0.66, 0.42, 0.5);
    chin.position.set(0, -0.78, 0.38);
    this.beard.add(chin);
    this.beardStrands = this.buildStrands(r, hairMat, hairShade);
    this.beard.add(this.beardStrands);
    this.jaw = new THREE.Group();   // lower beard part moves with the jaw
    this.head.add(this.jaw);

    // Mustache: drooping strands from under the nose
    const must = [];
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 44; i++) {
        const j = () => (r() - 0.5) * 0.06;
        const len = 0.75 + r() * 0.35;
        const pts = [
          new THREE.Vector3(0.03 * sx + j(), -0.3 + j(), 1.02),
          new THREE.Vector3(0.2 * sx + j(), -0.33 + j(), 0.99),
          new THREE.Vector3(0.34 * sx + j(), -0.44 + j(), 0.92),
          new THREE.Vector3(0.42 * sx * len + j(), -0.5 - 0.3 * len + j(), 0.86 + j()),
        ];
        must.push(strand(pts, 0.034 + r() * 0.02, 12, 0.6));
      }
    }
    this.head.add(new THREE.Mesh(mergeGeometries(must), hairMat));
  }

  buildStrands(r, mat, mat2) {
    const geos = [[], []];
    for (let i = 0; i < 650; i++) {
      const u0 = r() * 2 - 1;
      const theta = Math.sign(u0) * Math.abs(u0) ** 1.4 * 1.55; // around the jaw, denser at the front
      const front = Math.cos(theta);
      let h = -0.1 - r() * 0.75;                     // start height
      if (Math.abs(theta) < 0.5 && h > -0.62) h = -0.62 - r() * 0.2; // keep the mouth clear
      const rad = 0.8 * (1 - 0.22 * Math.min(1, -h));
      const x0 = Math.sin(theta) * rad * 0.86, z0 = Math.cos(theta) * rad * 0.9;
      const len = 1.2 + 1.3 * front * front + r() * 0.35;
      const endY = h - len;
      const pts = [];
      const wave = r() * Math.PI * 2, amp = 0.03 + r() * 0.04;
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const bulge = Math.sin(t * Math.PI) * 0.25;
        const x = x0 * (1 - 0.6 * t) + Math.sin(t * 9 + wave) * amp + Math.sign(x0) * bulge * Math.abs(Math.sin(theta)) * 0.6;
        const z = z0 + (0.25 + 0.25 * front) * Math.sin(t * Math.PI * 0.6) + bulge * front * 0.5 - t * t * 0.15;
        const y = h + (endY - h) * t;
        pts.push(outside(new THREE.Vector3(x, y, Math.max(z, 0.05 + 0.3 * front))));
      }
      const g = strand(pts, 0.035 + r() * 0.03, 14);
      geos[r() < 0.75 ? 0 : 1].push(g);
    }
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(mergeGeometries(geos[0]), mat));
    grp.add(new THREE.Mesh(mergeGeometries(geos[1]), mat2));
    return grp;
  }

  updateLips(smile, open) {
    const key = `${smile.toFixed(2)}:${open.toFixed(2)}`;
    if (key === this.lipKey) return;
    this.lipKey = key;
    const w = 0.15 * (1 + 0.2 * smile);
    const corner = 0.045 * smile;            // corners up for a smile, down for a frown
    const gap = 0.006 + 0.1 * open;
    const up = (t) => new THREE.Vector3(w * t, corner * t * t + 0.004 * open, 0.02 * (1 - t * t));
    const lo = (t) => new THREE.Vector3(w * t, corner * t * t - gap * (1 - t * t), 0.02 * (1 - t * t));
    const curve = (fn) => new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map(fn));
    const old = [this.upperLip.geometry, this.lowerLip.geometry, this.mouthInner.geometry];
    this.upperLip.geometry = strand(curve(up).getPoints(8), 0.022, 16, 0);
    this.lowerLip.geometry = strand(curve(lo).getPoints(8), 0.026, 16, 0);
    const shape = new THREE.Shape();
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const p = up(-1 + (2 * i) / n);
      i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y);
    }
    for (let i = n; i >= 0; i--) {
      const p = lo(-1 + (2 * i) / n);
      shape.lineTo(p.x, p.y);
    }
    this.mouthInner.geometry = new THREE.ShapeGeometry(shape);
    old.forEach((g) => g.dispose());
  }

  resize() {
    const w = this.container.clientWidth || 400;
    const h = this.container.clientHeight || 400;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the head and beard framed on tall and wide panels alike.
    this.camera.position.z = w / h < 0.8 ? 7.4 / Math.max(0.55, w / h) * 0.8 : 7.4;
    this.camera.updateProjectionMatrix();
  }

  setMood(name) {
    this.target = { ...MOODS.neutral, ...(MOODS[name] ?? {}) };
    this.moodName = name;
    clearTimeout(this.moodTimer);
    if (name !== 'neutral' && name !== 'thinking') {
      this.moodTimer = setTimeout(() => this.setMood('neutral'), 6000);
    }
  }

  /** 'player' (look at the camera), 'board' (glance toward the 2D board) or 'up' (thinking). */
  look(mode) {
    this.lookMode = mode;
  }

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

  /** Advance the animation by dt seconds (exposed so tests can step it without a render loop). */
  animate(dt) {
    const t = this.t;
    const s = this.state, g = this.target;
    const k = 1 - Math.exp(-dt * 6);
    for (const key of Object.keys(g)) s[key] = (s[key] ?? 0) + ((g[key] ?? 0) - (s[key] ?? 0)) * k;
    s.asym = s.asym ?? 0;

    // Head: gentle idle sway plus look direction
    let yaw = Math.sin(t * 0.37) * 0.05, pitch = Math.sin(t * 0.29) * 0.03;
    let eyeX = 0, eyeY = 0;
    if (this.lookMode === 'board') { yaw += 0.28; pitch += 0.12; eyeX = 0.35; eyeY = -0.25; }
    if (this.lookMode === 'up') { yaw -= 0.1; pitch -= 0.1; eyeX = -0.25; eyeY = 0.3; }
    if (this.talking) { pitch += Math.sin(t * 5.3) * 0.015; yaw += Math.sin(t * 3.1) * 0.02; }
    const hk = 1 - Math.exp(-dt * 3);
    this.head.rotation.y += (yaw - this.head.rotation.y) * hk;
    this.head.rotation.x += (pitch - this.head.rotation.x) * hk;
    this.head.rotation.z += (s.tilt - this.head.rotation.z) * hk;
    this.body.rotation.y = this.head.rotation.y * 0.25;
    this.body.position.y = Math.sin(t * 1.4) * 0.012;  // breathing

    for (const eye of this.eyes) {
      eye.rotation.y += (eyeX * 0.6 + Math.sin(t * 0.7) * 0.03 - eye.rotation.y) * k;
      eye.rotation.x += (-eyeY * 0.6 - eye.rotation.x) * k;
    }

    // Blinking
    this.nextBlink -= dt;
    if (this.nextBlink <= 0 && this.blinkT < 0) { this.blinkT = 0; this.nextBlink = 2 + Math.random() * 4; }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      blink = Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI);
      if (this.blinkT > 0.16) this.blinkT = -1;
    }
    this.upperLids.forEach((lid, i) => {
      const asym = i === 0 ? s.asym : -s.asym;
      const open = s.lid + s.squint * 0.45 + asym * 3;
      lid.rotation.x = open + (1.25 - open) * blink;
    });

    // Eyebrows
    this.brows.forEach((brow, i) => {
      const sx = i === 0 ? -1 : 1;
      const asym = i === 0 ? s.asym : -s.asym;
      brow.position.y = 0.33 + s.brow + asym;
      brow.rotation.z = sx * -s.inner * 2.2;
    });

    // Cheeks rise with a smile
    this.cheeks.forEach((ch) => {
      ch.position.y = -0.16 + Math.max(0, s.smile) * 0.05;
      ch.scale.y = 0.8 + Math.max(0, s.smile) * 0.12;
    });

    // Mouth: speech drives openness with a little noise; mood shapes width and corners
    this.talkPulse = Math.max(0, this.talkPulse - dt * 4);
    let open = s.jaw;
    if (this.talking) {
      const n = (Math.sin(t * 17) + Math.sin(t * 11.3 + 1) + Math.sin(t * 23.7 + 2)) / 3;
      open += 0.35 + 0.35 * n + 0.3 * this.talkPulse;
    }
    this.mouthOpen += (Math.max(0, open) - this.mouthOpen) * (1 - Math.exp(-dt * 18));
    this.updateLips(s.smile, this.mouthOpen);
    // The lower beard follows the jaw a little
    this.beard.position.y = -0.06 * this.mouthOpen;
  }
}
