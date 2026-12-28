import * as THREE from 'three';
import { heightField, normalMapFromHeight, roughnessMapFromHeight, roadAOMap } from './materials.js?v=2';

export const UP = new THREE.Vector3(0, 1, 0);
export const ROAD_HALF = 7.5;
export const SHOULDER = 2.6;
export const MAX_LAT = ROAD_HALF + SHOULDER - 1.15;

export const ERAS = [
  {
    id: 'future', name: 'NEO-CHRONOS 2199', short: 'FUTURE', tag: 'ERA 01 / 04 · FUTURE',
    sub: 'Reach the Time Rift', bannerSub: 'A.D. 2199 · ENTER THE RIFT',
    accent: '#00e5ff', accent2: '#ff4fd8', road: '#1e2640', barrier: '#26304e',
    edge: '#00e5ff', skyTop: '#08051c', skyBottom: '#2c1654', fog: '#1b1038',
    fogDensity: 0.0023, sun: '#79d9ff', ambient: '#483a80', sunInt: 1.35,
    roughness: 0.62, metalness: 0.25,
  },
  {
    id: 'dino', name: 'CRETACEOUS 66M BC', short: 'DINOSAUR ERA', tag: 'ERA 02 / 04 · DINOSAURS',
    sub: 'Survive the volcanic cliffs', bannerSub: '66 MILLION YEARS B.C.',
    accent: '#ff9a3c', accent2: '#ffd05a', road: '#5a4430', barrier: '#6b5038',
    edge: '#ffb25c', skyTop: '#3a1610', skyBottom: '#e6823c', fog: '#b96334',
    fogDensity: 0.0025, sun: '#ffb56b', ambient: '#7c4430', sunInt: 1.65,
    roughness: 0.95, metalness: 0.02,
  },
  {
    id: 'medieval', name: 'KINGDOM OF AETHEL 1347', short: 'MEDIEVAL ERA', tag: 'ERA 03 / 04 · MEDIEVAL',
    sub: 'Storm the fortress hairpins', bannerSub: 'A.D. 1347 · THE OLD KINGDOM',
    accent: '#f0c869', accent2: '#e05a4f', road: '#57514a', barrier: '#8b8378',
    edge: '#f0c869', skyTop: '#1b2a3c', skyBottom: '#93a9be', fog: '#8a9eab',
    fogDensity: 0.0026, sun: '#ffe1ad', ambient: '#66788c', sunInt: 1.45,
    roughness: 0.92, metalness: 0.04,
  },
  {
    id: 'present', name: 'TODAY · PRESENT DAY', short: 'PRESENT DAY', tag: 'ERA 04 / 04 · PRESENT',
    sub: 'Sprint to the finish line', bannerSub: 'BACK TO THE PRESENT',
    accent: '#4ade80', accent2: '#38bdf8', road: '#323740', barrier: '#9aa3ad',
    edge: '#f8fafc', skyTop: '#1b5ba4', skyBottom: '#a8d8f7', fog: '#a9cde8',
    fogDensity: 0.0017, sun: '#fff6df', ambient: '#82aad0', sunInt: 1.85,
    roughness: 0.78, metalness: 0.08,
  },
];

// Closed loop: fast neon sweep -> volcanic jungle hairpins -> cliffside fortress -> modern sprint.
export const WAYPOINTS = [
  [0, 4, 0], [0, 4, 45], [4, 6, 95], [22, 10, 145], [60, 14, 185],
  [115, 18, 205], [170, 20, 190], [210, 22, 150], [230, 24, 95], [235, 24, 40],
  [225, 20, -15], [195, 14, -60], [150, 10, -70], [125, 8, -110], [150, 10, -155],
  [195, 16, -175], [200, 26, -225], [165, 34, -265], [105, 30, -275], [55, 22, -250],
  [35, 14, -200], [50, 12, -155], [75, 14, -115], [40, 22, -95], [-15, 30, -100],
  [-65, 36, -130], [-115, 32, -115], [-150, 24, -70], [-125, 16, -25], [-80, 12, -10],
  [-55, 10, 25], [-25, 8, 55], [20, 6, 85], [65, 6, 55], [80, 8, -5],
  [55, 12, -65], [5, 10, -80],
];

export const PORTAL_WAYPOINTS = [9, 21, 30]; // future->dino, dino->medieval, medieval->present

function makeRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#b7b7b7'; x.fillRect(0, 0, 256, 256);
  const grain = heightField(256, { seed: 11, octaves: 4, freq: 9, contrast: 1.2 });
  const img = x.getImageData(0, 0, 256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const n = (grain[i] - 0.5) * 58;
    img.data[i * 4] += n; img.data[i * 4 + 1] += n; img.data[i * 4 + 2] += n;
  }
  x.putImageData(img, 0, 0);
  for (let i = 0; i < 4200; i++) {
    const v = 130 + Math.random() * 70;
    x.fillStyle = `rgba(${v},${v},${v},.35)`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  x.fillStyle = 'rgba(70,70,70,.22)';
  x.fillRect(0, 62, 256, 16); x.fillRect(0, 178, 256, 16);
  x.fillStyle = '#f6f6f6';
  x.fillRect(0, 6, 256, 5); x.fillRect(0, 245, 256, 5);
  for (let i = 0; i < 256; i += 64) x.fillRect(i, 125, 34, 6);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeCheckerTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
    x.fillStyle = (i + j) % 2 ? '#ffffff' : '#101018';
    x.fillRect(i * 16, j * 16, 16, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSignTexture(text, accent) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#080d1c'; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = accent; x.lineWidth = 6; x.strokeRect(6, 6, 500, 116);
  x.font = '900 58px Segoe UI, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = accent; x.shadowColor = accent; x.shadowBlur = 18;
  x.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ribbonGeometry(samples, i0, i1, offA, offB, yA, yB, uvScale = 14, colors = null) {
  const count = i1 - i0 + 2;
  const pos = new Float32Array(count * 2 * 3);
  const uv = new Float32Array(count * 2 * 2);
  const col = colors ? new Float32Array(count * 2 * 3) : null;
  const idx = [];
  for (let k = 0; k < count; k++) {
    const s = samples[(i0 + k) % samples.length];
    const a = s.pos.clone().addScaledVector(s.right, offA).addScaledVector(UP, yA);
    const b = s.pos.clone().addScaledVector(s.right, offB).addScaledVector(UP, yB);
    const o = k * 6;
    pos[o] = a.x; pos[o + 1] = a.y; pos[o + 2] = a.z;
    pos[o + 3] = b.x; pos[o + 4] = b.y; pos[o + 5] = b.z;
    const uu = s.dist / uvScale;
    const uo = k * 4;
    uv[uo] = uu; uv[uo + 1] = 0;
    uv[uo + 2] = uu; uv[uo + 3] = 1;
    if (colors) {
      const c = colors(i0 + k);
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      col[o + 3] = c.r; col[o + 4] = c.g; col[o + 5] = c.b;
    }
    if (k > 0) {
      const p = (k - 1) * 2;
      idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createTrack() {
  const curve = new THREE.CatmullRomCurve3(
    WAYPOINTS.map(p => new THREE.Vector3(p[0], p[1], p[2])), true, 'catmullrom', 0.5
  );
  const N = 1400;
  const samples = [];
  let dist = 0;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    if (i > 0) dist += pos.distanceTo(samples[i - 1].pos);
    samples.push({
      i, u, pos, tangent, right, dist,
      yaw: Math.atan2(tangent.x, tangent.z),
    });
  }
  const totalLength = dist + samples[N - 1].pos.distanceTo(samples[0].pos);

  // Locate portals by nearest sample to their waypoint anchors.
  const portalIdx = PORTAL_WAYPOINTS.map(wi => {
    const anchor = new THREE.Vector3(...WAYPOINTS[wi]);
    let best = 0, bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const d = samples[i].pos.distanceToSquared(anchor);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  });
  const portalU = [0, ...portalIdx.map(i => i / N)];
  const bounds = [0, ...portalIdx.map(i => i / N), 1];

  function getEra(u) {
    u = ((u % 1) + 1) % 1;
    let era = 0;
    for (let k = 1; k < 4; k++) if (u >= portalU[k]) era = k;
    return era;
  }
  function eraProgress(u) {
    u = ((u % 1) + 1) % 1;
    const a = bounds[getEra(u)], b = bounds[getEra(u) + 1];
    return Math.min(1, Math.max(0, (u - a) / (b - a)));
  }
  function sampleAt(u) {
    u = ((u % 1) + 1) % 1;
    return samples[Math.floor(u * N) % N];
  }
  function worldPos(u, lateral, out = new THREE.Vector3()) {
    u = ((u % 1) + 1) % 1;
    const f = u * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    const a = samples[i0], b = samples[i1];
    out.lerpVectors(a.pos, b.pos, t);
    const r = a.right.clone().lerp(b.right, t).normalize();
    out.addScaledVector(r, lateral);
    return out;
  }
  function yawAt(u) {
    const f = u * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    return samples[i0].yaw + normalizeAngle(samples[i1].yaw - samples[i0].yaw) * t;
  }
  function findNearest(pos, hintIdx = null) {
    let best = 0, bestD = Infinity;
    const test = (i) => {
      const d = samples[i].pos.distanceToSquared(pos);
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hintIdx !== null) {
      for (let k = -45; k <= 45; k++) test((hintIdx + k + N) % N);
      if (bestD > 3600) hintIdx = null;
    }
    if (hintIdx === null) {
      for (let i = 0; i < N; i += 3) test(i);
      for (let k = -4; k <= 4; k++) test((best + k + N) % N);
    }
    const s = samples[best];
    const rel = pos.clone().sub(s.pos);
    return { idx: best, u: s.u, lateral: rel.dot(s.right), sample: s };
  }
  function curvatureAt(u) {
    const i = Math.floor((((u % 1) + 1) % 1) * N) % N;
    const a = samples[(i - 14 + N) % N].yaw;
    const b = samples[(i + 14) % N].yaw;
    return Math.abs(normalizeAngle(b - a)) / (28 * totalLength / N);
  }

  // ---------- Geometry ----------
  const group = new THREE.Group();
  const roadTex = makeRoadTexture();
  const checkerTex = makeCheckerTexture();
  const roadH = heightField(256, { seed: 23, octaves: 4, freq: 8, contrast: 1.15 });
  const roadNormal = normalMapFromHeight(roadH, 256, 1.8);
  roadNormal.repeat.set(1, 1);
  const roadRough = roughnessMapFromHeight(roadH, 256, 0.45, 0.98);
  const roadAO = roadAOMap(128);
  const stoneNormal = normalMapFromHeight(heightField(256, { seed: 61, octaves: 5, freq: 6, contrast: 1.3 }), 256, 2.6);
  const stoneRough = roughnessMapFromHeight(roadH, 256, 0.6, 1.0);
  stoneNormal.repeat.set(3, 1);

  for (let e = 0; e < 4; e++) {
    const i0 = portalIdx[e - 1] ?? 0;
    const i1 = (portalIdx[e] ?? N - 1) + 1;
    const era = ERAS[e];
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex, color: era.road, roughness: era.roughness, metalness: era.metalness,
      normalMap: roadNormal, normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: roadRough, aoMap: roadAO, aoMapIntensity: 0.9,
      emissive: new THREE.Color(era.edge), emissiveIntensity: e === 0 ? 0.1 : 0.0,
    });
    const road = new THREE.Mesh(ribbonGeometry(samples, i0, i1, -ROAD_HALF, ROAD_HALF, 0.06, 0.06), roadMat);
    road.receiveShadow = true;
    group.add(road);

    // Alternating curbs
    const cA = new THREE.Color(era.edge), cB = new THREE.Color('#1b1d28');
    const curbMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.55, metalness: 0.2,
      emissive: new THREE.Color(era.edge), emissiveIntensity: e === 0 ? 0.45 : 0.14,
    });
    const curbColors = (i) => (Math.floor(i / 4) % 2 === 0) ? cA : cB;
    for (const side of [-1, 1]) {
      const g = ribbonGeometry(samples, i0, i1,
        side * ROAD_HALF, side * (ROAD_HALF + 0.95), 0.13, 0.17, 14, curbColors);
      group.add(new THREE.Mesh(g, curbMat));
    }

    // Barriers + glowing top rail
    const wallMat = new THREE.MeshStandardMaterial({
      color: era.barrier, roughness: 0.75, metalness: e === 0 ? 0.55 : 0.12,
      normalMap: stoneNormal, normalScale: new THREE.Vector2(0.6, 0.6), roughnessMap: stoneRough,
      emissive: new THREE.Color(era.edge), emissiveIntensity: 0.08, side: THREE.DoubleSide,
    });
    // HDR emissive rail feeds the bloom pass
    const railMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(era.edge).multiplyScalar(1.75) });
    for (const side of [-1, 1]) {
      const off = side * (ROAD_HALF + SHOULDER);
      const wall = new THREE.Mesh(ribbonGeometry(samples, i0, i1, off, off, 0.0, 1.75, 10), wallMat);
      wall.castShadow = true; wall.receiveShadow = true;
      group.add(wall);
      const rail = new THREE.Mesh(ribbonGeometry(samples, i0, i1, off, off, 1.76, 1.92, 10), railMat);
      group.add(rail);
    }
  }

  // Start / finish checker strip
  const s0 = samples[0];
  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 4.5),
    new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.7, emissive: '#ffffff', emissiveIntensity: 0.12 })
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.rotation.z = -s0.yaw;
  finishStrip.position.copy(s0.pos).addScaledVector(UP, 0.12);
  group.add(finishStrip);

  // ---------- Portals ----------
  const portals = [];
  const portalShader = {
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color('#00e5ff') },
      uColorB: { value: new THREE.Color('#ff4fd8') },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; varying vec2 vUv;
      void main(){
        vec2 p = vUv*2.0-1.0;
        float r = length(p);
        float a = atan(p.y,p.x);
        float sw = sin(a*5.0 - uTime*3.4 + r*11.0)*0.5+0.5;
        float sw2 = sin(a*9.0 + uTime*2.2 - r*18.0)*0.5+0.5;
        float ring = smoothstep(0.98,0.72,r) * smoothstep(0.02,0.28,r);
        vec3 col = mix(uColorA,uColorB,sw*0.7+sw2*0.3);
        float glow = (0.35 + sw*0.65 + sw2*0.35) * ring;
        gl_FragColor = vec4(col * (1.1 + glow*1.5), glow * 0.88);
      }`,
  };

  function buildPortal(sample, era, label, isFinish = false) {
    const g = new THREE.Group();
    g.position.copy(sample.pos);
    g.lookAt(sample.pos.clone().add(sample.tangent));
    const colA = new THREE.Color(era.edge);
    const colB = new THREE.Color(era.accent2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: colA, emissive: colA, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.5,
    });
    const outer = new THREE.Mesh(new THREE.TorusGeometry(12.2, 0.95, 14, 56), ringMat);
    outer.position.y = 8.2; g.add(outer);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(10.9, 0.22, 10, 56),
      new THREE.MeshBasicMaterial({ color: colB.clone().multiplyScalar(2.4) }));
    inner.position.y = 8.2; g.add(inner);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: colA.clone() },
        uColorB: { value: colB.clone() },
      },
      vertexShader: portalShader.vertexShader,
      fragmentShader: portalShader.fragmentShader,
      transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const swirl = new THREE.Mesh(new THREE.CircleGeometry(11.6, 56), mat);
    swirl.position.y = 8.2; g.add(swirl);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#202638', roughness: 0.45, metalness: 0.65,
      emissive: colA, emissiveIntensity: 0.35,
    });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.0, 17, 2.0), pillarMat);
      p.position.set(side * 12.4, 8.5, 0);
      p.castShadow = true; g.add(p);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 15, 2.1),
        new THREE.MeshBasicMaterial({ color: colA.clone().multiplyScalar(2.0) }));
      strip.position.set(side * 11.35, 8.5, 0); g.add(strip);
    }
    const orbs = [];
    for (let k = 0; k < 10; k++) {
      const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0),
        new THREE.MeshBasicMaterial({ color: (k % 2 ? colB : colA).clone().multiplyScalar(2.2) }));
      o.userData.phase = k / 10 * Math.PI * 2;
      g.add(o); orbs.push(o);
    }
    if (isFinish) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(26, 2.4, 1.4), pillarMat);
      beam.position.set(0, 17.5, 0); g.add(beam);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.0),
        new THREE.MeshBasicMaterial({ map: makeSignTexture('CHRONOS  FINISH', '#00e5ff'), side: THREE.DoubleSide }));
      sign.position.set(0, 17.5, 0.75); g.add(sign);
    }
    group.add(g);
    portals.push({ group: g, mat, orbs, outer, inner });
  }

  buildPortal(samples[0], ERAS[0], 'FINISH', true);
  for (let k = 0; k < 3; k++) {
    buildPortal(samples[portalIdx[k]], ERAS[k + 1], ERAS[k + 1].short);
  }

  function update(dt, time) {
    for (const p of portals) {
      p.mat.uniforms.uTime.value = time;
      p.outer.rotation.z = time * 0.35;
      p.inner.rotation.z = -time * 0.6;
      for (const o of p.orbs) {
        const a = o.userData.phase + time * 1.1;
        o.position.set(Math.cos(a) * 12.2, 8.2 + Math.sin(a) * 12.2, Math.sin(a * 2) * 0.8);
        o.rotation.y = time * 2;
      }
    }
  }

  return {
    group, samples, N, totalLength, portalIdx, portalU, bounds,
    sampleAt, worldPos, yawAt, findNearest, getEra, eraProgress, curvatureAt, update,
  };
}
