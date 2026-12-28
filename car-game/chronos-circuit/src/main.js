import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createTrack, ERAS, UP } from './track.js?v=2';
import { sunDirUniform } from './materials.js?v=2';
import { buildWorld } from './world.js?v=2';
import { buildCar } from './car.js?v=2';
import { PlayerCar, AICar, wrapDelta } from './physics.js?v=2';
import { Sound } from './audio.js?v=2';

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
function fmt(s) {
  if (!isFinite(s)) return '--:--.--';
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), cs = Math.floor((s * 100) % 100);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

// ---------- Renderer / Scene ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 1400);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.62, 0.6, 0.78);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: {
    topColor: { value: new THREE.Color(ERAS[0].skyTop) },
    bottomColor: { value: new THREE.Color(ERAS[0].skyBottom) },
  },
  vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vW;
    void main(){ float h=normalize(vW-cameraPosition).y; gl_FragColor=vec4(mix(bottomColor,topColor,smoothstep(-0.15,0.65,h)),1.0); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), skyMat);
scene.add(sky);

const fog = new THREE.FogExp2(ERAS[0].fog, ERAS[0].fogDensity);
scene.fog = fog;
const hemi = new THREE.HemisphereLight(ERAS[0].skyBottom, '#1a1a22', 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(ERAS[0].sun, ERAS[0].sunInt);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 3.5;
sun.shadow.blurSamples = 10;
sun.shadow.camera.near = 10; sun.shadow.camera.far = 420;
sun.shadow.camera.left = -75; sun.shadow.camera.right = 75;
sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.04;
scene.add(sun); scene.add(sun.target);
const SUN_DIR = new THREE.Vector3(0.52, 0.72, -0.46).normalize();
sunDirUniform.value.copy(SUN_DIR);
const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(24, 16, 12),
  new THREE.MeshBasicMaterial({ color: ERAS[0].sun }));
scene.add(sunDisc);

// ---------- Track, World, Cars ----------
const track = createTrack();
scene.add(track.group);
const world = buildWorld(track);
scene.add(world.root);
world.setEra(0);

const playerMesh = buildCar('#eafaff', '#00e5ff');
scene.add(playerMesh.group);
const player = new PlayerCar(track);
player.applyToMesh(playerMesh.group);

const AI_SPECS = [
  { name: 'VEX-9', color: '#ff4fd8', accent: '#ff9ae8', baseSpeed: 72, lane: -3.6, phase: 1 },
  { name: 'RAPTOR', color: '#ff9a3c', accent: '#ffe07a', baseSpeed: 75, lane: 3.6, phase: 2 },
  { name: 'SIR LANCE', color: '#b8f26b', accent: '#e9ff9e', baseSpeed: 69, lane: -0.4, phase: 3 },
];
const ais = AI_SPECS.map(s => {
  const car = buildCar(s.color, s.accent);
  scene.add(car.group);
  return new AICar(track, { ...s, car });
});

