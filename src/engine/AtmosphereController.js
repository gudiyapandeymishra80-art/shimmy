import * as THREE from 'three';

const SKY_KEYS = [
  { h: 0,    bg: 0x050914, fog: 0x080f20, sun: 0x7aa2f7, hemiSky: 0x1d2b4a, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.55, hemiI: 0.45, hazeBase: 0.0018, cloud: 0x3b4e73, cloudEm: 0x0f172a },
  { h: 5,    bg: 0x0e1830, fog: 0x16223c, sun: 0x8ea9e6, hemiSky: 0x2c3f6b, hemiGnd: 0x141824, ray: 0.14, sunI: 0.78, hemiI: 0.52, hazeBase: 0.0020, cloud: 0x627399, cloudEm: 0x1e293b },
  { h: 6.5,  bg: 0xef9a6b, fog: 0xf4b183, sun: 0xffb370, hemiSky: 0xffcfa3, hemiGnd: 0x3b2f35, ray: 0.9,  sunI: 2.35, hemiI: 0.65, hazeBase: 0.0022, cloud: 0xffe0c4, cloudEm: 0xf59e6b },
  { h: 9,    bg: 0x6ab4f5, fog: 0x9fd0fa, sun: 0xfff0d4, hemiSky: 0xaed8ff, hemiGnd: 0x454f5b, ray: 0.7,  sunI: 2.85, hemiI: 0.78, hazeBase: 0.0013, cloud: 0xffffff, cloudEm: 0xdbeafe },
  { h: 12,   bg: 0x5aa9f0, fog: 0x9dcdf7, sun: 0xfff7e8, hemiSky: 0xbfe2ff, hemiGnd: 0x47505c, ray: 0.58, sunI: 3.1,  hemiI: 0.85, hazeBase: 0.0011, cloud: 0xffffff, cloudEm: 0xe0f2fe },
  { h: 16,   bg: 0x72b0ea, fog: 0xb7d4ec, sun: 0xffe4bd, hemiSky: 0xc2d8ee, hemiGnd: 0x4b4a46, ray: 0.8,  sunI: 2.75, hemiI: 0.74, hazeBase: 0.0015, cloud: 0xfff4e6, cloudEm: 0xfed7aa },
  { h: 18,   bg: 0xd96e4a, fog: 0xe39468, sun: 0xff9452, hemiSky: 0xffb085, hemiGnd: 0x32232c, ray: 0.95, sunI: 2.45, hemiI: 0.58, hazeBase: 0.0021, cloud: 0xffd1b0, cloudEm: 0xea6d44 },
  { h: 19.5, bg: 0x2b244d, fog: 0x3a2f5c, sun: 0xff7b66, hemiSky: 0x564682, hemiGnd: 0x161423, ray: 0.25, sunI: 1.05, hemiI: 0.48, hazeBase: 0.0019, cloud: 0x8e6b9e, cloudEm: 0x3b2854 },
  { h: 21.5, bg: 0x070d1c, fog: 0x0b1429, sun: 0x7aa2f7, hemiSky: 0x1e2e52, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.6,  hemiI: 0.45, hazeBase: 0.0018, cloud: 0x3b4d70, cloudEm: 0x0f172a },
  { h: 24,   bg: 0x050914, fog: 0x080f20, sun: 0x7aa2f7, hemiSky: 0x1d2b4a, hemiGnd: 0x0b1020, ray: 0.0,  sunI: 0.55, hemiI: 0.45, hazeBase: 0.0018, cloud: 0x3b4e73, cloudEm: 0x0f172a },
];

function createRayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0.0, 'rgba(255, 240, 200, 0.45)');
  grad.addColorStop(0.4, 'rgba(255, 224, 168, 0.18)');
  grad.addColorStop(1.0, 'rgba(255, 210, 145, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHaloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 192; canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(96, 96, 6, 96, 96, 96);
  g.addColorStop(0.0, 'rgba(255, 250, 230, 0.95)');
  g.addColorStop(0.24, 'rgba(255, 220, 150, 0.5)');
  g.addColorStop(0.58, 'rgba(255, 190, 110, 0.14)');
  g.addColorStop(1.0, 'rgba(255, 180, 90, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class AtmosphereController {
  constructor(scene, renderer, options = {}) {
    this.scene = scene;
    this.renderer = renderer;

    this.hour = options.initialHour ?? 16.5;
    this.hazeAmount = options.haze ?? 0.52;
    this.godrayAmount = options.godrays ?? 0.68;
    this.contrast = options.contrast ?? 1.24;
    this.autoCycle = false;
    this.cycleSpeed = options.cycleSpeed ?? 0.35;

    if (this.renderer) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = this.contrast;
    }

    this.group = new THREE.Group();
    this.group.name = 'atmosphere-fx';
    this.scene.add(this.group);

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

    this.fog = new THREE.FogExp2(0xb7d4ec, 0.0014);
    this.scene.fog = this.fog;

    this._bgCol = new THREE.Color();
    this._fogCol = new THREE.Color();
    this._sunCol = new THREE.Color();
    this._hemiSkyCol = new THREE.Color();
    this._hemiGndCol = new THREE.Color();
    this._cloudCol = new THREE.Color();
    this._cloudEmCol = new THREE.Color();
    this._tmpA = new THREE.Color();
    this._tmpB = new THREE.Color();
    this._negY = new THREE.Vector3(0, -1, 0);
    this._rayDir = new THREE.Vector3();
    this._sunPos = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();
    this._dummy = new THREE.Object3D();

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
    this._sunHalo.scale.set(220, 220, 1);
    this.group.add(this._sunHalo);

    this._rayTex = createRayTexture();
    this._rayMat = new THREE.MeshBasicMaterial({
      map: this._rayTex,
      color: 0xffdf9e,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this._beamGeo = new THREE.ConeGeometry(42, 520, 8, 1, true);
    this._beamGeo.translate(0, -260, 0);
    this._beams = [];
    const offsets = [
      { x: -160, z: -70, s: 1.0 },
      { x: -60,  z: 40,  s: 0.95 },
      { x: 20,   z: -30, s: 1.15 },
      { x: 105,  z: 50,  s: 0.95 },
      { x: 185,  z: -45, s: 0.9 },
    ];
    for (const o of offsets) {
      const m = new THREE.Mesh(this._beamGeo, this._rayMat);
      m.userData.offset = o;
      m.frustumCulled = false;
      this.group.add(m);
      this._beams.push(m);
    }

    this._initClouds();
    this._timeAcc = 0;
    this._applyLighting();
  }

  _initClouds() {
    this._cloudPuffs = [];
    const clusterCount = 30;
    for (let i = 0; i < clusterCount; i++) {
      const isLow = i < 20;
      const angle = (i / (isLow ? 20 : 10)) * Math.PI * 2 + (isLow ? 0 : 0.31);
      const dist = isLow ? 210 + ((i * 73) % 210) : 140 + ((i * 97) % 190);
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      const cy = isLow ? 52 + (i % 4) * 11 : 108 + (i % 3) * 14;
      const speed = (isLow ? 4.2 : 2.6) + (i % 3) * 1.1;
      const puffs = 5;
      for (let p = 0; p < puffs; p++) {
        this._cloudPuffs.push({
          cx,
          cy: cy + (p === 2 ? 7 : (p % 2 === 0 ? 1.5 : 4.2)),
          cz: cz + (p - 2) * 8.5,
          ox: (p - 2) * 16.5,
          sx: (isLow ? 22 : 28) + ((i + p * 7) % 12),
          sy: (p === 2 ? 10 : 6.5) + ((i + p * 3) % 4),
          sz: 14 + ((i + p * 5) % 9),
          speed,
        });
      }
    }

    this._cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    this._cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x000000,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
    });
    this._cloudMesh = new THREE.InstancedMesh(this._cloudGeo, this._cloudMat, this._cloudPuffs.length);
    this._cloudMesh.frustumCulled = false;
    this._cloudMesh.receiveShadow = false;
    this._cloudMesh.castShadow = false;
    this.group.add(this._cloudMesh);
    this._updateCloudTransforms(0);
  }

  _updateCloudTransforms(dt) {
    for (let i = 0; i < this._cloudPuffs.length; i++) {
      const p = this._cloudPuffs[i];
      p.cx += p.speed * dt;
      if (p.cx > 620) p.cx = -620;
      this._dummy.position.set(p.cx + p.ox, p.cy, p.cz);
      this._dummy.scale.set(p.sx, p.sy, p.sz);
      this._dummy.rotation.set(0, (i % 6) * 0.5, 0);
      this._dummy.updateMatrix();
      this._cloudMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this._cloudMesh.instanceMatrix.needsUpdate = true;
  }

  setTimeOfDay(hour) { this.hour = ((hour % 24) + 24) % 24; this._applyLighting(); }
  setHaze(amount) { this.hazeAmount = THREE.MathUtils.clamp(amount, 0, 1); this._applyLighting(); }
  setGodrays(amount) { this.godrayAmount = THREE.MathUtils.clamp(amount, 0, 1); this._applyLighting(); }
  setContrast(amount) {
    this.contrast = THREE.MathUtils.clamp(amount, 0.8, 1.6);
    if (this.renderer) this.renderer.toneMappingExposure = this.contrast;
    this._applyLighting();
  }
  setAutoCycle(enabled) { this.autoCycle = Boolean(enabled); }

  _sampleKey(hour) {
    let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (hour >= SKY_KEYS[i].h && hour <= SKY_KEYS[i + 1].h) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
    }
    const t = THREE.MathUtils.clamp((hour - a.h) / Math.max(0.001, b.h - a.h), 0, 1);
    return { a, b, t };
  }

  _lerpCol(out, hexA, hexB, t) {
    this._tmpA.setHex(hexA); this._tmpB.setHex(hexB);
    out.copy(this._tmpA).lerp(this._tmpB, t);
  }

  _applyLighting() {
    const { a, b, t } = this._sampleKey(this.hour);
    this._lerpCol(this._bgCol, a.bg, b.bg, t);
    this._lerpCol(this._fogCol, a.fog, b.fog, t);
    this._lerpCol(this._sunCol, a.sun, b.sun, t);
    this._lerpCol(this._hemiSkyCol, a.hemiSky, b.hemiSky, t);
    this._lerpCol(this._hemiGndCol, a.hemiGnd, b.hemiGnd, t);
    this._lerpCol(this._cloudCol, a.cloud, b.cloud, t);
    this._lerpCol(this._cloudEmCol, a.cloudEm, b.cloudEm, t);

    this.scene.background = this._bgCol;
    this.fog.color.copy(this._fogCol);
    this.fog.density = THREE.MathUtils.lerp(a.hazeBase, b.hazeBase, t) * (0.28 + this.hazeAmount * 1.45);

    const dayAngle = ((this.hour - 6) / 12) * Math.PI;
    const isDay = this.hour >= 5.2 && this.hour <= 19.3;
    const radius = 560;
    const elevation = isDay ? Math.max(0.11, Math.sin(dayAngle)) : 0.42;
    const azimuth = isDay ? Math.cos(dayAngle) : -0.65;

    this._sunPos.set(azimuth * radius, elevation * radius, -radius * 0.58);
    this.dirLight.position.copy(this._sunPos);
    this.dirLight.color.copy(this._sunCol);

    const contrastBoost = 0.72 + (this.contrast - 0.8) * 0.9;
    this.dirLight.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t) * contrastBoost;

    const ambientScale = Math.max(0.45, 1.15 - (this.contrast - 0.8) * 0.55);
    this.hemiLight.color.copy(this._hemiSkyCol);
    this.hemiLight.groundColor.copy(this._hemiGndCol);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, t) * ambientScale;

    this._cloudMat.color.copy(this._cloudCol);
    this._cloudMat.emissive.copy(this._cloudEmCol);
    this._cloudMat.opacity = isDay ? 0.92 : 0.68;

    this._sunHalo.position.copy(this._sunPos);
    this._haloMat.color.copy(this._sunCol);

    const rayFactor = THREE.MathUtils.lerp(a.ray, b.ray, t) * this.godrayAmount;
    this._haloMat.opacity = Math.min(0.9, rayFactor * 0.82 + (isDay ? 0.12 : 0.04));
    this._rayMat.color.copy(this._sunCol);
    this._rayMat.opacity = rayFactor * (0.1 + this.hazeAmount * 0.14);

    const showBeams = this._rayMat.opacity > 0.015;
    for (const mesh of this._beams) {
      mesh.visible = showBeams;
      if (!showBeams) continue;
      const o = mesh.userData.offset;
      mesh.position.copy(this._sunPos);
      mesh.scale.set(o.s, 1.0, o.s);
      this._targetPos.set(o.x, 0, o.z);
      this._rayDir.subVectors(this._targetPos, this._sunPos).normalize();
      mesh.quaternion.setFromUnitVectors(this._negY, this._rayDir);
    }
  }

  update(dt) {
    this._timeAcc += dt;
    this._updateCloudTransforms(dt);
    if (this.autoCycle) {
      this.hour = (this.hour + dt * this.cycleSpeed) % 24;
      this._applyLighting();
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this._beamGeo.dispose(); this._rayMat.dispose(); this._rayTex.dispose();
    this._haloMat.dispose(); this._haloTex.dispose();
    this._cloudGeo.dispose(); this._cloudMat.dispose();
  }
}
