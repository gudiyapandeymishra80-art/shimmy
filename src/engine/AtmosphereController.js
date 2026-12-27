import * as THREE from 'three';

const SKY_KEYS = [
  { h: 0,    bg: 0x050a18, fog: 0x0a1428, sun: 0x8fb4ff, rim: 0x3b82f6, hemiSky: 0x263a66, hemiGnd: 0x0a0f1d, ray: 0.22, sunI: 0.72, hemiI: 0.56, hazeBase: 0.0017, cloud: 0x3b485e, cloudEm: 0x101827, moonOp: 1.0, sunOp: 0.0 },
  { h: 5,    bg: 0x0f1c38, fog: 0x1c2b4a, sun: 0x99b8ff, rim: 0x60a5fa, hemiSky: 0x364f80, hemiGnd: 0x141a29, ray: 0.28, sunI: 0.92, hemiI: 0.60, hazeBase: 0.0019, cloud: 0x3b4c6b, cloudEm: 0x121d36, moonOp: 0.75, sunOp: 0.2 },
  { h: 6.5,  bg: 0xe89061, fog: 0xf4b384, sun: 0xffb978, rim: 0xfb923c, hemiSky: 0xffcfa3, hemiGnd: 0x3c2e34, ray: 0.95, sunI: 1.8,  hemiI: 0.40, hazeBase: 0.0021, cloud: 0xffead4, cloudEm: 0xf59e6b, moonOp: 0.0, sunOp: 1.0 },
  { h: 9,    bg: 0x9aa6b2, fog: 0xc3ccd4, sun: 0xfff4e0, rim: 0x9fb2c4, hemiSky: 0xd0d8e0, hemiGnd: 0x2f3b28, ray: 0.48, sunI: 1.7, hemiI: 0.46, hazeBase: 0.0022, cloud: 0xe8edf2, cloudEm: 0xd5dce3, moonOp: 0.0, sunOp: 0.85 },
  { h: 12,   bg: 0x8fa0b0, fog: 0xbec8d1, sun: 0xfffaf0, rim: 0xb0c0cf, hemiSky: 0xd5dde6, hemiGnd: 0x33402c, ray: 0.42, sunI: 1.85, hemiI: 0.48, hazeBase: 0.0020, cloud: 0xf0f4f8, cloudEm: 0xdbe2e8, moonOp: 0.0, sunOp: 0.85 },
  { h: 16,   bg: 0x969fa8, fog: 0xc4cbd1, sun: 0xffe7c8, rim: 0xd9c2a3, hemiSky: 0xd2d8de, hemiGnd: 0x353c2c, ray: 0.65, sunI: 1.65, hemiI: 0.44, hazeBase: 0.0023, cloud: 0xeae6e0, cloudEm: 0xd9d2c7, moonOp: 0.0, sunOp: 0.92 },
  { h: 18,   bg: 0x8f3f38, fog: 0xc97458, sun: 0xffa45b, rim: 0xf97316, hemiSky: 0xd98b78, hemiGnd: 0x1a1626, ray: 1.0,  sunI: 1.65, hemiI: 0.32, hazeBase: 0.0020, cloud: 0xffd6b8, cloudEm: 0xea6d44, moonOp: 0.15, sunOp: 1.0 },
  { h: 19.5, bg: 0x262148, fog: 0x3a2f5e, sun: 0xff816b, rim: 0x818cf8, hemiSky: 0x5c4c8a, hemiGnd: 0x161423, ray: 0.36, sunI: 1.15, hemiI: 0.54, hazeBase: 0.0018, cloud: 0x7b638f, cloudEm: 0x2e2144, moonOp: 0.72, sunOp: 0.25 },
  { h: 21.5, bg: 0x050a14, fog: 0x111a2b, sun: 0xdbeafe, rim: 0x64748b, hemiSky: 0x334155, hemiGnd: 0x090e17, ray: 0.55, sunI: 0.96, hemiI: 0.38, hazeBase: 0.0017, cloud: 0x25334d, cloudEm: 0x0b1326, moonOp: 1.0, sunOp: 0.0 },
  { h: 24,   bg: 0x050a18, fog: 0x0a1428, sun: 0x8fb4ff, rim: 0x3b82f6, hemiSky: 0x263a66, hemiGnd: 0x0a0f1d, ray: 0.22, sunI: 0.72, hemiI: 0.56, hazeBase: 0.0017, cloud: 0x25334d, cloudEm: 0x0b1326, moonOp: 1.0, sunOp: 0.0 },
];

function createRayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const hGrad = ctx.createLinearGradient(0, 0, 96, 0);
  hGrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  hGrad.addColorStop(0.32, 'rgba(255,255,255,0.72)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1.0)');
  hGrad.addColorStop(0.68, 'rgba(255,255,255,0.72)');
  hGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0.0, 'rgba(255, 248, 224, 0.52)');
  vGrad.addColorStop(0.28, 'rgba(255, 232, 184, 0.28)');
  vGrad.addColorStop(0.7, 'rgba(255, 214, 152, 0.09)');
  vGrad.addColorStop(1.0, 'rgba(255, 200, 130, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 96, 256);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 96, 256);
  ctx.globalCompositeOperation = 'source-over';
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
  g.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  g.addColorStop(0.12, 'rgba(255, 246, 210, 0.92)');
  g.addColorStop(0.28, 'rgba(255, 216, 145, 0.45)');
  g.addColorStop(0.62, 'rgba(255, 185, 105, 0.12)');
  g.addColorStop(1.0, 'rgba(255, 170, 90, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createMoonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(118, 118, 16, 128, 128, 116);
  g.addColorStop(0.0, '#f8fafc');
  g.addColorStop(0.7, '#dbeafe');
  g.addColorStop(0.92, '#94a3b8');
  g.addColorStop(1.0, 'rgba(226,232,240,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.fill();
  const craters = [
    [98, 92, 26, 0.16], [148, 86, 18, 0.14], [156, 142, 28, 0.17],
    [104, 152, 20, 0.13], [128, 118, 12, 0.11], [82, 128, 14, 0.12],
    [172, 114, 10, 0.14], [132, 168, 15, 0.10],
  ];
  for (const [cx, cy, r, a] of craters) {
    ctx.fillStyle = `rgba(71, 85, 105, ${a})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class AtmosphereController {
  constructor(scene, renderer, options = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.hour = options.initialHour ?? 17.85;
    this.hazeAmount = options.haze ?? 0.88;
    this.godrayAmount = options.godrays ?? 0.88;
    this.contrast = options.contrast ?? 1.38;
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
      this.hemiLight = new THREE.HemisphereLight(0xaad6ff, 0x3b3f4a, 0.72);
      this.scene.add(this.hemiLight);
    }

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    this.rimLight.position.set(-140, 85, -160);
    this.group.add(this.rimLight);

    this.fog = new THREE.FogExp2(0xb7d4ec, 0.0014);
    this.scene.fog = this.fog;

    this._bgCol = new THREE.Color();
    this._fogCol = new THREE.Color();
    this._sunCol = new THREE.Color();
    this._rimCol = new THREE.Color();
    this._hemiSkyCol = new THREE.Color();
    this._hemiGndCol = new THREE.Color();
    this._cloudCol = new THREE.Color();
    this._cloudEmCol = new THREE.Color();
    this._tmpA = new THREE.Color();
    this._tmpB = new THREE.Color();
    this._negY = new THREE.Vector3(0, -1, 0);
    this._rayDir = new THREE.Vector3();
    this._sunPos = new THREE.Vector3();
    this._moonPos = new THREE.Vector3();
    this._targetPos = new THREE.Vector3();
    this._dummy = new THREE.Object3D();

    this._haloTex = createHaloTexture();
    this._haloMat = new THREE.SpriteMaterial({
      map: this._haloTex, color: 0xffe6b3, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this._sunHalo = new THREE.Sprite(this._haloMat);
    this._sunHalo.scale.set(240, 240, 1);
    this.group.add(this._sunHalo);

    this._sunCoreMat = new THREE.SpriteMaterial({
      map: this._haloTex, color: 0xffffff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    this._sunCore = new THREE.Sprite(this._sunCoreMat);
    this._sunCore.scale.set(68, 68, 1);
    this.group.add(this._sunCore);

    this._moonTex = createMoonTexture();
    this._moonMat = new THREE.SpriteMaterial({
      map: this._moonTex, color: 0xf1f5f9, transparent: true,
      premultipliedAlpha: false, depthWrite: false, fog: false,
    });
    this._moonSprite = new THREE.Sprite(this._moonMat);
    this._moonSprite.scale.set(64, 64, 1);
    this.group.add(this._moonSprite);

    this._moonHaloMat = new THREE.SpriteMaterial({
      map: this._haloTex, color: 0x7aa2f7, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.45,
    });
    this._moonHalo = new THREE.Sprite(this._moonHaloMat);
    this._moonHalo.scale.set(190, 190, 1);
    this.group.add(this._moonHalo);

    this._rayTex = createRayTexture();
    this._rayMat = new THREE.MeshBasicMaterial({
      map: this._rayTex, color: 0xffd79e, transparent: true, opacity: 0.56,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false,
    });
    this._beamGeo = new THREE.PlaneGeometry(58, 430);
    this._beamGeo.translate(0, -215, 0);
    this._beams = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(this._beamGeo, this._rayMat);
      m.renderOrder = 3;
      this._beams.push(m);
      this.group.add(m);
    }

    this._cloudData = [];
    this._cloudMesh = null;
    this._cloudGeo = null;
    this._cloudMat = null;
    this._initClouds();
    this._timeAcc = 0;
    this._applyLighting();
  }

  _initClouds() {
    const clusterCount = 26;
    const puffsPerCluster = 5;
    const total = clusterCount * puffsPerCluster;
    this._cloudGeo = new THREE.SphereGeometry(1, 14, 10);
    this._cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0x1e293b, emissiveIntensity: 0.25,
      roughness: 1.0, metalness: 0.0, transparent: true, opacity: 0.56,
      depthWrite: false, fog: false,
    });
    this._cloudMesh = new THREE.InstancedMesh(this._cloudGeo, this._cloudMat, total);
    this._cloudMesh.frustumCulled = false;
    this._cloudMesh.renderOrder = 1;
    this.group.add(this._cloudMesh);

    const rand = (seed) => {
      const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    };

    for (let c = 0; c < clusterCount; c++) {
      const angle = (c / clusterCount) * Math.PI * 2 + (rand(c * 3) - 0.5) * 0.22;
      const dist = 165 + rand(c * 5) * 290;
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist;
      const cy = 112 + rand(c * 7) * 58;
      const speed = 1.6 + rand(c * 11) * 2.4;
      for (let p = 0; p < puffsPerCluster; p++) {
        const idx = c * puffsPerCluster + p;
        const r = 13 + rand(idx * 13) * 14;
        this._cloudData.push({
          x: cx + (rand(idx * 17) - 0.5) * 54,
          y: cy + (rand(idx * 19) - 0.5) * 7,
          z: cz + (rand(idx * 23) - 0.5) * 32,
          sx: r * (2.3 + rand(idx * 29) * 0.9),
          sy: r * (0.28 + rand(idx * 31) * 0.16),
          sz: r * (1.2 + rand(idx * 37) * 0.55),
          speed,
        });
      }
    }
    this._updateCloudTransforms(0);
  }

  _updateCloudTransforms(dt) {
    if (!this._cloudMesh) return;
    const limit = 500;
    for (let i = 0; i < this._cloudData.length; i++) {
      const d = this._cloudData[i];
      d.x += d.speed * dt;
      if (d.x > limit) d.x -= limit * 2;
      this._dummy.position.set(d.x, d.y, d.z);
      this._dummy.rotation.set(0, 0, 0);
      this._dummy.scale.set(d.sx, d.sy, d.sz);
      this._dummy.updateMatrix();
      this._cloudMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this._cloudMesh.instanceMatrix.needsUpdate = true;
  }

  setTimeOfDay(hour) { this.hour = ((hour % 24) + 24) % 24; this._applyLighting(); }
  setHaze(v) { this.hazeAmount = THREE.MathUtils.clamp(v, 0, 1); this._applyLighting(); }
  setGodrays(v) { this.godrayAmount = THREE.MathUtils.clamp(v, 0, 1); this._applyLighting(); }
  setContrast(v) { this.contrast = THREE.MathUtils.clamp(v, 0.75, 1.75); if (this.renderer) this.renderer.toneMappingExposure = this.contrast; }
  setAutoCycle(enabled) { this.autoCycle = Boolean(enabled); }

  _sampleKey(h) {
    let a = SKY_KEYS[0];
    let b = SKY_KEYS[SKY_KEYS.length - 1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) {
      if (h >= SKY_KEYS[i].h && h <= SKY_KEYS[i + 1].h) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
    }
    const span = Math.max(0.0001, b.h - a.h);
    return { a, b, t: THREE.MathUtils.clamp((h - a.h) / span, 0, 1) };
  }

  _lerpCol(out, hexA, hexB, t) {
    this._tmpA.setHex(hexA);
    this._tmpB.setHex(hexB);
    return out.copy(this._tmpA).lerp(this._tmpB, t);
  }

  _applyLighting() {
    const { a, b, t } = this._sampleKey(this.hour);
    this._lerpCol(this._bgCol, a.bg, b.bg, t);
    this._lerpCol(this._fogCol, a.fog, b.fog, t);
    this._lerpCol(this._sunCol, a.sun, b.sun, t);
    this._lerpCol(this._rimCol, a.rim, b.rim, t);
    this._lerpCol(this._hemiSkyCol, a.hemiSky, b.hemiSky, t);
    this._lerpCol(this._hemiGndCol, a.hemiGnd, b.hemiGnd, t);
    this._lerpCol(this._cloudCol, a.cloud, b.cloud, t);
    this._lerpCol(this._cloudEmCol, a.cloudEm, b.cloudEm, t);

    if (this.scene.background && this.scene.background.isColor) this.scene.background.copy(this._bgCol); else this.scene.background = this._bgCol;
    this.fog.color.copy(this._fogCol);
    this.fog.density = THREE.MathUtils.lerp(a.hazeBase, b.hazeBase, t) * (0.48 + this.hazeAmount * 2.25);

    const sunAngle = ((this.hour - 6) / 12) * Math.PI;
    const isDay = this.hour >= 5.5 && this.hour <= 19.2;
    const radius = 360;
    const elev = Math.max(0.08, Math.sin(sunAngle));
    this._sunPos.set(Math.cos(sunAngle) * radius, Math.max(28, elev * radius * 0.78), -195);

    const moonAngle = sunAngle + Math.PI;
    const moonElev = Math.max(0.18, Math.sin(moonAngle));
    this._moonPos.set(Math.cos(moonAngle) * radius * 0.92, Math.max(76, moonElev * radius * 0.72), -210);

    const activePos = isDay ? this._sunPos : this._moonPos;
    this.dirLight.position.copy(activePos);
    this.dirLight.color.copy(this._sunCol);
    this.dirLight.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, t);

    this.rimLight.position.set(-activePos.x * 0.7, 90, -activePos.z * 0.5 + 140);
    this.rimLight.color.copy(this._rimCol);
    this.rimLight.intensity = isDay ? 0.78 : 0.92;

    this.hemiLight.color.copy(this._hemiSkyCol);
    this.hemiLight.groundColor.copy(this._hemiGndCol);
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, t);

    const sunOp = THREE.MathUtils.lerp(a.sunOp, b.sunOp, t);
    const moonOp = THREE.MathUtils.lerp(a.moonOp, b.moonOp, t);

    this._sunHalo.position.copy(this._sunPos);
    this._sunCore.position.copy(this._sunPos);
    this._haloMat.color.copy(this._sunCol);
    this._haloMat.opacity = Math.min(1.0, sunOp * (0.76 + this.godrayAmount * 0.34));
    this._sunCoreMat.opacity = sunOp * 0.96;
    this._sunHalo.visible = isDay && sunOp > 0.04;
    this._sunCore.visible = isDay && sunOp > 0.04;

    this._moonSprite.position.copy(this._moonPos);
    this._moonHalo.position.copy(this._moonPos);
    this._moonMat.opacity = moonOp;
    this._moonHaloMat.opacity = moonOp * 0.42;
    this._moonSprite.visible = !isDay && moonOp > 0.04;
    this._moonHalo.visible = !isDay && moonOp > 0.04;

    const rayKey = THREE.MathUtils.lerp(a.ray, b.ray, t);
    const rayOpacity = rayKey * this.godrayAmount * (isDay ? 0.56 : 0.28);
    this._rayMat.color.copy(isDay ? this._sunCol : this._rimCol);
    this._rayMat.opacity = rayOpacity;

    const showBeams = rayOpacity > 0.015;
    for (let i = 0; i < this._beams.length; i++) {
      const m = this._beams[i];
      m.visible = showBeams;
      if (!showBeams) continue;
      this._targetPos.set((i - 4) * 32, 0, ((i % 3) - 1) * 44);
      this._rayDir.subVectors(this._targetPos, activePos).normalize();
      m.position.copy(activePos);
      m.quaternion.setFromUnitVectors(this._negY, this._rayDir);
      m.scale.set(0.8 + (i % 3) * 0.32, 1.0, 1.0);
    }

    if (this._cloudMat) {
      this._cloudMat.color.copy(this._cloudCol);
      this._cloudMat.emissive.copy(this._cloudEmCol);
      this._cloudMat.emissiveIntensity = isDay ? 0.28 : 0.14;
      this._cloudMat.opacity = isDay ? 0.56 : 0.28;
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
    this._beamGeo.dispose();
    this._rayMat.dispose();
    this._rayTex.dispose();
    this._haloMat.dispose();
    this._sunCoreMat.dispose();
    this._haloTex.dispose();
    this._moonMat.dispose();
    this._moonHaloMat.dispose();
    this._moonTex.dispose();
    this._cloudGeo.dispose();
    this._cloudMat.dispose();
  }
}