// ---------- Particles ----------
const PM = 260;
const pPos = new Float32Array(PM * 3), pCol = new Float32Array(PM * 3);
const pVel = new Float32Array(PM * 3), pLife = new Float32Array(PM);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const circleCanvas = document.createElement('canvas');
circleCanvas.width = circleCanvas.height = 32;
const cx = circleCanvas.getContext('2d');
const grad = cx.createRadialGradient(16, 16, 1, 16, 16, 16);
grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
cx.fillStyle = grad; cx.fillRect(0, 0, 32, 32);
const pTex = new THREE.CanvasTexture(circleCanvas);
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
  size: 2.2, map: pTex, transparent: true, depthWrite: false,
  vertexColors: true, blending: THREE.AdditiveBlending, opacity: 0.8,
}));
scene.add(points);
let pCursor = 0;
function spawnParticle(pos, vel, color, life = 0.6) {
  const i = pCursor++ % PM;
  pPos[i * 3] = pos.x; pPos[i * 3 + 1] = pos.y + 0.2; pPos[i * 3 + 2] = pos.z;
  pVel[i * 3] = vel.x; pVel[i * 3 + 1] = vel.y; pVel[i * 3 + 2] = vel.z;
  pCol[i * 3] = color.r; pCol[i * 3 + 1] = color.g; pCol[i * 3 + 2] = color.b;
  pLife[i] = life;
}
function updateParticles(dt) {
  for (let i = 0; i < PM; i++) {
    if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
    pLife[i] -= dt;
    pPos[i * 3] += pVel[i * 3] * dt;
    pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
    pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    pCol[i * 3] *= 0.97; pCol[i * 3 + 1] *= 0.97; pCol[i * 3 + 2] *= 0.97;
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}

// ---------- Input ----------
const keys = {};
const touch = { left: false, right: false, gas: false, brake: false, boost: false, drift: false };
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') { const m = sound.toggleMute(); $('muteBtn').textContent = `SOUND: ${m ? 'OFF' : 'ON'}`; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
for (const [id, key] of [['tLeft','left'],['tRight','right'],['tGas','gas'],['tBrake','brake'],['tBoost','boost'],['tDrift','drift']]) {
  const el = $(id);
  el.addEventListener('pointerdown', e => { e.preventDefault(); touch[key] = true; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointerup', e => { e.preventDefault(); touch[key] = false; });
  el.addEventListener('pointercancel', () => { touch[key] = false; });
}
const readInput = () => ({
  left: !!(keys.KeyA || keys.ArrowLeft || touch.left),
  right: !!(keys.KeyD || keys.ArrowRight || touch.right),
  gas: !!(keys.KeyW || keys.ArrowUp || touch.gas),
  brake: !!(keys.KeyS || keys.ArrowDown || touch.brake),
  boost: !!(keys.ShiftLeft || keys.ShiftRight || touch.boost),
  drift: !!(keys.Space || touch.drift),
});

// ---------- State ----------
const sound = new Sound();
let state = 'menu';
let raceClock = 0, countdown = 0, lastBeep = 4;
let currentEra = 0, eraBlend = 1;
let splits = [], lastSplitClock = 0;
let flashAmount = 0, shake = 0, bannerTimer = 0, crashCooldown = 0;
const camPos = new THREE.Vector3();
const colState = {
  skyTop: new THREE.Color(ERAS[0].skyTop), skyBottom: new THREE.Color(ERAS[0].skyBottom),
  fog: new THREE.Color(ERAS[0].fog), sun: new THREE.Color(ERAS[0].sun), ambient: new THREE.Color(ERAS[0].ambient),
  fogDensity: ERAS[0].fogDensity, sunInt: ERAS[0].sunInt,
};

function showBanner(title, sub) {
  $('bannerTitle').textContent = title;
  $('bannerSub').textContent = sub;
  $('banner').classList.add('on');
  bannerTimer = 2.4;
}
function setEra(era, silent = false) {
  currentEra = era;
  world.setEra(era);
  document.documentElement.style.setProperty('--accent', ERAS[era].accent);
  $('eraTag').textContent = ERAS[era].tag;
  $('eraName').textContent = ERAS[era].name;
  $('eraSub').textContent = ERAS[era].sub;
  if (!silent && state === 'racing') {
    flashAmount = 0.9;
    shake = 0.5;
    sound.portal();
    if (era > 0) {
      showBanner(ERAS[era].short, ERAS[era].bannerSub);
      splits.push({ label: ERAS[era - 1].short, time: raceClock - lastSplitClock });
      lastSplitClock = raceClock;
    }
  }
}
function startRace() {
  // Safety: ensure all needed elements exist
  const ovMenu = $('ovMenu');
  const ovFinish = $('ovFinish');
  const hud = $('hud');
  const muteBtn = $('muteBtn');
  const touch = $('touch');
  const startBtn = $('startBtn');
  const splitList = $('splitList');
  const banner = $('banner');

  if (!startBtn || !ovMenu || !ovFinish || !hud) { console.warn('startRace: missing elements'); return; }

  sound.init();

  // Remove all overlays
  if (ovMenu) ovMenu.classList.remove('on');
  if (ovFinish) ovFinish.classList.remove('on');

  // Show HUD
  if (hud) hud.classList.add('on');
  if (muteBtn) muteBtn.classList.add('on');
  if (touch) touch.classList.add('on');

  // Reset player & AI
  player.reset();
  ais.forEach(a => a.reset());
  player.applyToMesh(playerMesh.group);

  // Reset race state
  raceClock = 0; countdown = 3.2; lastBeep = 4;
  splits = []; lastSplitClock = 0;

  // Safely set era 0 (guards against ERAS[-1])
  if (setEra && typeof setEra === 'function') setEra(0, true);

  // Remove banner if present
  if (banner) banner.classList.remove('on');

  // State & UI
  state = 'countdown';
  if (splitList) splitList.innerHTML = '';
}
function finishRace() {
  state = 'finished';
  sound.finish();
  splits.push({ label: 'PRESENT', time: raceClock - lastSplitClock });
  const rank = getRank();
  $('finishTag').textContent = rank === 1 ? 'CHAMPION OF TIME' : 'RACE COMPLETE';
  $('finishTitle').textContent = ['1ST PLACE', '2ND PLACE', '3RD PLACE', '4TH PLACE'][rank - 1];
  $('finishSub').textContent = rank === 1
    ? 'You conquered all four eras and beat every rival.'
    : 'The eras threw everything at you — go again for the top spot.';
  $('resTime').textContent = fmt(raceClock);
  $('resBest').textContent = fmt(player.bestLap);
  $('resSpeed').textContent = `${Math.round(player.topSpeed * 3.6)} km/h`;
  $('splitsFinal').innerHTML = splits.map(s => `<div><span>${s.label}</span>${fmt(s.time)}</div>`).join('');
  $('ovFinish').classList.add('on');
  $('touch').classList.remove('on');
}
function getRank() {
  const prog = p => (p.finished ? 10 - p.finishTime * 0.0001 : p.u);
  let rank = 1;
  const mine = player.finished ? 10 - raceClock * 0.0001 : player.u;
  for (const a of ais) if (prog(a) > mine) rank++;
  return rank;
}
$('startBtn').onclick = startRace;
$('againBtn').onclick = startRace;
$('muteBtn').onclick = () => {
  const m = sound.toggleMute();
  $('muteBtn').textContent = `SOUND: ${m ? 'OFF' : 'ON'}`;
};

// ---------- HUD / Minimap ----------
const mm = $('minimap'), mctx = mm.getContext('2d');
const bounds2d = { minX: -220, maxX: 280, minZ: -330, maxZ: 260 };
function toMap(x, z) {
  return [
    (x - bounds2d.minX) / (bounds2d.maxX - bounds2d.minX) * 150 + 5,
    (z - bounds2d.minZ) / (bounds2d.maxZ - bounds2d.minZ) * 150 + 5,
  ];
}
function drawMinimap() {
  mctx.clearRect(0, 0, 160, 160);
  mctx.lineWidth = 4; mctx.lineCap = 'round';
  for (let e = 0; e < 4; e++) {
    const i0 = track.portalIdx[e - 1] ?? 0;
    const i1 = (track.portalIdx[e] ?? track.N - 1) + 1;
    mctx.beginPath();
    for (let i = i0; i <= i1; i += 4) {
      const s = track.samples[i % track.N];
      const [x, y] = toMap(s.pos.x, s.pos.z);
      i === i0 ? mctx.moveTo(x, y) : mctx.lineTo(x, y);
    }
    mctx.strokeStyle = ERAS[e].accent; mctx.stroke();
  }
  for (const u of track.portalU.slice(1)) {
    const s = track.sampleAt(u);
    const [x, y] = toMap(s.pos.x, s.pos.z);
    mctx.fillStyle = '#ffffff'; mctx.beginPath(); mctx.arc(x, y, 3.5, 0, 7); mctx.fill();
  }
  for (const a of ais) {
    const p = a.car.group.position;
    const [x, y] = toMap(p.x, p.z);
    mctx.fillStyle = '#ff9a3c'; mctx.beginPath(); mctx.arc(x, y, 3, 0, 7); mctx.fill();
  }
  const [px, py] = toMap(player.pos.x, player.pos.z);
  mctx.fillStyle = '#00e5ff'; mctx.shadowColor = '#00e5ff'; mctx.shadowBlur = 8;
  mctx.beginPath(); mctx.arc(px, py, 4.5, 0, 7); mctx.fill();
  mctx.shadowBlur = 0;
}
function updateHUD() {
  $('lapTime').textContent = fmt(raceClock);
  $('bestTime').textContent = `BEST ${fmt(player.bestLap)}`;
  $('posVal').innerHTML = `${getRank()}<small>/4</small>`;
  $('lapVal').textContent = `LAP ${player.lap} · ${ERAS[currentEra].short}`;
  $('speedVal').innerHTML = `${Math.round(Math.abs(player.speed) * 3.6)}<small>KM/H</small>`;
  $('boostFill').style.width = `${player.boostFuel}%`;
  const bars = $('eraBar').children;
  for (let e = 0; e < 4; e++) {
    bars[e].classList.toggle('done', e < currentEra);
    bars[e].firstElementChild.style.width = e < currentEra ? '100%' : e === currentEra ? `${track.eraProgress(player.u) * 100}%` : '0%';
  }
  $('splitList').innerHTML = splits.map(s => `<div><span>${s.label}</span>${fmt(s.time)}</div>`).join('');
  drawMinimap();
}

// ---------- Camera ----------
const tmpForward = new THREE.Vector3();
function updateCamera(dt, time) {
  if (state === 'menu') {
    const a = time * 0.28;
    camera.position.set(player.pos.x + Math.cos(a) * 15, player.pos.y + 6.2, player.pos.z + Math.sin(a) * 15);
    camera.lookAt(player.pos.x, player.pos.y + 1.4, player.pos.z);
    camera.fov = 60; camera.updateProjectionMatrix();
    return;
  }
  tmpForward.set(Math.sin(player.worldYaw), 0, Math.cos(player.worldYaw));
  const desired = player.pos.clone().addScaledVector(tmpForward, -10.5).addScaledVector(UP, 4.5);
  camPos.lerp(desired, 1 - Math.exp(-7.5 * dt));
  camera.position.copy(camPos);
  if (shake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-7 * dt);
  }
  camera.lookAt(player.pos.clone().addScaledVector(tmpForward, 7.5).addScaledVector(UP, 1.5));
  const targetFov = 62 + Math.min(20, Math.abs(player.speed) * 0.18) + (player.boosting ? 7 : 0);
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-5 * dt));
  camera.updateProjectionMatrix();
}
camPos.copy(player.pos).add(new THREE.Vector3(0, 5, -11));

