import * as THREE from 'three';

const SKY_KEYS = [
  { h: 0,  bg: 0x050914, fog: 0x080f20, sun: 0x7aa2f7, hemiSky: 0x1d2b4a, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.55, hemiI: 0.45, hazeBase: 0.0028 },
  { h: 5,  bg: 0x0e1830, fog: 0x16223c, sun: 0x8ea9e6, hemiSky: 0x2c3f6b, hemiGnd: 0x141824, ray: 0.15, sunI: 0.75, hemiI: 0.52, hazeBase: 0.0034 },
  { h: 6.5,bg: 0xef9a6b, fog: 0xf4b183, sun: 0xffb370, hemiSky: 0xffcfa3, hemiGnd: 0x3b2f35, ray: 0.95, sunI: 2.35, hemiI: 0.65, hazeBase: 0.0042 },
  { h: 9,  bg: 0x6ab4f5, fog: 0x9fd0fa, sun: 0xfff0d4, hemiSky: 0xaed8ff, hemiGnd: 0x454f5b, ray: 0.75, sunI: 2.85, hemiI: 0.78, hazeBase: 0.0026 },
  { h: 12, bg: 0x5aa9f0, fog: 0x9dcdf7, sun: 0xfff7e8, hemiSky: 0xbfe2ff, hemiGnd: 0x47505c, ray: 0.62, sunI: 3.1,  hemiI: 0.85, hazeBase: 0.0022 },
  { h: 16, bg: 0x72b0ea, fog: 0xb7d4ec, sun: 0xffe4bd, hemiSky: 0xc2d8ee, hemiGnd: 0x4b4a46, ray: 0.85, sunI: 2.75, hemiI: 0.74, hazeBase: 0.0029 },
  { h: 18, bg: 0xd96e4a, fog: 0xe39468, sun: 0xff9452, hemiSky: 0xffb085, hemiGnd: 0x32232c, ray: 1.0,  sunI: 2.45, hemiI: 0.58, hazeBase: 0.0044 },
  { h: 19.5,bg:0x2b244d, fog: 0x3a2f5c, sun: 0xff7b66, hemiSky: 0x564682, hemiGnd: 0x161423, ray: 0.3,  sunI: 1.05, hemiI: 0.48, hazeBase: 0.0036 },
  { h: 21.5,bg:0x070d1c, fog: 0x0b1429, sun: 0x7aa2f7, hemiSky: 0x1e2e52, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.6,  hemiI: 0.45, hazeBase: 0.0028 },
  { h: 24, bg: 0x050914, fog: 0x080f20, sun: 0x7aa2f7, hemiSky: 0x1d2b4a, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.55, hemiI: 0.45, hazeBase: 0.0028 },
];

function createRayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(255, 240, 200, 0.55)');
  grad.addColorStop(0.35, 'rgba(255, 224, 168, 0.24)');
  grad.addColorStop(0.8, 'rgba(255, 210, 145, 0.06)');
  grad.addColorStop(1.0, 'rgba(255, 210, 145, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  g.addColorStop(0.0, 'rgba(255, 250, 230, 0.95)');
  g.addColorStop(0.22, 'rgba(255, 220, 150, 0.55)');
  g.addColorStop(0.55, 'rgba(255, 190, 110, 0.16)');
  g.addColorStop(1.0, 'rgba(255, 180, 90, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class AtmosphereController {
  constructor(scene, renderer, options = {}) {
    this.scene = scene;
    this.renderer = renderer;

    this.hour = options.initialHour ?? 16.5; // Warm golden late-afternoon start
    this.hazeAmount = options.haze ?? 0.55;
    this.godrayAmount = options.godrays ?? 0.72;
    this.contrast = options.contrast ?? 1.22;
    this.autoCycle = false;
    this.cycleSpeed = options.cycleSpeed ?? 0.35; // hours per second when auto-playing

    // Enable filmic contrast tone mapping
    if (this.renderer) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = this.contrast;
    }

    this.group = new THREE.Group();
    this.group.name = 'atmosphere-fx';
    this.scene.add(this.group);

    // Find existing main lights or create dedicated ones
    this.dirLight = this.scene.children.find((c) => c.isDirectionalLight) || null;
    this.hemiLight = this.scene.children.find((c) => c.isHemisphereLight) || null;
    if (!this.dirLight) {
      this.dirLight = new THREE.DirectionalLight(0xfff1d6, 2.5);
      this.scene.add(this.dirLight);
    }
    if (!this.hemiLight) {
      this.hemiLight = new THREE.HemisphereLight(0xaad6ff, 0x3b3f4a, 0.65);
      this.scene.add(this.hemiLight);
    }

    this.fog = new THREE.FogExp2(0xb7d4ec, 0.0028);
    this.scene.fog = this.fog;

    // Temp colors to avoid per-frame allocations
    this._bgCol = new THREE.Color();
    this._fogCol = new THREE.Color();
    this._sunCol = new THREE.Color();
    this._hemiSkyCol = new THREE.Color();
    this._hemiGndCol = new THREE.Color();
    this._tmpA = new THREE.Color();
    this._tmpB = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0);
    this._rayDir = new THREE.Vector3();
    this._sunPos = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();

    // Sun halo sprite
    this._haloTex = createHaloTexture();
    this._haloMat = new THREE.SpriteMaterial({
      map: this._haloTex,
      color: 0xffe6b3,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this._sunHalo = new THREE.Sprite(this._haloMat);
    this._sunHalo.scale.set(170, 170, 1);
    this.group.add(this._sunHalo);

    // Volumetric-style godray beam shafts
    this._rayTex = createRayTexture();
    this._rayMat = new THREE.MeshBasicMaterial({
      map: this._rayTex,
      color: 0xffdf9e,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });

    this._beams = [];
    this._beamGeo = new THREE.ConeGeometry(34, 340, 12, 1, true);
    this._beamGeo.translate(0, -170, 0); // Apex sits at origin (sun side)

    const beamOffsets = [
      { x: -120, z: -60, s: 1.05 },
      { x: -65,  z: 25,  s: 0.9 },
      { x: -10,  z: -20, s: 1.2 },
      { x: 42,   z: 45,  s: 0.95 },
      { x: 95,   z: -40, s: 1.0 },
      { x: 140,  z: 20,  s: 0.85 },
      { x: 0,    z: 85,  s: 1.1 },
    ];
    for (const o of beamOffsets) {
      const mesh = new THREE.Mesh(this._beamGeo, this._rayMat);
      mesh.userData.offset = o;
      this.group.add(mesh);
      this._beams.push(mesh);
    }

    this._timeAcc = 0;
    this._applyLighting();
  }

  setTimeOfDay(hour) {
    this.hour = ((hour % 24) + 24) % 24;
    this._applyLighting();
  }

  setHaze(amount) {
    this.hazeAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this._applyLighting();
  }

  setGodrays(amount) {
    this.godrayAmount = THREE.MathUtils.clamp(amount, 0, 1);
    this._applyLighting();
  }

  setContrast(amount) {
    this.contrast = THREE.MathUtils.clamp(amount, 0.8, 1.6);
    if (this.renderer) {
      this.renderer.toneMappingExposure = this.contrast;
    }
    this._applyLighting();
  }

  setAutoCycle(enabled) {
    this.autoCycle = Boolean(enabled);
  }

  _sampleKey(hour) {
    let a = SKY_KEYS[0];
    let b = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (hour >= SKY_KEYS[i].h && hour <= SKY_KEYS[i + 1].h) {
        a = SKY_KEYS[i];
        b = SKY_KEYS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, b.h - a.h);
    const t = THREE.MathUtils.clamp((hour - a.h) / span, 0, 1);
    return { a, b, t };
  }

  _lerpCol(out, hexA, hexB, t) {
    this._tmpA.setHex(hexA);
    this._tmpB.setHex(hexB);
    out.copy(this._tmpA).lerp(this._tmpB, t);
  }

  _applyLighting() {
    const { a, b, t } = this._sampleKey(this.hour);

    this._lerpCol(this._bgCol, a.bg, b.bg, t);
    this._lerpCol(this._fogCol, a.fog, b.fog, t);
    this._lerpCol(this._sunCol, a.sun, b.sun, t);
    this._lerpCol(this._hemiSkyCol, a.hemiSky, b.hemiSky, t);
    this._lerpCol(this._hemiGndCol, a.hemiGnd, b.hemiGnd, t);

    // Stronger contrast slightly deepens background vs sunlit highlights
    this.scene.background = this._bgCol;
    this.fog.color.copy(this._fogCol);
    const baseHaze = THREE.MathUtils.lerp(a.hazeBase, b.hazeBase, t);
    this.fog.density = baseHaze * (0.25 + this.hazeAmount * 1.9);

    // Sun orbital arc (rises at 06:00, peaks at 12:00, sets at 18:00)
    const dayAngle = ((this.hour - 6) / 12) * Math.PI;
    const isDay = this.hour >= 5.2 && this.hour <= 19.3;
    const radius = 320;
    const elevation = isDay ? Math.max(0.11, Math.sin(dayAngle)) : 0.42;
    const azimuth = isDay ? Math.cos(dayAngle) : -0.65;

    this._sunPos.set(
      azimuth * radius,
      elevation * radius,
      -radius * 0.58
    );
    this.dirLight.position.copy(this._sunPos);
    this.dirLight.color.copy(this._sunCol);

    const contrastBoost = 0.72 + (this.contrast - 0.8) * 0.9;
    this.dirLight.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t) * contrastBoost;

    // Lower ambient slightly as contrast rises so shadows stay punchy
    const ambientScale = Math.max(0.45, 1.15 - (this.contrast - 0.8) * 0.55);
    this.hemiLight.color.copy(this._hemiSkyCol);
    this.hemiLight.groundColor.copy(this._hemiGndCol);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, t) * ambientScale;

    // Position sun halo + godray beams
    this._sunHalo.position.copy(this._sunPos);
    this._haloMat.color.copy(this._sunCol);

    const rayFactor = THREE.MathUtils.lerp(a.ray, b.ray, t) * this.godrayAmount;
    this._haloMat.opacity = Math.min(0.92, rayFactor * 0.85 + (isDay ? 0.12 : 0.05));
    this._rayMat.color.copy(this._sunCol);
    this._rayMat.opacity = rayFactor * (0.14 + this.hazeAmount * 0.18);

    const showBeams = this._rayMat.opacity > 0.015;
    for (const mesh of this._beams) {
      mesh.visible = showBeams;
      if (!showBeams) continue;
      const o = mesh.userData.offset;
      mesh.position.copy(this._sunPos);
      mesh.scale.set(o.s, 1.0, o.s);
      this._targetPos.set(o.x, 0, o.z);
      this._rayDir.subVectors(this._targetPos, this._sunPos).normalize();
      // Cone opens along -Y, so align (0, -1, 0) to _rayDir
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this._rayDir);
    }
  }

  update(dt) {
    this._timeAcc += dt;
    if (this.autoCycle) {
      this.hour = (this.hour + dt * this.cycleSpeed) % 24;
      this._applyLighting();
    } else if (this._rayMat.opacity > 0.015) {
      // Subtle shimmer on sunbeams
      const pulse = 0.92 + Math.sin(this._timeAcc * 0.9) * 0.08;
      this._haloMat.scale?.set?.(1, 1, 1);
      const { a, b, t } = this._sampleKey(this.hour);
      const rayFactor = THREE.MathUtils.lerp(a.ray, b.ray, t) * this.godrayAmount;
      this._rayMat.opacity = rayFactor * (0.14 + this.hazeAmount * 0.18) * pulse;
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this._beamGeo.dispose();
    this._rayMat.dispose();
    this._rayTex.dispose();
    this._haloMat.dispose();
    this._haloTex.dispose();
  }
}
