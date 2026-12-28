import * as THREE from 'three';
import { heightField, normalMapFromHeight } from './materials.js?v=2';

// Planar reflection + procedural animated caustics water surface
export class WaterPool {
  constructor(position, radius, level, sunDirUniform, opts = {}) {
    this.level = level;
    this.rt = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, type: THREE.HalfFloatType,
    });
    this.virtualCamera = new THREE.PerspectiveCamera();
    this.textureMatrix = new THREE.Matrix4();
    this.rotMatrix = new THREE.Matrix4();
    this.normal = new THREE.Vector3(0, 0, 1);
    this.reflectorPos = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.view = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.up = new THREE.Vector3();

    const h = heightField(128, { seed: 77, octaves: 3, freq: 7 });
    const noise = normalMapFromHeight(h, 128, 2.2);

    const deep = new THREE.Color(opts.deep || '#062c3a');
    const shallow = new THREE.Color(opts.shallow || '#2ea9b8');
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        tNoise: { value: noise },
        textureMatrix: { value: this.textureMatrix },
        uTime: { value: 0 },
        uDeep: { value: deep },
        uShallow: { value: shallow },
        uSunDir: sunDirUniform,
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vProj; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          vProj = textureMatrix * world;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform sampler2D tNoise;
        uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSunDir;
        varying vec4 vProj; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          vec2 ripple = (texture2D(tNoise, vUv * 3.0 + vec2(uTime * 0.035, uTime * 0.022)).rg - 0.5) * 0.055;
          vec4 proj = vProj;
          proj.xy += ripple * proj.w;
          vec3 refl = texture2DProj(tDiffuse, proj).rgb;

          vec2 p = vWorld.xz * 0.32;
          float c1 = sin(p.x * 3.1 + uTime * 1.7 + sin(p.y * 2.2 - uTime * 1.1));
          float c2 = sin(p.y * 3.5 - uTime * 1.4 + sin(p.x * 2.3 + uTime * 0.9));
          float caust = pow(max(0.0, c1 * c2), 3.0);

          vec3 V = normalize(cameraPosition - vWorld);
          vec3 N = normalize(vec3(ripple.x * 4.0, 1.0, ripple.y * 4.0));
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);

          vec3 col = mix(uDeep, uShallow, caust * 0.5 + 0.22);
          col = mix(col, refl, clamp(0.28 + fres * 0.68, 0.0, 0.96));
          col += vec3(0.55, 0.9, 1.0) * caust * 0.35;
          float spec = pow(max(dot(reflect(-normalize(uSunDir), N), V), 0.0), 56.0);
          col += vec3(1.0, 0.95, 0.82) * spec * 0.85;
          gl_FragColor = vec4(col, 0.94);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 2;

    // Stone / rocky rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius + 0.6, opts.rimSize || 1.3, 8, 48),
      new THREE.MeshStandardMaterial({ color: opts.rimColor || '#5a625c', roughness: 0.9, metalness: 0.05 })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = -0.2;
    this.group = new THREE.Group();
    this.group.position.set(position.x, level, position.z);
    this.group.add(this.mesh, rim);
  }

  update(renderer, scene, camera, time) {
    this.material.uniforms.uTime.value = time;
    this.mesh.updateWorldMatrix(true, false);
    this.reflectorPos.setFromMatrixPosition(this.mesh.matrixWorld);
    this.normal.set(0, 0, 1).applyMatrix4(this.rotMatrix.extractRotation(this.mesh.matrixWorld));
    camera.getWorldPosition(this.camPos);

    this.view.subVectors(this.reflectorPos, this.camPos);
    if (this.view.dot(this.normal) > 0) return; // camera below the water plane

    this.view.reflect(this.normal).negate().add(this.reflectorPos);
    this.rotMatrix.extractRotation(camera.matrixWorld);
    this.lookAt.set(0, 0, -1).applyMatrix4(this.rotMatrix).add(this.camPos);
    this.target.subVectors(this.reflectorPos, this.lookAt).reflect(this.normal).negate().add(this.reflectorPos);
    this.up.set(0, 1, 0).applyMatrix4(this.rotMatrix).reflect(this.normal);

    const vc = this.virtualCamera;
    vc.position.copy(this.view);
    vc.up.copy(this.up);
    vc.lookAt(this.target);
    vc.far = camera.far;
    vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);

    this.mesh.visible = false;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevAuto;
    this.mesh.visible = true;
  }
}
