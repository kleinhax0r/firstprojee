import * as THREE from 'three';

// ---------- Seeded procedural value noise / fBm ----------
function hash2(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - xf) + b * xf) * (1 - yf) + (c * (1 - xf) + d * xf) * yf;
}
export function fbm(x, y, seed = 1, octaves = 4, freq = 4, persistence = 0.5) {
  let sum = 0, amp = 1, norm = 0, f = freq;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * f, y * f, seed + o * 17) * amp;
    norm += amp; amp *= persistence; f *= 2;
  }
  return sum / norm;
}

export function heightField(size = 256, opts = {}) {
  const { seed = 1, octaves = 4, freq = 5, persistence = 0.52, contrast = 1.0, tile = true } = opts;
  const data = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v;
      if (tile) {
        // Periodic sampling via cos/sin mapping so textures tile seamlessly
        const u = x / size * Math.PI * 2, w = y / size * Math.PI * 2;
        v = fbm(Math.cos(u) * 2 + 4, Math.sin(u) * 2 + Math.cos(w) * 2 + 4, seed, octaves, freq * 0.35, persistence);
        v = v * 0.65 + fbm(Math.sin(w) * 2 + 9, Math.cos(u) * 2 + Math.sin(w) * 2 + 9, seed + 91, 3, freq * 0.5) * 0.35;
      } else {
        v = fbm(x / size, y / size, seed, octaves, freq, persistence);
      }
      data[y * size + x] = THREE.MathUtils.clamp((v - 0.5) * contrast + 0.5, 0, 1);
    }
  }
  return data;
}

function canvasFromData(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const [r, g, b, a = 255] = fn(i, x, y);
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function normalMapFromHeight(height, size, strength = 3.0) {
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const c = canvasFromData(size, (i, x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    return [(-dx * inv * 0.5 + 0.5) * 255, (-dy * inv * 0.5 + 0.5) * 255, (inv * 0.5 + 0.5) * 255];
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function roughnessMapFromHeight(height, size, min = 0.4, max = 0.95) {
  const c = canvasFromData(size, i => {
    const v = min + (max - min) * height[i];
    return [v * 255, v * 255, v * 255];
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export function albedoFromHeight(height, size, dark, light) {
  const a = new THREE.Color(dark), b = new THREE.Color(light);
  const c = canvasFromData(size, i => {
    const col = a.clone().lerp(b, height[i]);
    return [col.r * 255, col.g * 255, col.b * 255];
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Road AO: darker near road edges and curbs, noise variation across surface
export function roadAOMap(size = 128, seed = 33) {
  const h = heightField(size, { seed, octaves: 3, freq: 6 });
  const c = canvasFromData(size, (i, x, y) => {
    const edge = Math.abs(y / size * 2 - 1);
    const ao = THREE.MathUtils.clamp(1 - 0.46 * Math.pow(edge, 4) - (1 - h[i]) * 0.14, 0.3, 1);
    const v = ao * 255;
    return [v, v, v];
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// ---------- Shared sun direction uniform for SSS ----------
export const sunDirUniform = { value: new THREE.Vector3(0.5, 0.7, -0.5).normalize() };

// Backlit translucent scattering for leaves, foliage and dinosaur skin
export function applySSS(material, colorHex, strength = 0.55) {
  const sssColor = { value: new THREE.Color(colorHex) };
  const sssStrength = { value: strength };
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uSSSColor = sssColor;
    shader.uniforms.uSSSStrength = sssStrength;
    shader.uniforms.uSSSSunDir = sunDirUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSSSPos;\nvarying vec3 vSSSNormal;')
      .replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvSSSPos = (modelMatrix * vec4(transformed,1.0)).xyz;\nvSSSNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',
        '#include <common>\nuniform vec3 uSSSColor;\nuniform float uSSSStrength;\nuniform vec3 uSSSSunDir;\nvarying vec3 vSSSPos;\nvarying vec3 vSSSNormal;')
      .replace('#include <tonemapping_fragment>', `
        {
          vec3 V = normalize(cameraPosition - vSSSPos);
          vec3 L = normalize(uSSSSunDir);
          float back = pow(max(dot(V, -L), 0.0), 3.0);
          float wrap = clamp(dot(normalize(vSSSNormal), -L) * 0.5 + 0.5, 0.0, 1.0);
          gl_FragColor.rgb += uSSSColor * uSSSStrength * back * wrap;
        }
        #include <tonemapping_fragment>`);
  };
  material.customProgramCacheKey = () => `${prevKey}|sss_${strength}`;
  return material;
}

// Fresnel rim light — boosts emissive edges so bloom picks them up
export function applyFresnelRim(material, colorHex, strength = 0.9, power = 3.0) {
  const rimColor = { value: new THREE.Color(colorHex) };
  const rimStrength = { value: strength };
  const rimPower = { value: power };
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uRimColor = rimColor;
    shader.uniforms.uRimStrength = rimStrength;
    shader.uniforms.uRimPower = rimPower;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimPos;\nvarying vec3 vRimNormal;')
      .replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRimPos = (modelMatrix * vec4(transformed,1.0)).xyz;\nvRimNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\nvarying vec3 vRimPos;\nvarying vec3 vRimNormal;')
      .replace('#include <tonemapping_fragment>', `
        {
          vec3 V = normalize(cameraPosition - vRimPos);
          float fres = pow(1.0 - clamp(dot(normalize(vRimNormal), V), 0.0, 1.0), uRimPower);
          gl_FragColor.rgb += uRimColor * fres * uRimStrength;
        }
        #include <tonemapping_fragment>`);
  };
  material.customProgramCacheKey = () => `${prevKey}|rim_${strength}_${power}`;
  return material;
}

// Soft blob contact-shadow decal texture for ambient occlusion under objects
export function contactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}