// ---------- Main loop ----------
window.__chronos = { player, ais, track, world, getState: () => state, readInput };

const clock = new THREE.Clock();
let elapsed = 0;
const smokeCol = new THREE.Color('#cbd5e1');
const sparkCol = new THREE.Color('#ff9a3c');
const nitroCol = new THREE.Color('#38e8ff');

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  const inp = readInput();

  if (state === 'countdown') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n < lastBeep && n > 0) { sound.beep(false); lastBeep = n; }
    $('countdown').textContent = countdown > 0 ? String(Math.max(1, n)) : 'GO!';
    $('countdown').style.opacity = '1';
    if (countdown <= -0.45) {
      $('countdown').style.opacity = '0';
      state = 'racing';
    }
  }
  if (state === 'racing') {
    raceClock += dt;
    const res = player.update(dt, inp);
    const era = track.getEra(player.u);
    if (era !== currentEra) setEra(era);
    crashCooldown = Math.max(0, crashCooldown - dt);
    if (res.wallHit && crashCooldown <= 0) {
      shake = Math.max(shake, 0.42); sound.crash(); crashCooldown = 0.35;
    }
    if (res.finished) finishRace();

    for (const a of ais) {
      a.update(dt, raceClock);
      const du = wrapDelta(player.u, a.u) * track.totalLength;
      if (Math.abs(du) < 4.8 && Math.abs(player.lateral - a.lateral) < 2.5) {
        const push = player.lateral >= a.lateral ? 1 : -1;
        player.lateral += push * 1.8 * dt * 12;
        a.lateral -= push * 1.4 * dt * 12;
        player.speed *= 0.985;
        shake = Math.max(shake, 0.14);
      }
    }

    // Particles from rear wheels
    if (player.driftAmount > 0.28 || player.boosting) {
      const back = new THREE.Vector3(Math.sin(player.worldYaw), 0, Math.cos(player.worldYaw)).multiplyScalar(-2.2);
      for (const s of [-1, 1]) {
        const p = player.pos.clone().add(back).addScaledVector(track.sampleAt(player.u).right, s * 1.2);
        const vel = new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 2, (Math.random() - 0.5) * 4);
        spawnParticle(p, vel, player.boosting ? nitroCol : smokeCol, 0.6);
      }
    }
    if (player.wallHit && crashCooldown > 0.3) {
      for (let k = 0; k < 12; k++) {
        spawnParticle(player.pos.clone().addScaledVector(UP, 1),
          new THREE.Vector3((Math.random() - 0.5) * 14, Math.random() * 8, (Math.random() - 0.5) * 14), sparkCol, 0.45);
      }
    }
    sound.setEngine(player.speed, player.boosting, player.driftAmount, true);
    updateHUD();
  } else {
    for (const a of ais) a.update(dt, raceClock);
    sound.setEngine(0, false, 0, false);
  }

  player.applyToMesh(playerMesh.group);
  playerMesh.update(dt, player.speed, player.steer, player.boosting, inp.brake);

  // Era atmosphere lerp
  const era = ERAS[currentEra];
  const k = 1 - Math.exp(-2.4 * dt);
  colState.skyTop.lerp(new THREE.Color(era.skyTop), k);
  colState.skyBottom.lerp(new THREE.Color(era.skyBottom), k);
  colState.fog.lerp(new THREE.Color(era.fog), k);
  colState.sun.lerp(new THREE.Color(era.sun), k);
  colState.ambient.lerp(new THREE.Color(era.ambient), k);
  colState.fogDensity += (era.fogDensity - colState.fogDensity) * k;
  colState.sunInt += (era.sunInt - colState.sunInt) * k;
  skyMat.uniforms.topColor.value.copy(colState.skyTop);
  skyMat.uniforms.bottomColor.value.copy(colState.skyBottom);
  fog.color.copy(colState.fog); fog.density = colState.fogDensity;
  hemi.color.copy(colState.skyBottom); hemi.groundColor.copy(colState.ambient);
  sun.color.copy(colState.sun); sun.intensity = colState.sunInt;
  sunDisc.material.color.copy(colState.sun);

  sky.position.copy(camera.position);
  sun.target.position.copy(player.pos);
  sun.position.copy(player.pos).addScaledVector(SUN_DIR, 220);
  sunDisc.position.copy(camera.position).addScaledVector(SUN_DIR, 520);

  // Planar reflection pass only for the currently active era's water.
  for (const pool of world.waters) {
    if (pool.group.parent && pool.group.parent.visible) pool.update(renderer, scene, camera, elapsed);
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) $('banner').classList.remove('on');
  }
  if (flashAmount > 0) {
    flashAmount = Math.max(0, flashAmount - dt * 2.2);
    $('flash').style.opacity = String(flashAmount);
  }

  track.update(dt, elapsed);
  world.update(dt, elapsed);
  updateParticles(dt);
  updateCamera(dt, elapsed);
  composer.render();
}
tick();

addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});
