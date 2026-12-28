import * as THREE from 'three';
import { heightField, normalMapFromHeight, roughnessMapFromHeight, applyFresnelRim, contactShadowTexture } from './materials.js?v=2';

const flakeH = heightField(128, { seed: 41, octaves: 3, freq: 16, contrast: 0.8 });
const flakeNormal = normalMapFromHeight(flakeH, 128, 0.7);
const flakeRough = roughnessMapFromHeight(flakeH, 128, 0.16, 0.34);
const shadowTex = contactShadowTexture();

export function buildCar(color = '#eafaff', accent = '#00e5ff') {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  // --- Enhanced body materials ---
  const bodyMat = applyFresnelRim(new THREE.MeshStandardMaterial({
    color, roughness: 0.22, metalness: 0.68,
    normalMap: flakeNormal, normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: flakeRough,
    emissive: new THREE.Color(accent), emissiveIntensity: 0.12,
  }), accent, 1.2, 3.0);

  // Soft contact shadow / ambient occlusion under the car
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 6.5),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  group.add(shadow);

  const darkMat = new THREE.MeshStandardMaterial({ color: '#101420', roughness: 0.4, metalness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0b1c30', roughness: 0.1, metalness: 0.88, emissive: accent, emissiveIntensity: 0.14,
  });
  const accentMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(2.1) });

  // --- Chassis with more detail ---
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.68, 4.8), bodyMat);
  chassis.position.set(0, 1.08, 0);
  chassis.castShadow = true;
  group.add(chassis);

  // --- Engine block detail on rear ---
  const engineDetail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 2.2), darkMat);
  engineDetail.position.set(0, 0.7, -2.3);
  engineDetail.castShadow = true;
  group.add(engineDetail);

  // --- Nose section ---
  const nose = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.42, 1.7), bodyMat);
  nose.position.set(0, 0.92, 2.6);
  nose.rotation.x = 0.08;
  nose.castShadow = true;
  group.add(nose);

  // --- Splitter ---
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.15, 0.8), darkMat);
  splitter.position.set(0, 0.6, 3.0);
  group.add(splitter);

  // --- Canopy (improved shape) ---
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 12), glassMat);
  canopy.scale.set(0.82, 0.55, 1.65);
  canopy.position.set(0, 1.6, -0.2);
  canopy.castShadow = true;
  group.add(canopy);

  // --- Racing stripe ---
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 4.1), accentMat);
  stripe.position.set(0, 1.42, 0.4);
  group.add(stripe);

  // --- Side pods (more aggressive) ---
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 2.9), bodyMat);
    pod.position.set(s * 1.32, 1.0, -0.35);
    group.add(pod);
    // Intake detail
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.6), darkMat);
    intake.position.set(s * 1.55, 1.08, 0.1);
    group.add(intake);
    // Accent line on pod
    const podLine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 2.7), accentMat);
    podLine.position.set(s * 1.6, 1.1, -0.15);
    group.add(podLine);
  }

  // --- Wing / spoiler ---
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.8), darkMat);
  wing.position.set(0, 2.1, -2.5);
  group.add(wing);
  const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 0.1), accentMat);
  wingEdge.position.set(0, 2.1, -2.85);
  group.add(wingEdge);
  // Wing struts
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.5), darkMat);
    strut.position.set(s * 1.05, 1.75, -2.35);
    group.add(strut);
  }

  // --- Headlights (3D, with halo) ---
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#dff9ff').multiplyScalar(2.6) });
  for (const s of [-1, 1]) {
    // Headlight housing
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 0.2), headMat);
    hlHousing.position.set(s * 0.78, 1.08, 3.4);
    group.add(hlHousing);
    // Halo ring
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#dff9ff', transparent: true, opacity: 0.6, side: THREE.BackSide })
    );
    halo.position.set(s * 0.78, 1.15, 3.55);
    halo.rotation.x = Math.PI / 2;
    group.add(halo);
  }

  // --- Tail lights ---
  const tailMat = new THREE.MeshBasicMaterial({ color: '#c81e3a' });
  const brakeGlows = [];
  for (const s of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.18), tailMat);
    tl.position.set(s * 0.78, 1.2, -2.4);
    group.add(tl);
    // Brake light glow when braking
    const brakeGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ff4260', transparent: true, opacity: 0.8, depthWrite: false })
    );
    brakeGlow.position.set(s * 0.78, 1.25, -2.2);
    brakeGlow.visible = false;
    group.add(brakeGlow);
    brakeGlows.push(brakeGlow);
    tl.userData = { brakeGlow };
  }

  // --- Wheels: steerable front pair, spinning rims ---
  const tireMat = new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#9aa6b8', metalness: 0.85, roughness: 0.28 });
  const wheels = [];
  const fronts = [];
  for (const z of [1.6, -1.68]) {
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 1.32, 0.65, z);
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 18), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheel.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.52, 12), rimMat);
      rim.rotation.z = Math.PI / 2;
      wheel.add(rim);
      // Hub detail
      const hubCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.14, 8),
        new THREE.MeshStandardMaterial({ color: '#2a2e38', metalness: 0.9, roughness: 0.1 })
      );
      hubCap.position.z = 0.02;
      wheel.add(hubCap);
      // lug nuts
      for (let i = 0; i < 5; i++) {
        const nutAngle = (i / 5) * Math.PI * 2;
        const nut = new THREE.Mesh(
          new THREE.SphereGeometry(0.025, 4, 4),
          new THREE.MeshStandardMaterial({ color: '#7a8fa8', metalness: 1, roughness: 0 })
        );
        nut.position.set(Math.cos(nutAngle) * 0.22, Math.sin(nutAngle) * 0.22, 0.02);
        nut.rotation.z = nutAngle;
        wheel.add(nut);
      }
      pivot.add(wheel);
      group.add(pivot);
      wheels.push(wheel);
      if (z > 0) fronts.push(pivot);
    }
  }

  // --- Underglow (upgraded, more vibrant) ---
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 5.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(2.0), transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.1;
  group.add(underglow);

  // --- Boost flames system ---
  const boostParticles = []; // array of {mesh, life, maxLife}
  for (const s of [-1, 1]) {
    // Main flame cone
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.5, 16),
      new THREE.MeshBasicMaterial({ color: '#5cf0ff', transparent: true, opacity: 0.97, blending: THREE.AdditiveBlending, depthWrite: false }));
    f.rotation.x = -Math.PI / 2;
    f.position.set(s * 0.72, 1.04, -2.95);
    f.visible = false;
    group.add(f);
    boostParticles.push({ mesh: f, life: 0, maxLife: 0.5 });

    // Secondary fire tips
    const ft = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.2, 8),
      new THREE.MeshBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    ft.rotation.x = -Math.PI / 2;
    ft.position.set(s * 0.78, 1.1, -2.7);
    ft.visible = false;
    group.add(ft);
    boostParticles.push({ mesh: ft, life: 0, maxLife: 0.4 });
  }

  // --- Side exhaust tips (static) ---
  const exhaustMat = new THREE.MeshBasicMaterial({ color: '#2a2e38', transparent: true, opacity: 0.6 });
  const exhaustTips = [];
  for (const s of [-1, 1]) {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.0, 8), exhaustMat);
    exhaust.rotation.z = Math.PI / 2;
    exhaust.position.set(s * 1.45, 0.55, -3.1);
    group.add(exhaust);
    exhaustTips.push(exhaust);
  }

  // --- Drift smoke particles (activated when drifting) ---
  const driftParticles = []; // will be populated by update()
  const driftSmokeCount = 8;
  for (let i = 0; i < driftSmokeCount; i++) {
    const smoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.08, 0.8, 6),
      new THREE.MeshBasicMaterial({ color: '#a0a0a0', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    smoke.position.set(0, 0.5, 0);
    smoke.visible = false;
    group.add(smoke);
    driftParticles.push(smoke);
  }

  return {
    group, wheels, fronts, tailMat, flames: boostParticles,
    underglow, exhaustTips, brakeGlows, driftParticles,
    // Core update method
    update(dt, speed, steer, boosting, braking, drifting) {
      // Wheel rotation
      for (const w of wheels) w.rotation.x += (speed * dt) / 0.58;
      // Steering
      for (const p of fronts) p.rotation.y = steer * 0.42;
      // Tail lights
      tailMat.color.setHex(braking ? 0xff4260 : 0xc81e3a);
      // Underglow pulse on boost
      underglow.material.opacity = boosting ? 0.58 : 0.28;
      // --- Boost flames ---
      for (const bp of boostParticles) {
        bp.mesh.visible = boosting;
        if (boosting) {
          bp.life += dt;
          if (bp.life >= bp.maxLife) {
            bp.life = 0;
            bp.maxLife = 0.4 + Math.random() * 0.3; // vary duration
          }
          // Pulse size and opacity based on boost time
 const pulse = 0.8 + Math.sin(bp.life * 10) * 0.1;
          bp.mesh.scale.set(1, 0.8 + pulse * 0.3, 1);
          bp.mesh.opacity = 0.97 * pulse;
        }
      }
      // --- Drift smoke ---
      for (const sp of driftParticles) sp.visible = drifting;
      if (drifting) {
        // Randomly reposition smoke particles for drifting effect
        for (let i = 0; i < driftParticles.length; i++) {
          const sp = driftParticles[i];
          const angle = (Math.random() * Math.PI * 2);
          const distance = 1.2 + Math.random() * 0.8;
          sp.position.set(Math.cos(angle) * distance, 0.3 + Math.random() * 0.3, Math.sin(angle) * distance);
          sp.scale.set(0.8 + Math.random() * 0.4, 0.5 + Math.random() * 0.3, 0.8 + Math.random() * 0.4);
          sp.opacity = 0.5 + Math.random() * 0.3;
          sp.visible = true;
          // Fade out after a moment
          sp.life = (sp.life || 0) + dt;
          if (sp.life > 0.15) sp.visible = false;
        }
      }
      // --- Brake glow ---
      for (const bg of brakeGlows) bg.visible = braking;
    },
    // Convenience: call when player starts/stops boosting
    setBoost: function(active) { /* exposed for external control if needed */ },
    // Method to set drift state
    setDrifting: function(active) {
      this.driftState = active;
    }
  };
}