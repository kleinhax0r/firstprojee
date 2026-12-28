import * as THREE from 'three';
import { ERAS, ROAD_HALF, SHOULDER, UP } from './track.js?v=2';
import {
  heightField, normalMapFromHeight, roughnessMapFromHeight,
  applySSS, applyFresnelRim, contactShadowTexture, sunDirUniform,
} from './materials.js?v=2';
import { WaterPool } from './water.js?v=2';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function windowTexture(accent, density = 0.45) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#0d1224'; x.fillRect(0, 0, 64, 128);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 6; i++) {
    if (Math.random() < density) {
      x.fillStyle = Math.random() < 0.25 ? accent : '#ffe9b8';
      x.globalAlpha = 0.45 + Math.random() * 0.55;
      x.fillRect(i * 10 + 3, j * 8 + 2, 6, 4);
    }
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stoneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#8c8578'; x.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 5; col++) {
      const v = 110 + Math.random() * 55;
      x.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      x.fillRect(col * 32 + off + 1, row * 16 + 1, 30, 14);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(track) {
  const rand = seeded(90210);
  const root = new THREE.Group();
  const eraGroups = [0, 1, 2, 3].map(() => new THREE.Group());
  eraGroups.forEach(g => root.add(g));
  const shared = new THREE.Group();
  root.add(shared);
  const animated = [];
  const waters = [];

  const winTexFuture = windowTexture('#00e5ff', 0.55);
  const winTexPresent = windowTexture('#bfe8ff', 0.35);
  const stoneTex = stoneTexture();
  const shadowTex = contactShadowTexture();
  const groundH = heightField(256, { seed: 17, octaves: 5, freq: 7, contrast: 1.25 });
  const groundNormal = normalMapFromHeight(groundH, 256, 2.4);
  groundNormal.repeat.set(24, 24);
  const groundRough = roughnessMapFromHeight(groundH, 256, 0.72, 1.0);
  groundRough.repeat.set(24, 24);
  const rockH = heightField(256, { seed: 73, octaves: 5, freq: 6, contrast: 1.4 });
  const rockNormal = normalMapFromHeight(rockH, 256, 3.2);
  rockNormal.repeat.set(4, 4);
  const rockRough = roughnessMapFromHeight(rockH, 256, 0.75, 1.0);
  rockRough.repeat.set(4, 4);

  function contactShadow(parent, w, l, y = 0.06) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, l),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.6 }));
    s.rotation.x = -Math.PI / 2; s.position.y = y;
    parent.add(s);
    return s;
  }

  // ---------- Shared distant mountains ----------
  const mtnMat = new THREE.MeshStandardMaterial({
    color: '#4c5168', roughness: 1, flatShading: true,
    normalMap: rockNormal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: rockRough,
  });
  for (let k = 0; k < 44; k++) {
    const a = k / 44 * Math.PI * 2 + rand() * 0.08;
    const r = 470 + rand() * 180;
    const h = 70 + rand() * 130;
    const m = new THREE.Mesh(new THREE.ConeGeometry(55 + rand() * 55, h, 5 + Math.floor(rand() * 3)), mtnMat);
    m.position.set(Math.cos(a) * r, h * 0.42 - 12, Math.sin(a) * r);
    m.rotation.y = rand() * Math.PI;
    shared.add(m);
  }

  // ---------- Ground + cliff skirts ----------
  const groundCols = ['#141228', '#2a3a1c', '#2f4226', '#467038'];
  for (let e = 0; e < 4; e++) {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 1600),
      new THREE.MeshStandardMaterial({
        color: groundCols[e], roughness: 1,
        normalMap: groundNormal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: groundRough,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -10;
    ground.receiveShadow = true;
    eraGroups[e].add(ground);
  }

  // Rocky cliff skirts under elevated sections
  const cliffMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.98, flatShading: true, side: THREE.DoubleSide,
  });
  for (let e = 0; e < 4; e++) {
    const positions = [], colors = [], idx = [];
    const base = new THREE.Color(e === 2 ? '#6b675f' : '#5b4634');
    const dark = new THREE.Color('#2b241f');
    let v = 0;
    for (let k = 0; k < track.N; k += 4) {
      const s = track.samples[k];
      if (s.pos.y < 11) continue;
      for (const side of [-1, 1]) {
        const edge = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF + SHOULDER));
        const mid = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF + SHOULDER + 8 + rand() * 4));
        mid.y = s.pos.y * (0.35 + rand() * 0.25) - 1;
        const outer = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF + SHOULDER + 20 + rand() * 7));
        outer.y = -10;
        const pts = [edge.clone().setY(s.pos.y - 0.2), mid, outer];
        const shade = [base, base.clone().lerp(dark, 0.35), dark];
        for (let j = 0; j < 3; j++) {
          positions.push(pts[j].x, pts[j].y, pts[j].z);
          colors.push(shade[j].r, shade[j].g, shade[j].b);
        }
        idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3, v + 1, v + 2, v + 4, v + 2, v + 5, v + 4);
        v += 3;
      }
    }
    if (positions.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, cliffMat);
      mesh.receiveShadow = true;
      eraGroups[e].add(mesh);
    }
  }

  // True clearance from the entire loop, so props never block another section of road.
  function safeSpot(pos, radius = 3) {
    if (pos.y < -9) return false;
    let minD2 = Infinity;
    for (let i = 0; i < track.N; i += 3) {
      const d2 = track.samples[i].pos.distanceToSquared(pos);
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2) > ROAD_HALF + SHOULDER + radius + 8;
  }
  function placeAt(s, side, dist, yOff = 0) {
    return s.pos.clone().addScaledVector(s.right, side * dist).addScaledVector(UP, yOff);
  }

  // ---------- Prop builders ----------
  const neonCols = ['#00e5ff', '#ff4fd8', '#7c5cff', '#3ef0b0'];
  function futureTower(pos, h, w) {
    const g = new THREE.Group();
    const col = neonCols[Math.floor(rand() * neonCols.length)];
    const tex = winTexFuture.clone(); tex.needsUpdate = true;
    tex.repeat.set(1, Math.max(2, Math.round(h / 16)));
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w),
      applyFresnelRim(new THREE.MeshStandardMaterial({
        map: tex, color: '#7f9bd0', emissive: col, emissiveIntensity: 0.22, roughness: 0.35, metalness: 0.6,
      }), col, 0.85, 2.6));
    body.position.y = h / 2 - 10;
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    const glowCol = new THREE.Color(col).multiplyScalar(2.3);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.5, w + 0.4), new THREE.MeshBasicMaterial({ color: glowCol }));
    top.position.y = h - 10; g.add(top);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.4, 10, 6), new THREE.MeshBasicMaterial({ color: glowCol }));
    spire.position.y = h - 5; g.add(spire);
    g.position.copy(pos);
    eraGroups[0].add(g);
  }
  function futureArches(s) {
    const g = new THREE.Group();
    g.position.copy(s.pos); g.lookAt(s.pos.clone().add(s.tangent));
    const col = neonCols[Math.floor(rand() * neonCols.length)];
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.9) });
    for (let k = -1; k <= 1; k++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(10 + k * 2.5, 0.22, 8, 32, Math.PI), mat);
      arc.position.y = 1.5; g.add(arc);
    }
    eraGroups[0].add(g);
  }
  function futureDrone(pos) {
    const g = new THREE.Group();
    const col = neonCols[Math.floor(rand() * neonCols.length)];
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2) }));
    g.add(core);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 6, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.6) }));
    ring.rotation.x = Math.PI / 2; g.add(ring);
    g.position.copy(pos);
    eraGroups[0].add(g);
    animated.push({ obj: g, type: 'drone', base: pos.clone(), phase: rand() * 6.28, speed: 0.8 + rand() });
  }

  const barkMat = new THREE.MeshStandardMaterial({
    color: '#5a3d24', roughness: 1, normalMap: rockNormal, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: rockRough,
  });
  const leafMat = applySSS(new THREE.MeshStandardMaterial({ color: '#2f6a2a', roughness: 0.95, flatShading: true }), '#a8e058', 0.7);
  const leafMat2 = applySSS(new THREE.MeshStandardMaterial({ color: '#49852e', roughness: 0.95, flatShading: true }), '#c4f06a', 0.8);
  function palm(pos, scale = 1) {
    const g = new THREE.Group();
    const h = (9 + rand() * 7) * scale;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * scale, 0.9 * scale, h, 6), barkMat);
    trunk.position.y = h / 2 - 10;
    trunk.rotation.z = (rand() - 0.5) * 0.25;
    g.add(trunk);
    const crownY = h - 10;
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(1.6 * scale, 7 * scale, 4), k % 2 ? leafMat : leafMat2);
      frond.position.set(Math.cos(a) * 2.6 * scale, crownY + 0.6, Math.sin(a) * 2.6 * scale);
      frond.rotation.z = Math.cos(a) * 1.05;
      frond.rotation.x = -Math.sin(a) * 1.05;
      g.add(frond);
    }
    g.position.copy(pos);
    eraGroups[1].add(g);
  }
  function volcano(pos, r, h) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9, 1, true),
      new THREE.MeshStandardMaterial({ color: '#4a322a', roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    cone.position.y = h / 2 - 10; g.add(cone);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(r * 0.24, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a1a').multiplyScalar(2.2) }));
    lava.rotation.x = -Math.PI / 2; lava.position.y = h - 10.4; g.add(lava);
    const glow = new THREE.PointLight('#ff6a1a', 2.4, 160);
    glow.position.y = h - 8; g.add(glow);
    g.position.copy(pos);
    eraGroups[1].add(g);
  }
  function trex(pos, yaw) {
    const g = new THREE.Group();
    const skin = applySSS(applyFresnelRim(new THREE.MeshStandardMaterial({
      color: '#4f6b32', roughness: 0.9, flatShading: true, normalMap: rockNormal, normalScale: new THREE.Vector2(0.3, 0.3),
    }), '#b8e86a', 0.35, 3.2), '#ffb464', 0.6);
    const belly = applySSS(new THREE.MeshStandardMaterial({ color: '#8d8d52', roughness: 0.9, flatShading: true }), '#ffca7a', 0.55);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.2, 6.4), skin);
    body.position.set(0, 5.5, 0); g.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7.5, 5), skin);
    tail.rotation.x = -Math.PI / 2; tail.position.set(0, 5.2, -6.3); g.add(tail);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 2.2), skin);
    neck.position.set(0, 7.8, 2.6); neck.rotation.x = 0.35; g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 4.2), skin);
    head.position.set(0, 9.0, 4.3); g.add(head);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 3.6), belly);
    jaw.position.set(0, 7.85, 4.5); g.add(jaw);
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffcc33' });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.25, 6, 6), eyeMat);
      eye.position.set(s * 1.12, 9.5, 5.4); g.add(eye);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5, 1.6), skin);
      leg.position.set(s * 1.1, 2.5, -0.6); g.add(leg);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 0.5), skin);
      arm.position.set(s * 1.5, 6.2, 2.4); g.add(arm);
    }
    g.position.copy(pos); g.rotation.y = yaw;
    eraGroups[1].add(g);
    animated.push({ obj: g, type: 'dino', base: pos.clone(), phase: rand() * 6.28, speed: 1.2 });
  }
  function brachio(pos, yaw) {
    const g = new THREE.Group();
    const skin = applySSS(new THREE.MeshStandardMaterial({ color: '#6b7d49', roughness: 0.92, flatShading: true }), '#ffc078', 0.55);
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.4, 8), skin);
    body.position.set(0, 7, 0); g.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 12, 6), skin);
    neck.position.set(0, 14, 3.4); neck.rotation.x = 0.28; g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2.8), skin);
    head.position.set(0, 19.6, 5.0); g.add(head);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7, 5), skin);
    tail.rotation.x = -Math.PI / 2; tail.position.set(0, 6.6, -7); g.add(tail);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6, 1.5), skin);
      leg.position.set(sx * 1.5, 3, sz * 2.8); g.add(leg);
    }
    g.position.copy(pos); g.rotation.y = yaw;
    eraGroups[1].add(g);
    animated.push({ obj: g, type: 'dino', base: pos.clone(), phase: rand() * 6.28, speed: 0.65 });
  }
  function ptero(pos) {
    const g = new THREE.Group();
    const skin = applySSS(new THREE.MeshStandardMaterial({ color: '#8c5b4a', roughness: 0.9, side: THREE.DoubleSide }), '#ff9e5c', 0.65);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.4, 5), skin);
    body.rotation.x = Math.PI / 2; g.add(body);
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 2.4), skin);
      w.position.set(s * 3.4, 0, 0);
      w.rotation.y = s * 0.1;
      g.add(w); wings.push(w);
    }
    g.position.copy(pos);
    eraGroups[1].add(g);
    animated.push({ obj: g, type: 'ptero', base: pos.clone(), wings, phase: rand() * 6.28 });
  }

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex, color: '#c6bfb3', roughness: 0.95,
    normalMap: rockNormal, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: rockRough,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#5b2a2a', roughness: 0.95, flatShading: true });
  const pineMat = applySSS(new THREE.MeshStandardMaterial({ color: '#234a2c', roughness: 0.95, flatShading: true }), '#7ab858', 0.45);
  function pine(pos, scale = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * scale, 0.7 * scale, 4 * scale, 6), barkMat);
    trunk.position.y = -8; g.add(trunk);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry((3.6 - k * 0.8) * scale, (6 - k) * scale, 7), pineMat);
      c.position.y = (-2 + k * 3.1) * scale; g.add(c);
    }
    g.position.copy(pos);
    eraGroups[2].add(g);
  }
  function castle(pos, yaw) {
    const g = new THREE.Group();
    const keep = new THREE.Mesh(new THREE.BoxGeometry(22, 28, 22), stoneMat);
    keep.position.y = 4; keep.castShadow = true; g.add(keep);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 36, 8), stoneMat);
      t.position.set(sx * 12, 8, sz * 12); t.castShadow = true; g.add(t);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 9, 8), roofMat);
      roof.position.set(sx * 12, 30.5, sz * 12); g.add(roof);
    }
    for (let k = -9; k <= 9; k += 4.5) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.2), stoneMat);
      m.position.set(k, 18.8, 11); g.add(m);
    }
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(4, 10),
      new THREE.MeshStandardMaterial({ color: '#a32632', side: THREE.DoubleSide, roughness: 0.9 }));
    banner.position.set(0, 11, 11.2); g.add(banner);
    g.position.copy(pos); g.rotation.y = yaw;
    eraGroups[2].add(g);
  }
  function hut(pos, yaw) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8),
      new THREE.MeshStandardMaterial({ color: '#b6a286', roughness: 1 }));
    b.position.y = -7; g.add(b);
    const r = new THREE.Mesh(new THREE.ConeGeometry(6.6, 5, 4), roofMat);
    r.position.y = -1.5; r.rotation.y = Math.PI / 4; g.add(r);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ color: '#ffb85c' }));
    win.position.set(0, -7, 4.05); g.add(win);
    g.position.copy(pos); g.rotation.y = yaw;
    eraGroups[2].add(g);
  }
  function torch(pos) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4, 6), barkMat);
    pole.position.y = -8; g.add(pole);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffae3c').multiplyScalar(2.4) }));
    flame.position.y = -5.4; g.add(flame);
    animated.push({ obj: flame, type: 'flame', phase: rand() * 6.28 });
    g.position.copy(pos);
    eraGroups[2].add(g);
  }

  const glassMat = applyFresnelRim(new THREE.MeshStandardMaterial({
    map: winTexPresent, color: '#b9d7ef', roughness: 0.25, metalness: 0.45,
    normalMap: rockNormal, normalScale: new THREE.Vector2(0.12, 0.12),
  }), '#7fd8ff', 0.5, 3.5);
  function cityBuilding(pos, h, w) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), glassMat);
    b.position.copy(pos); b.position.y = h / 2 - 10;
    b.castShadow = true; b.receiveShadow = true;
    eraGroups[3].add(b);
    contactShadow(eraGroups[3], w * 1.6, w * 1.6, -9.85).position.set(pos.x, -9.85, pos.z);
  }
  function streetLamp(pos) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#4a5563', metalness: 0.6, roughness: 0.4 }));
    pole.position.y = -6; g.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c0').multiplyScalar(2.2) }));
    bulb.position.y = -2; g.add(bulb);
    g.position.copy(pos);
    eraGroups[3].add(g);
  }
  function parkTree(pos) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 4, 6), barkMat);
    trunk.position.y = -8; g.add(trunk);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(3.4, 1),
      applySSS(new THREE.MeshStandardMaterial({ color: '#3e8c42', roughness: 0.95, flatShading: true }), '#a9e879', 0.6));
    crown.position.y = -3.5; g.add(crown);
    g.position.copy(pos);
    eraGroups[3].add(g);
  }

  // ---------- Scatter along track ----------
  let castlePlaced = false;
  for (let k = 0; k < track.N; k += 9) {
    const s = track.samples[k];
    const e = track.getEra(s.u);
    for (const side of [-1, 1]) {
      const dist = (e === 0 || e === 3 ? 38 : 30) + rand() * 55;
      const pos = placeAt(s, side, dist);
      const roadside = placeAt(s, side, ROAD_HALF + SHOULDER + 2.6);

      if (e === 0) {
        const w = 11 + rand() * 12;
        if (rand() < 0.62 && safeSpot(pos, w * 0.75)) futureTower(pos, 30 + rand() * 85, w);
        else if (rand() < 0.5 && safeSpot(pos, 2)) futureDrone(pos.clone().setY(s.pos.y + 10 + rand() * 14));
        if (rand() < 0.28 && safeSpot(roadside, 1.5)) futureArches(s);
      } else if (e === 1) {
        if (rand() < 0.78 && safeSpot(pos, 3)) palm(pos, 0.8 + rand() * 0.9);
        else if (rand() < 0.3 && safeSpot(pos, 5)) trex(pos.clone().setY(s.pos.y - 2), track.yawAt(s.u) + Math.PI / 2 * side);
        if (dist > 52 && rand() < 0.12 && safeSpot(pos, 7)) brachio(pos.clone().setY(s.pos.y - 2), rand() * 6.28);
      } else if (e === 2) {
        if (!castlePlaced && dist > 36 && dist < 66 && rand() < 0.35 && safeSpot(pos, 22)) {
          castle(pos.clone().setY(s.pos.y - 4), track.yawAt(s.u));
          castlePlaced = true;
        } else if (rand() < 0.6 && safeSpot(pos, 4)) pine(pos.clone().setY(s.pos.y - 2), 0.9 + rand() * 0.8);
        else if (rand() < 0.5 && safeSpot(pos, 7)) hut(pos.clone().setY(s.pos.y - 3), track.yawAt(s.u));
        if (rand() < 0.35 && safeSpot(roadside, 1.5)) torch(roadside);
      } else {
        const w = 10 + rand() * 12;
        if (rand() < 0.45 && safeSpot(pos, w * 0.75)) cityBuilding(pos, 22 + rand() * 50, w);
        else if (safeSpot(pos, 4)) parkTree(pos.clone().setY(s.pos.y - 2));
        if (rand() < 0.6 && safeSpot(roadside, 1.5)) streetLamp(roadside);
      }
    }
    if (e === 1 && k % 81 === 0) {
      const p = placeAt(s, rand() < 0.5 ? -1 : 1, 110 + rand() * 40).setY(-10);
      if (safeSpot(p, 55)) volcano(p, 40 + rand() * 30, 75 + rand() * 55);
    }
    if (e === 1 && k % 36 === 0) {
      ptero(placeAt(s, rand() < 0.5 ? -1 : 1, 12 + rand() * 30).setY(s.pos.y + 22 + rand() * 16));
    }
  }

  // Add a few guaranteed landmark dinos and a castle, with road clearance
  const dinoSample = track.sampleAt((track.portalU[1] + track.portalU[2]) * 0.5);
  const dinoL = placeAt(dinoSample, 1, 26).setY(dinoSample.pos.y - 2);
  if (safeSpot(dinoL, 5)) trex(dinoL, dinoSample.yaw + 1.4);
  const dinoR = placeAt(dinoSample, -1, 44).setY(dinoSample.pos.y - 2);
  if (safeSpot(dinoR, 7)) brachio(dinoR, dinoSample.yaw - 0.6);
  const medSample = track.sampleAt((track.portalU[2] + track.portalU[3]) * 0.55);
  const castlePos = placeAt(medSample, -1, 55).setY(medSample.pos.y - 5);
  if (safeSpot(castlePos, 22)) { castle(castlePos, medSample.yaw); castlePlaced = true; }

  // ---------- Reflective pools with animated caustics ----------
  // Search for a genuinely open patch of ground so the water never clips the road.
  function addWater(era, radius, opts) {
    const level = -8.8;
    for (let k = 0; k < track.N; k += 12) {
      const s = track.samples[k];
      if (track.getEra(s.u) !== era) continue;
      for (const side of [-1, 1]) {
        const pos = placeAt(s, side, radius + 30).setY(level);
        if (!safeSpot(pos, radius + 6)) continue;
        const pool = new WaterPool(pos, radius, level, sunDirUniform, opts);
        eraGroups[era].add(pool.group);
        waters.push(pool);
        return;
      }
    }
  }
  addWater(1, 28, { deep: '#06323b', shallow: '#38b5b0', rimColor: '#4f4132' });
  addWater(3, 20, { deep: '#0a3548', shallow: '#48c6d8', rimColor: '#b6bec4', rimSize: 0.8 });

  function setEra(era) {
    for (let e = 0; e < 4; e++) eraGroups[e].visible = e === era;
  }
  function update(dt, time) {
    for (const a of animated) {
      if (a.type === 'drone') {
        a.obj.position.y = a.base.y + Math.sin(time * a.speed + a.phase) * 1.8;
        a.obj.rotation.y = time * a.speed;
      } else if (a.type === 'dino') {
        a.obj.position.y = a.base.y + Math.sin(time * a.speed + a.phase) * 0.25;
        a.obj.rotation.z = Math.sin(time * a.speed * 0.7 + a.phase) * 0.03;
      } else if (a.type === 'ptero') {
        a.obj.position.y = a.base.y + Math.sin(time * 1.6 + a.phase) * 2.5;
        const flap = Math.sin(time * 6 + a.phase) * 0.45;
        if (a.wings) { a.wings[0].rotation.z = -flap; a.wings[1].rotation.z = flap; }
      } else if (a.type === 'flame') {
        a.obj.scale.y = 0.85 + Math.sin(time * 12 + a.phase) * 0.2;
      }
    }
  }

  return { root, setEra, update, waters, animatedCount: animated.length };
}
