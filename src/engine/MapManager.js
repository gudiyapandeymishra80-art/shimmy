import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const MAP_PRESETS = [
  { id: 'downtown', name: 'Downtown Metropolis', badge: 'NIGHT', accent: '#38bdf8', skyColor: 0x091326, fogColor: 0x0f1c33, fogDensity: 0.0042, ambientIntensity: 0.55, hemiSky: 0x3b82f6, hemiGround: 0x1e293b, hemiIntensity: 0.65, sunColor: 0xbfd9ff, sunIntensity: 1.05, isNight: true },
  { id: 'harbor', name: 'Industrial Harbor', badge: 'DUSK', accent: '#ef4444', skyColor: 0x1e293b, fogColor: 0x2c3e55, fogDensity: 0.0044, ambientIntensity: 0.6, hemiSky: 0xf97316, hemiGround: 0x1f2937, hemiIntensity: 0.6, sunColor: 0xffd199, sunIntensity: 1.25, isNight: true },
  { id: 'coastal', name: 'Coastal Resort', badge: 'ACTIVE', accent: '#06b6d4', skyColor: 0x38bdf8, fogColor: 0xbae6fd, fogDensity: 0.0038, ambientIntensity: 0.85, hemiSky: 0xe0f2fe, hemiGround: 0xfde68a, hemiIntensity: 0.75, sunColor: 0xffffff, sunIntensity: 1.6, isNight: false },
  { id: 'cyberpunk', name: 'Cyberpunk Neon', badge: 'NEON', accent: '#e879f9', skyColor: 0x0a0418, fogColor: 0x190b33, fogDensity: 0.0046, ambientIntensity: 0.5, hemiSky: 0xc026d3, hemiGround: 0x0f172a, hemiIntensity: 0.7, sunColor: 0xe879f9, sunIntensity: 0.95, isNight: true },
  { id: 'desert', name: 'Desert Military Base', badge: 'GOLDEN', accent: '#f59e0b', skyColor: 0xd99b52, fogColor: 0xe6be8a, fogDensity: 0.0038, ambientIntensity: 0.8, hemiSky: 0xffedd5, hemiGround: 0xb45309, hemiIntensity: 0.65, sunColor: 0xfff7ed, sunIntensity: 1.55, isNight: false },
  { id: 'alpine', name: 'Alpine Dam & Plant', badge: 'TWILIGHT', accent: '#60a5fa', skyColor: 0x334155, fogColor: 0x64748b, fogDensity: 0.0042, ambientIntensity: 0.68, hemiSky: 0x93c5fd, hemiGround: 0x334155, hemiIntensity: 0.65, sunColor: 0xe0f2fe, sunIntensity: 1.35, isNight: true },
];

// Scale factor converts blueprint (-48..+48) coordinates cleanly to spacious 3D world space
const S = 1.9;

function seededRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class MapManager {
  constructor(scene, physicsWorld) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.mapGroup = new THREE.Group();
    this.vehicleGroup = new THREE.Group();
    this.skyGroup = new THREE.Group();
    this.scene.add(this.mapGroup);
    this.scene.add(this.vehicleGroup);
    this.scene.add(this.skyGroup);

    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.disposableTextures = [];
    this.vehicles = [];
    this.policeBars = [];
    this.bridgeZones = [];
    this.oceanGeo = null;
    this.currentMapId = null;
    this._currentIsNight = false;
    this._idCounter = 0;
    this._lampPoolTex = null;
    this._containerTexCache = new Map();
    this._blinkTime = 0;
    this._sharedVehicleAssets = null;
    this._helipadTex = null;
    this._asphaltTex = null;
    this._hazardTex = null;
  }

  _nextId(p) { this._idCounter += 1; return `${p}_${this._idCounter}`; }
  _trackGeo(g) { this.disposableGeometries.push(g); return g; }
  _trackMat(m) { this.disposableMaterials.push(m); return m; }
  _trackTex(t) { this.disposableTextures.push(t); return t; }

  _buildSky(preset) {
    while (this.skyGroup.children.length > 0) this.skyGroup.remove(this.skyGroup.children[0]);
    if (preset.isNight) {
      const count = 600;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.46;
        const r = 420;
        positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
        positions[i * 3 + 1] = Math.cos(phi) * r + 40;
        positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      }
      const sGeo = this._trackGeo(new THREE.BufferGeometry());
      sGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const sMat = this._trackMat(new THREE.PointsMaterial({ color: 0xe2e8f0, size: 2.2, sizeAttenuation: true, fog: false }));
      this.skyGroup.add(new THREE.Points(sGeo, sMat));

      const moon = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(18, 20, 20)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3, fog: false })));
      moon.position.set(-160, 175, -260);
      const halo = new THREE.Mesh(this._trackGeo(new THREE.CircleGeometry(34, 24)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xbfd9ff, transparent: true, opacity: 0.18, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })));
      halo.position.copy(moon.position);
      halo.lookAt(0, 0, 0);
      this.skyGroup.add(moon, halo);
    } else {
      const sun = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(22, 20, 20)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfffbeb, fog: false })));
      sun.position.set(150, 195, -250);
      const corona = new THREE.Mesh(this._trackGeo(new THREE.CircleGeometry(46, 24)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.28, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })));
      corona.position.copy(sun.position);
      corona.lookAt(0, 0, 0);
      this.skyGroup.add(sun, corona);
    }
  }

  _getAsphaltTexture(baseHex = '#1e293b') {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    const rand = seededRand(baseHex.length * 9187 + baseHex.charCodeAt(1) * 31);
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = rand() > 0.5 ? 255 : 0;
      const a = 0.03 + rand() * 0.055;
      ctx.fillStyle = `rgba(${v},${v},${v},${a})`;
      ctx.fillRect(x, y, rand() * 2 + 1, rand() * 2 + 1);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(size * 0.22, 0, size * 0.14, size);
    ctx.fillRect(size * 0.64, 0, size * 0.14, size);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 1);
    return tex;
  }

  _getHelipadTexture() {
    if (this._helipadTex) return this._helipadTex;
    const s = 128;
    const c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, s - 8, s - 8);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(42, 34, 10, 60);
    ctx.fillRect(76, 34, 10, 60);
    ctx.fillRect(42, 59, 44, 10);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    this._helipadTex = tex;
    return tex;
  }

  _getHazardStripeTexture() {
    if (this._hazardTex) return this._hazardTex;
    const s = 128;
    const c = document.createElement('canvas');
    c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 44, s, 40);
    ctx.fillStyle = '#ef4444';
    for (let x = -s; x < s * 2; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x + 14, 44);
      ctx.lineTo(x + 2, 84);
      ctx.lineTo(x - 12, 84);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 18, s, 3);
    ctx.fillRect(0, 106, s, 3);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    this._hazardTex = tex;
    return tex;
  }

  _getLampPoolTexture() {
    if (this._lampPoolTex) return this._lampPoolTex;
    const s = 128;
    const c = document.createElement('canvas'); c.width = s; c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    g.addColorStop(0.0, 'rgba(255, 250, 220, 0.55)');
    g.addColorStop(0.45, 'rgba(255, 230, 150, 0.18)');
    g.addColorStop(1.0, 'rgba(255, 220, 120, 0.0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    this._lampPoolTex = tex;
    return tex;
  }

  _getContainerTexture(hexColor = '#0284c7') {
    if (this._containerTexCache.has(hexColor)) return this._containerTexCache.get(hexColor);
    const w = 256, h = 128;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = hexColor; ctx.fillRect(0, 0, w, h);
    for (let x = 8; x < w - 8; x += 12) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 8, 4, h - 16);
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(x + 4, 8, 2, h - 16);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, w, 9); ctx.fillRect(0, h - 9, w, 9);
    ctx.fillRect(0, 0, 9, h); ctx.fillRect(w - 9, 0, 9, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(28, 34, 42, 12); ctx.fillRect(28, 52, 24, 6);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    this._containerTexCache.set(hexColor, tex);
    return tex;
  }

  _getGrassTexture() {
    if (this._grassTex) return this._grassTex;
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    const rand = seededRand(4219);
    ctx.fillStyle = '#2d521a'; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 42; i++) {
      const x = rand() * 512, y = rand() * 512, r = 36 + rand() * 88;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      const col = rand() > 0.45 ? 'rgba(72,118,36,0.28)' : 'rgba(22,46,12,0.30)';
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 2400; i++) {
      const x = rand() * 512, y = rand() * 512;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(110,158,58,0.16)' : 'rgba(16,34,10,0.18)';
      ctx.fillRect(x, y, 2, 4);
    }
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    this._grassTex = tex;
    return tex;
  }

  _createFacadeMaterial(baseColor, winColors, isNight, cols = 6, rows = 8, accentStrip = null) {
    const w = 1024, h = 1024;
    const rand = seededRand(baseColor.charCodeAt(1) * 997 + cols * 71 + rows * 37 + (isNight ? 5 : 13));
    const cBase = document.createElement('canvas'); cBase.width = w; cBase.height = h;
    const bCtx = cBase.getContext('2d');
    const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
    const eCtx = cEm.getContext('2d');
    const cRough = document.createElement('canvas'); cRough.width = w; cRough.height = h;
    const rCtx = cRough.getContext('2d');

    bCtx.fillStyle = baseColor; bCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = '#dcdcdc'; rCtx.fillRect(0, 0, w, h);

    const wallGrad = bCtx.createLinearGradient(0, 0, 0, h);
    wallGrad.addColorStop(0.0, 'rgba(255,255,255,0.10)');
    wallGrad.addColorStop(0.7, 'rgba(0,0,0,0.0)');
    wallGrad.addColorStop(1.0, 'rgba(0,0,0,0.34)');
    bCtx.fillStyle = wallGrad; bCtx.fillRect(0, 0, w, h);

    for (let i = 0; i < 1800; i++) {
      const gx = rand() * w, gy = rand() * h;
      const v = rand() > 0.5 ? 255 : 0;
      bCtx.fillStyle = `rgba(${v},${v},${v},${0.02 + rand() * 0.035})`;
      bCtx.fillRect(gx, gy, 3, 3);
    }

    const cellW = w / cols, cellH = h / rows;
    for (let r = 0; r < rows; r++) {
      const ry = r * cellH;
      bCtx.fillStyle = 'rgba(0,0,0,0.32)'; bCtx.fillRect(0, ry, w, 7);
      bCtx.fillStyle = 'rgba(255,255,255,0.11)'; bCtx.fillRect(0, ry + 7, w, 3);
      bCtx.fillStyle = 'rgba(0,0,0,0.16)'; bCtx.fillRect(0, ry + cellH - 5, w, 5);
    }
    for (let c = 0; c <= cols; c++) {
      const cx = c * cellW;
      bCtx.fillStyle = 'rgba(255,255,255,0.08)'; bCtx.fillRect(cx - 4, 0, 4, h);
      bCtx.fillStyle = 'rgba(0,0,0,0.28)'; bCtx.fillRect(cx, 0, 5, h);
    }

    for (let r = 0; r < rows; r++) {
      const floorLitBias = rand() > 0.58;
      for (let c = 0; c < cols; c++) {
        const padX = Math.max(6, Math.round(cellW * 0.13));
        const padY = Math.max(8, Math.round(cellH * 0.17));
        const px = Math.round(c * cellW + padX);
        const py = Math.round(r * cellH + padY);
        const pw = Math.round(cellW - padX * 2);
        const ph = Math.round(cellH - padY * 2);

        bCtx.fillStyle = 'rgba(0,0,0,0.55)'; bCtx.fillRect(px - 3, py - 4, pw + 6, ph + 7);
        bCtx.fillStyle = 'rgba(255,255,255,0.24)'; bCtx.fillRect(px - 4, py + ph + 1, pw + 8, 5);

        const lit = rand() < (isNight ? (floorLitBias ? 0.54 : 0.24) : 0.0);
        if (lit) {
          const wCol = winColors[Math.floor(rand() * winColors.length)];
          const iGrad = bCtx.createLinearGradient(px, py, px, py + ph);
          iGrad.addColorStop(0.0, wCol); iGrad.addColorStop(0.65, wCol); iGrad.addColorStop(1.0, 'rgba(15,23,42,0.72)');
          bCtx.fillStyle = iGrad; bCtx.fillRect(px, py, pw, ph);

          const eGrad = eCtx.createLinearGradient(px, py, px, py + ph);
          eGrad.addColorStop(0.0, wCol); eGrad.addColorStop(0.75, wCol); eGrad.addColorStop(1.0, '#1e293b');
          eCtx.fillStyle = eGrad; eCtx.fillRect(px + 2, py + 2, pw - 4, ph - 4);

          if (rand() < 0.45) {
            const blindsH = Math.round(ph * (0.28 + rand() * 0.34));
            bCtx.fillStyle = 'rgba(15,23,42,0.45)'; eCtx.fillStyle = '#090d16';
            for (let by = py; by < py + blindsH; by += 6) {
              bCtx.fillRect(px, by, pw, 2); eCtx.fillRect(px, by, pw, 2);
            }
          }
        } else {
          const gGrad = bCtx.createLinearGradient(px, py, px, py + ph);
          if (isNight) {
            gGrad.addColorStop(0.0, '#1c2c46'); gGrad.addColorStop(0.55, '#0f1829'); gGrad.addColorStop(1.0, '#070b14');
          } else {
            gGrad.addColorStop(0.0, '#7cb4e8'); gGrad.addColorStop(0.45, '#3b6a96'); gGrad.addColorStop(1.0, '#1b3654');
          }
          bCtx.fillStyle = gGrad; bCtx.fillRect(px, py, pw, ph);
          bCtx.fillStyle = isNight ? 'rgba(148,184,235,0.08)' : 'rgba(255,255,255,0.22)';
          bCtx.beginPath();
          bCtx.moveTo(px + pw * 0.15, py); bCtx.lineTo(px + pw * 0.48, py);
          bCtx.lineTo(px + pw * 0.12, py + ph); bCtx.lineTo(px, py + ph);
          bCtx.closePath(); bCtx.fill();
        }

        bCtx.fillStyle = 'rgba(0,0,0,0.42)'; bCtx.fillRect(px, py, pw, 6); bCtx.fillRect(px, py, 4, ph);
        bCtx.fillStyle = 'rgba(10,15,28,0.65)'; bCtx.fillRect(px + Math.round(pw * 0.5) - 1, py, 3, ph);
        eCtx.fillStyle = '#000000'; eCtx.fillRect(px + Math.round(pw * 0.5) - 1, py, 3, ph);
        rCtx.fillStyle = '#1f1f1f'; rCtx.fillRect(px, py, pw, ph);
      }
    }

    if (accentStrip) {
      bCtx.fillStyle = accentStrip; bCtx.fillRect(0, 0, w, 12);
      if (isNight) { eCtx.fillStyle = accentStrip; eCtx.fillRect(0, 0, w, 12); }
    }

    const baseTex = this._trackTex(new THREE.CanvasTexture(cBase)); baseTex.colorSpace = THREE.SRGBColorSpace; baseTex.anisotropy = 4;
    const emTex = this._trackTex(new THREE.CanvasTexture(cEm)); emTex.colorSpace = THREE.SRGBColorSpace; emTex.anisotropy = 4;
    const roughTex = this._trackTex(new THREE.CanvasTexture(cRough));
    return this._trackMat(new THREE.MeshStandardMaterial({
      map: baseTex, emissiveMap: emTex,
      emissive: isNight ? 0xffffff : 0x000000, emissiveIntensity: isNight ? 0.58 : 0.0,
      roughnessMap: roughTex, roughness: 1.0, metalness: isNight ? 0.28 : 0.42,
    }));
  }

  _addStatic(geo, mat, x, y, z, rx = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    m.receiveShadow = true;
    this.mapGroup.add(m);
    return m;
  }

  _addFlowerCluster(x, z, colors = [0xf43f5e, 0xfacc15, 0xc084fc], count = 6, radius = 4.2, emissive = false) {
    const stemMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 }));
    const stemGeo = this._trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 1.0, 6));
    const bloomGeo = this._trackGeo(new THREE.DodecahedronGeometry(0.65, 0));
    const mats = colors.map((c) => this._trackMat(emissive ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })));

    const grass = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(radius, radius + 0.3, 0.35, 16)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9 })));
    grass.position.set(x, 0.17, z);
    this.mapGroup.add(grass);

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = radius * (0.3 + Math.random() * 0.55);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const stem = new THREE.Mesh(stemGeo, stemMat); stem.position.set(px, 0.75, pz);
      const bloom = new THREE.Mesh(bloomGeo, mats[i % mats.length]); bloom.position.set(px, 1.35, pz);
      this.mapGroup.add(stem, bloom);
    }
  }

  _addTree(x, z, kind = 'park') {
    const trunkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }));
    const leafCol = kind === 'pine' ? 0x14532d : (kind === 'holo' ? 0x22d3ee : (kind === 'palm' ? 0x22c55e : 0x16a34a));
    const leafMat = this._trackMat(kind === 'holo' ? new THREE.MeshBasicMaterial({ color: leafCol }) : new THREE.MeshStandardMaterial({ color: leafCol, roughness: 0.75 }));
    const trunk = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.42, 0.55, kind === 'palm' ? 7 : 4.2, 6)), trunkMat);
    trunk.position.set(x, kind === 'palm' ? 3.5 : 2.1, z);
    const crown = new THREE.Mesh(
      kind === 'pine' ? this._trackGeo(new THREE.ConeGeometry(2.8, 7.5, 8)) : this._trackGeo(new THREE.DodecahedronGeometry(kind === 'palm' ? 2.8 : 2.5, 0)),
      leafMat
    );
    crown.position.set(x, kind === 'palm' ? 7.4 : (kind === 'pine' ? 6.6 : 5.0), z);
    this.mapGroup.add(trunk, crown);
  }

  _addStreetLamps(coords, colorHex = 0xfde68a) {
    const poleGeo = this._trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 6.5, 6));
    const poleMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 }));
    const bulbGeo = this._trackGeo(new THREE.SphereGeometry(0.45, 8, 8));
    const bulbMat = this._trackMat(new THREE.MeshBasicMaterial({ color: colorHex }));
    const poolGeo = this._trackGeo(new THREE.CircleGeometry(6.2, 16)); poolGeo.rotateX(-Math.PI / 2);
    const poolMat = this._trackMat(new THREE.MeshBasicMaterial({ map: this._getLampPoolTexture(), color: colorHex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));

    for (let i = 0; i < coords.length; i++) {
      const [x, z] = coords[i];
      const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, 3.25, z);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(x, 6.6, z);
      const pool = new THREE.Mesh(poolGeo, poolMat); pool.position.set(x, 0.14, z);
      this.mapGroup.add(pole, bulb, pool);
    }
  }

  _addRoadGrid(isNight, roadColor = 0x1f2937, stripeColor = 0xfacc15, lines = [-32 * S, -16 * S, 16 * S, 32 * S]) {
    const hex = '#' + roadColor.toString(16).padStart(6, '0');
    const asphaltTex = this._getAsphaltTexture(hex);
    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.86, metalness: 0.08 }));
    const swMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 }));
    const curbMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82 }));
    const stripeMat = this._trackMat(new THREE.MeshBasicMaterial({ color: stripeColor }));

    const rH = this._trackGeo(new THREE.BoxGeometry(1400, 0.08, 10));
    const rV = this._trackGeo(new THREE.BoxGeometry(10, 0.08, 1400));
    const swH = this._trackGeo(new THREE.BoxGeometry(1400, 0.05, 13.8));
    const swV = this._trackGeo(new THREE.BoxGeometry(13.8, 0.05, 1400));
    const curbH = this._trackGeo(new THREE.BoxGeometry(1400, 0.12, 0.45));
    const dashH = this._trackGeo(new THREE.BoxGeometry(4, 0.1, 0.35));
    const dashV = this._trackGeo(new THREE.BoxGeometry(0.35, 0.1, 4));
    const xwalkMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.78 }));
    const xBar = this._trackGeo(new THREE.BoxGeometry(1.1, 0.1, 3.2));

    lines.forEach((p) => {
      this._addStatic(swH, swMat, 0, 0.02, p);
      this._addStatic(swV, swMat, p, 0.02, 0);
      this._addStatic(curbH, curbMat, 0, 0.08, p + 5.1);
      this._addStatic(curbH, curbMat, 0, 0.08, p - 5.1);
      this._addStatic(rH, roadMat, 0, 0.05, p);
      this._addStatic(rV, roadMat, p, 0.05, 0);
      for (let i = -240; i <= 240; i += 14) {
        if (lines.some((ln) => Math.abs(i - ln) < 7)) continue;
        this._addStatic(dashH, stripeMat, i, 0.06, p);
        this._addStatic(dashV, stripeMat, p, 0.06, i);
      }
    });

    lines.forEach((lx) => {
      lines.forEach((lz) => {
        if (Math.abs(lx) > 90 || Math.abs(lz) > 90) return;
        for (let k = -3; k <= 3; k += 2) {
          this._addStatic(xBar, xwalkMat, lx + k, 0.065, lz + 6.4);
          this._addStatic(xBar, xwalkMat, lx + k, 0.065, lz - 6.4);
        }
      });
    });

    if (isNight) {
      const lamps = [];
      for (let i = -72; i <= 72; i += 36) {
        lamps.push([i, -16 * S - 7], [i, 16 * S + 7]);
      }
      this._addStreetLamps(lamps, this.currentMapId === 'cyberpunk' ? 0xe879f9 : 0xfde68a);
    }
  }

  _addBox(cfg) {
    const group = new THREE.Group();
    const mainMesh = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d)), cfg.material);
    mainMesh.castShadow = true; mainMesh.receiveShadow = true;
    group.add(mainMesh);

    const trimMat = cfg.corniceMat || this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.52, roughness: 0.42 }));

    if (cfg.isBase) {
      const plinth = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 0.9, 1.35, cfg.d + 0.9)), trimMat);
      plinth.position.y = -cfg.h * 0.5 + 0.675;
      group.add(plinth);
      const canopy = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w * 0.52, 0.32, 1.85)), trimMat);
      canopy.position.set(0, -cfg.h * 0.5 + 2.6, cfg.d * 0.5 + 0.85);
      group.add(canopy);
    }

    if (cfg.pilasters) {
      const pGeo = this._trackGeo(new THREE.BoxGeometry(0.68, cfg.h, 0.68));
      const hx = cfg.w * 0.5 - 0.14, hz = cfg.d * 0.5 - 0.14;
      [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].forEach(([px, pz]) => {
        const pil = new THREE.Mesh(pGeo, trimMat);
        pil.position.set(px, 0, pz);
        group.add(pil);
      });
    }

    if (cfg.cornice) {
      const cm = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 0.85, 0.52, cfg.d + 0.85)), trimMat);
      cm.position.y = cfg.h * 0.5 - 0.16;
      group.add(cm);
      const par = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 0.45, 0.38, cfg.d + 0.45)), trimMat);
      par.position.y = cfg.h * 0.5 + 0.22;
      group.add(par);
    }

    if (cfg.crownColor) {
      const band = new THREE.Mesh(
        this._trackGeo(new THREE.BoxGeometry(cfg.w + 0.96, 0.28, cfg.d + 0.96)),
        this._trackMat(new THREE.MeshBasicMaterial({ color: cfg.crownColor }))
      );
      band.position.y = cfg.h * 0.5 - 0.55;
      group.add(band);
    }

    if (cfg.rooftop) {
      const phMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.58, metalness: 0.35 }));
      const roofTopY = cfg.h * 0.5 + 0.35;
      if (cfg.helipad) {
        const padSize = Math.min(cfg.w, cfg.d) * 0.68;
        const pad = new THREE.Mesh(
          this._trackGeo(new THREE.PlaneGeometry(padSize, padSize)),
          this._trackMat(new THREE.MeshStandardMaterial({ map: this._getHelipadTexture(), roughness: 0.72 }))
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = roofTopY + 0.08;
        group.add(pad);
        const beaconMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        const bGeo = this._trackGeo(new THREE.SphereGeometry(0.22, 6, 6));
        const bp = padSize * 0.48;
        [[-bp, -bp], [bp, -bp], [-bp, bp], [bp, bp]].forEach(([bx, bz]) => {
          const bk = new THREE.Mesh(bGeo, beaconMat);
          bk.position.set(bx, roofTopY + 0.22, bz);
          group.add(bk);
        });
      } else {
        const ph = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w * 0.44, 2.0, cfg.d * 0.44)), phMat);
        ph.position.set(-cfg.w * 0.08, roofTopY + 1.0, -cfg.d * 0.06);
        group.add(ph);
        const hvacMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.52, metalness: 0.45 }));
        const hvac = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w * 0.22, 0.9, cfg.d * 0.2)), hvacMat);
        hvac.position.set(cfg.w * 0.24, roofTopY + 0.45, cfg.d * 0.22);
        group.add(hvac);
      }
      if (cfg.waterTower) {
        const tankMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }));
        const legMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.4 }));
        const wx = cfg.w * 0.26, wz = -cfg.d * 0.24;
        const legs = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(1.1, 1.4, 2.2, 6)), legMat);
        legs.position.set(wx, roofTopY + 1.1, wz);
        const drum = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(1.45, 1.45, 2.4, 10)), tankMat);
        drum.position.set(wx, roofTopY + 3.2, wz);
        const cap = new THREE.Mesh(this._trackGeo(new THREE.ConeGeometry(1.65, 1.1, 10)), legMat);
        cap.position.set(wx, roofTopY + 4.95, wz);
        group.add(legs, drum, cap);
      }
      if (cfg.spire) {
        const sp = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.14, 0.34, 8.2, 8)), phMat);
        sp.position.y = roofTopY + 5.6;
        const collar = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.65, 0.8, 0.5, 8)), trimMat);
        collar.position.y = roofTopY + 2.2;
        const b = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.42, 8, 8)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
        b.position.y = roofTopY + 9.8;
        group.add(sp, collar, b);
      }
    }

    group.position.set(cfg.x, cfg.y, cfg.z);
    this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'blk');
    this.physicsWorld.registerStructure({
      id, mesh: mainMesh, type: cfg.type || 'building',
      size: { x: cfg.w, y: cfg.h, z: cfg.d },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 80, impulseThreshold: cfg.impulseThreshold ?? 42,
      debrisColors: cfg.debrisColors || [0x64748b, 0x94a3b8],
      debrisCount: cfg.debrisCount ?? 10,
      supportedBy: cfg.supportedBy ?? null,
      points: cfg.points ?? 140,
      explosive: Boolean(cfg.explosive),
      explosionRadius: cfg.explosionRadius ?? 22,
      explosionForce: cfg.explosionForce ?? 115,
      explosionDamage: cfg.explosionDamage ?? 160,
    });
    const reg = this.physicsWorld.structures.get(id);
    if (reg) reg.mesh = group;
    return id;
  }

  _addCyl(cfg) {
    const group = new THREE.Group();
    const rTop = cfg.rTop ?? cfg.r;
    const rBot = cfg.rBot ?? cfg.r;
    let mat = cfg.material;
    if (cfg.explosive && (cfg.type === 'tank' || cfg.type === 'silo')) {
      mat = this._trackMat(new THREE.MeshStandardMaterial({ map: this._getHazardStripeTexture(), metalness: 0.48, roughness: 0.34 }));
    }
    const mesh = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(rTop, rBot, cfg.h, cfg.seg ?? 20)), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);

    if (cfg.type === 'tank' || cfg.type === 'silo') {
      const ringMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 }));
      const cap = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(rTop * 0.99, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), mat);
      cap.position.y = cfg.h * 0.5 - 0.1;
      group.add(cap);
      [-0.3, 0.35].forEach((frac) => {
        const ring = new THREE.Mesh(this._trackGeo(new THREE.TorusGeometry(rBot * 1.01, 0.22, 6, 20)), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = cfg.h * frac;
        group.add(ring);
      });
    }

    group.position.set(cfg.x, cfg.y, cfg.z);
    this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'cyl');
    const rMax = Math.max(rTop, rBot);
    this.physicsWorld.registerStructure({
      id, mesh: group, type: cfg.type || 'tower', shapeType: 'cylinder', radius: rMax,
      size: { x: rMax * 2, y: cfg.h, z: rMax * 2 },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 65, impulseThreshold: cfg.impulseThreshold ?? 35,
      debrisColors: cfg.debrisColors || [0x94a3b8, 0x334155],
      debrisCount: cfg.debrisCount ?? 11,
      supportedBy: cfg.supportedBy ?? null,
      points: cfg.points ?? 200,
      explosive: Boolean(cfg.explosive),
      explosionRadius: cfg.explosionRadius ?? 24,
      explosionForce: cfg.explosionForce ?? 130,
      explosionDamage: cfg.explosionDamage ?? 185,
    });
    return id;
  }

  _addDome(cfg) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(cfg.r, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), cfg.material);
    mesh.castShadow = true;
    group.add(mesh);
    const rim = new THREE.Mesh(
      this._trackGeo(new THREE.TorusGeometry(cfg.r * 1.01, 0.28, 8, 22)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.68, roughness: 0.35 }))
    );
    rim.rotation.x = Math.PI / 2;
    group.add(rim);
    const finial = new THREE.Mesh(
      this._trackGeo(new THREE.CylinderGeometry(0.1, 0.28, 1.8, 8)),
      this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.8, roughness: 0.25 }))
    );
    finial.position.y = cfg.r + 0.8;
    group.add(finial);

    group.position.set(cfg.x, cfg.y, cfg.z);
    this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'dome');
    this.physicsWorld.registerStructure({
      id, mesh: group, type: cfg.type || 'dome', shapeType: 'cylinder', radius: cfg.r,
      size: { x: cfg.r * 2, y: cfg.r, z: cfg.r * 2 },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 65, impulseThreshold: 36,
      debrisColors: cfg.debrisColors || [0x38bdf8, 0xe2e8f0],
      debrisCount: 10, supportedBy: cfg.supportedBy ?? null, points: cfg.points ?? 220,
    });
    return id;
  }

  _addBridge(x, z, spanW, deckY, mat, cableColor = 0xfef08a, segments = 4) {
    const pierL = this._addBox({ prefix: 'brp', x: x - spanW * 0.5, y: deckY * 0.5, z, w: 3.8, h: deckY, d: 10, material: mat, type: 'bridge', hp: 85 });
    const pierR = this._addBox({ prefix: 'brp', x: x + spanW * 0.5, y: deckY * 0.5, z, w: 3.8, h: deckY, d: 10, material: mat, type: 'bridge', hp: 85 });
    const segW = spanW / segments;
    const deckIds = [];
    for (let i = 0; i < segments; i++) {
      const sx = x - spanW * 0.5 + segW * (i + 0.5);
      const id = this._addBox({
        prefix: 'brdk', x: sx, y: deckY + 0.8, z, w: segW - 0.25, h: 1.5, d: 10,
        material: mat, type: 'bridge', hp: 60, supportedBy: i < segments * 0.5 ? pierL : pierR, points: 180,
      });
      deckIds.push(id);
    }
    const decorGroup = new THREE.Group();
    const railMat = this._trackMat(new THREE.MeshBasicMaterial({ color: cableColor }));
    [-spanW * 0.5, spanW * 0.5].forEach((ox) => {
      const pylon = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.5, 11.5, 1.5)), mat);
      pylon.position.set(x + ox, deckY + 6.4, z - 4.6);
      const pylon2 = pylon.clone(); pylon2.position.z = z + 4.6;
      const cap = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.7, 0.7, 10.6)), mat);
      cap.position.set(x + ox, deckY + 12.1, z);
      decorGroup.add(pylon, pylon2, cap);
    });
    const cable = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(spanW, 0.35, 0.35)), railMat);
    cable.position.set(x, deckY + 8.5, z - 4.6);
    const cable2 = cable.clone(); cable2.position.z = z + 4.6;
    const guard = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(spanW, 0.65, 0.35)), mat);
    guard.position.set(x, deckY + 1.85, z - 4.8);
    const guard2 = guard.clone(); guard2.position.z = z + 4.8;
    decorGroup.add(cable, cable2, guard, guard2);
    this.mapGroup.add(decorGroup);

    this.bridgeZones.push({ minX: x - spanW * 0.5, maxX: x + spanW * 0.5, minZ: z - 6.5, maxZ: z + 6.5, ids: [pierL, pierR, ...deckIds], decorGroup, dropped: false });
  }

  _buildTower(x, z, tiers, w, d, h, mats, corniceMat, isSpire, debrisColors, type = 'skyscraper') {
    let prev = null;
    const crownColor = this.currentMapId === 'cyberpunk'
      ? 0xe879f9
      : (this.currentMapId === 'downtown' ? 0x38bdf8 : null);
    for (let f = 0; f < tiers; f++) {
      const taper = 1 - f * 0.055;
      const isTop = f === tiers - 1;
      const isBase = f === 0;
      prev = this._addBox({
        prefix: 'twr', x, y: h * 0.5 + f * h, z,
        w: w * taper, h: h - 0.06, d: d * taper,
        material: isBase ? corniceMat : mats[f % mats.length],
        cornice: isTop || isBase, corniceMat,
        isBase,
        pilasters: tiers >= 4 && !isBase,
        crownColor: isTop ? crownColor : null,
        rooftop: isTop,
        helipad: isTop && tiers >= 5 && !isSpire && (Math.abs(Math.round(x + z)) % 2 === 0),
        waterTower: isTop && tiers <= 4 && !isSpire && type !== 'hotel',
        spire: isSpire && isTop,
        type, hp: isBase ? 115 : 72, debrisColors, supportedBy: prev, points: 160 + f * 40,
      });
    }
    return prev;
  }

  _getSharedVehicleAssets() {
    if (this._sharedVehicleAssets) return this._sharedVehicleAssets;
    const wheelGeo = this._trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.42, 12));
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = this._trackGeo(new THREE.CylinderGeometry(0.25, 0.25, 0.44, 8));
    rimGeo.rotateZ(Math.PI / 2);
    const darkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.82 }));
    const rimMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.24 }));
    const glassMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.88, roughness: 0.12 }));
    const tintedMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0b1120, metalness: 0.85, roughness: 0.14 }));
    const chromeMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }));
    const headMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const tailMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    const beamMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    const beamGeo = this._trackGeo(new THREE.PlaneGeometry(2.6, 7.5));
    beamGeo.rotateX(-Math.PI / 2);
    const hlGeo = this._trackGeo(new THREE.BoxGeometry(0.52, 0.2, 0.12));
    const mirrorGeo = this._trackGeo(new THREE.BoxGeometry(0.32, 0.18, 0.22));
    this._sharedVehicleAssets = { wheelGeo, rimGeo, darkMat, rimMat, glassMat, tintedMat, chromeMat, headMat, tailMat, beamMat, beamGeo, hlGeo, mirrorGeo };
    return this._sharedVehicleAssets;
  }

  _addWheel(parent, x, y, z, a, scale = 1) {
    const tire = new THREE.Mesh(a.wheelGeo, a.darkMat);
    const rim = new THREE.Mesh(a.rimGeo, a.rimMat);
    tire.position.set(x, y, z);
    rim.position.set(x, y, z);
    if (scale !== 1) { tire.scale.setScalar(scale); rim.scale.setScalar(scale); }
    parent.add(tire, rim);
  }

  _spawnVehicle(kind, start, end, speed, tOffset = null) {
    const group = new THREE.Group();
    const a = this._getSharedVehicleAssets();

    let w = 2.4, h = 1.6, d = 5.0, rotor = null, tailRotor = null;
    if (kind === 'car' || kind === 'police') {
      const pal = [0xef4444, 0x38bdf8, 0xf59e0b, 0x22c55e, 0xf8fafc, 0xc084fc];
      const primaryColor = kind === 'police' ? 0xf8fafc : pal[Math.floor(Math.random() * pal.length)];
      const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.24, metalness: 0.58 }));
      const trimMat = kind === 'police' ? a.darkMat : bodyMat;

      const ch = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.3, 0.72, 4.95)), bodyMat);
      ch.position.y = 0.68; ch.castShadow = true;
      const hood = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.24, 0.22, 1.55)), trimMat);
      hood.position.set(0, 1.02, 1.62); hood.rotation.x = 0.08;
      const trunk = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.24, 0.22, 1.15)), trimMat);
      trunk.position.set(0, 1.03, -1.85);
      const grille = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.4, 0.28, 0.14)), a.darkMat);
      grille.position.set(0, 0.62, 2.49);
      const bumpF = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.38, 0.2, 0.2)), a.chromeMat);
      bumpF.position.set(0, 0.38, 2.48);
      const bumpR = bumpF.clone(); bumpR.position.z = -2.48;

      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.94, 0.64, 2.38)), kind === 'police' ? a.tintedMat : a.glassMat);
      cab.position.set(0, 1.36, -0.22);
      const roof = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.88, 0.14, 1.92)), bodyMat);
      roof.position.set(0, 1.72, -0.26);

      const mL = new THREE.Mesh(a.mirrorGeo, bodyMat); mL.position.set(-1.12, 1.16, 0.62);
      const mR = new THREE.Mesh(a.mirrorGeo, bodyMat); mR.position.set(1.12, 1.16, 0.62);

      group.add(ch, hood, trunk, grille, bumpF, bumpR, cab, roof, mL, mR);

      [[-1.14, 0.45, 1.44], [1.14, 0.45, 1.44], [-1.14, 0.45, -1.44], [1.14, 0.45, -1.44]].forEach(([wx, wy, wz]) => {
        this._addWheel(group, wx, wy, wz, a, 1.0);
      });

      [-0.78, 0.78].forEach((lx) => {
        const hl = new THREE.Mesh(a.hlGeo, a.headMat); hl.position.set(lx, 0.78, 2.48); group.add(hl);
      });
      const tailBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.9, 0.16, 0.12)), a.tailMat);
      tailBar.position.set(0, 0.78, -2.48);
      group.add(tailBar);

      if (this._currentIsNight) {
        const beam = new THREE.Mesh(a.beamGeo, a.beamMat);
        beam.position.set(0, 0.16, 6.2);
        group.add(beam);
      }

      if (kind === 'police') {
        const pushBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.25, 0.56, 0.24)), a.darkMat);
        pushBar.position.set(0, 0.66, 2.62);
        const barBase = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.36, 0.12, 0.44)), a.darkMat);
        barBase.position.set(0, 1.84, -0.2);
        const rBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.62, 0.22, 0.36)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
        const bBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.62, 0.22, 0.36)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0x3b82f6 })));
        rBar.position.set(-0.33, 1.94, -0.2); bBar.position.set(0.33, 1.94, -0.2);
        group.add(pushBar, barBase, rBar, bBar);
        this.policeBars.push({ rBar, bBar });
      }
    } else if (kind === 'truck') {
      w = 3.0; h = 3.2; d = 9.4;
      const cabPal = [0xf97316, 0x0284c7, 0xdc2626, 0xf59e0b];
      const cabMat = this._trackMat(new THREE.MeshStandardMaterial({ color: cabPal[Math.floor(Math.random() * cabPal.length)], roughness: 0.34, metalness: 0.48 }));
      const cargoMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.52, metalness: 0.25 }));
      const railMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }));

      const chassis = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.6, 0.38, 9.1)), a.darkMat);
      chassis.position.set(0, 0.72, 0.0);
      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.75, 2.35, 2.75)), cabMat);
      cab.position.set(0, 1.78, 3.15); cab.castShadow = true;
      const visor = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.76, 0.22, 0.42)), a.darkMat);
      visor.position.set(0, 2.76, 4.62);
      const wind = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.46, 0.92, 0.14)), a.tintedMat);
      wind.position.set(0, 2.15, 4.54);
      const grille = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.9, 0.85, 0.14)), a.chromeMat);
      grille.position.set(0, 1.15, 4.54);
      const stack = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 2.8, 8)), a.chromeMat);
      stack.position.set(-1.38, 2.15, 1.7);
      const tank = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 1.6, 8)), a.chromeMat);
      tank.rotation.x = Math.PI / 2; tank.position.set(1.22, 0.78, 1.2);

      const tr = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.98, 2.85, 6.25)), cargoMat);
      tr.position.set(0, 2.12, -1.62); tr.castShadow = true;
      [-3.5, -1.6, 0.3].forEach((rz) => {
        const rib = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.04, 2.88, 0.14)), railMat);
        rib.position.set(0, 2.12, rz);
        group.add(rib);
      });
      const tailL = new THREE.Mesh(a.hlGeo, a.tailMat); tailL.position.set(-0.98, 0.95, -4.76);
      const tailR = new THREE.Mesh(a.hlGeo, a.tailMat); tailR.position.set(0.98, 0.95, -4.76);
      const hlL = new THREE.Mesh(a.hlGeo, a.headMat); hlL.position.set(-0.92, 0.95, 4.56);
      const hlR = new THREE.Mesh(a.hlGeo, a.headMat); hlR.position.set(0.92, 0.95, 4.56);
      const mL = new THREE.Mesh(a.mirrorGeo, a.darkMat); mL.position.set(-1.52, 2.0, 3.85);
      const mR = new THREE.Mesh(a.mirrorGeo, a.darkMat); mR.position.set(1.52, 2.0, 3.85);

      group.add(chassis, cab, visor, wind, grille, stack, tank, tr, tailL, tailR, hlL, hlR, mL, mR);
      [[-1.4, 0.52, 3.25], [1.4, 0.52, 3.25], [-1.4, 0.52, -0.55], [1.4, 0.52, -0.55], [-1.4, 0.52, -3.55], [1.4, 0.52, -3.55]].forEach(([wx, wy, wz]) => {
        this._addWheel(group, wx, wy, wz, a, 1.12);
      });
    } else {
      w = 3.2; h = 2.6; d = 8.4;
      const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 }));
      const accentMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.5, roughness: 0.35 }));
      const fuse = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.55, 1.75, 4.2)), bodyMat);
      const stripe = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.62, 0.28, 3.9)), accentMat);
      stripe.position.y = -0.25;
      const cockpit = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(1.18, 12, 10)), a.glassMat);
      cockpit.scale.set(1.0, 0.78, 1.18); cockpit.position.set(0, 0.08, 1.9);
      const boom = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 4.8, 8)), bodyMat);
      boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.28, -4.0);
      const fin = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.24, 1.9, 1.15)), bodyMat);
      fin.position.set(0, 0.92, -6.05);
      const hStab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.4, 0.16, 0.65)), bodyMat);
      hStab.position.set(0, 0.35, -5.65);

      [-1.05, 1.05].forEach((sx) => {
        const skid = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 4.4, 6)), a.darkMat);
        skid.rotation.x = Math.PI / 2; skid.position.set(sx, -1.25, 0.2);
        const stF = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 6)), a.darkMat);
        stF.position.set(sx * 0.88, -0.82, 1.2);
        const stR = stF.clone(); stR.position.z = -0.9;
        group.add(skid, stF, stR);
      });

      rotor = new THREE.Group();
      rotor.position.set(0, 1.38, 0.2);
      const mast = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.26, 0.32, 0.45, 8)), a.darkMat);
      const b1 = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(11.8, 0.1, 0.42)), a.darkMat);
      const b2 = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.42, 0.1, 11.8)), a.darkMat);
      b1.position.y = 0.2; b2.position.y = 0.2;
      rotor.add(mast, b1, b2);

      tailRotor = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.12, 2.35, 0.28)), a.darkMat);
      tailRotor.position.set(0.28, 1.2, -6.15);

      const navR = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.18, 6, 6)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
      navR.position.set(-1.38, -0.2, 0.8);
      const navG = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.18, 6, 6)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
      navG.position.set(1.38, -0.2, 0.8);

      group.add(fuse, stripe, cockpit, boom, fin, hStab, rotor, tailRotor, navR, navG);
    }

    group.position.set(start.x, start.y, start.z);
    group.lookAt(end.x, end.y, end.z);
    this.vehicleGroup.add(group);
    this.vehicles.push({
      id: this._nextId('veh'), kind, group, rotor, tailRotor,
      start: new THREE.Vector3(start.x, start.y, start.z),
      end: new THREE.Vector3(end.x, end.y, end.z),
      t: tOffset !== null ? tOffset : Math.random(), dir: 1, speed, size: { x: w, y: h, z: d },
      detached: false, destroyed: false, airTime: 0, body: null,
    });
  }

  _populateBlueprintTraffic(airHeight = 44, lines = [-16 * S, 16 * S]) {
    const kinds = ['car', 'police', 'truck', 'car'];
    lines.forEach((pos, ai) => {
      for (let i = 0; i < 3; i++) {
        const k = kinds[(ai + i) % kinds.length];
        const sp = k === 'truck' ? 0.044 : (k === 'police' ? 0.082 : 0.07);
        this._spawnVehicle(k, { x: -135, y: 0.1, z: pos + 2.8 }, { x: 135, y: 0.1, z: pos + 2.8 }, sp, i * 0.32 + 0.06);
        this._spawnVehicle(kinds[(i + 1) % kinds.length], { x: pos - 2.8, y: 0.1, z: 135 }, { x: pos - 2.8, y: 0.1, z: -135 }, sp, i * 0.32 + 0.16);
      }
    });
    this._spawnVehicle('heli', { x: -110, y: airHeight, z: -30 }, { x: 110, y: airHeight, z: 30 }, 0.055, 0.2);
    this._spawnVehicle('heli', { x: 100, y: airHeight + 10, z: -60 }, { x: -100, y: airHeight + 10, z: 20 }, 0.048, 0.7);
  }

  loadMap(mapId) {
    const preset = MAP_PRESETS.find((m) => m.id === mapId) || MAP_PRESETS[0];
    this.clearMap();
    this.currentMapId = preset.id;
    this._currentIsNight = preset.isNight;
    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
    this._buildSky(preset);

    if (preset.id === 'downtown') this._buildDowntown(preset.isNight);
    else if (preset.id === 'harbor') this._buildHarbor(preset.isNight);
    else if (preset.id === 'coastal') this._buildCoastal();
    else if (preset.id === 'cyberpunk') this._buildCyberpunk();
    else if (preset.id === 'desert') this._buildDesert();
    else this._buildAlpine(preset.isNight);
    this._buildDenseSkyline(preset.id, preset.isNight);
    return preset;
  }

  _buildDowntown(isNight) {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 2200)), this._trackMat(new THREE.MeshStandardMaterial({ color: isNight ? 0x162032 : 0x3b4248, roughness: 0.94 })), 0, 0, 0, -Math.PI / 2);
    const gTex = this._getGrassTexture();
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(118, 118)), this._trackMat(new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.96, metalness: 0.0 })), 0, 0.04, 18, -Math.PI / 2);
    this._addRoadGrid(isNight, isNight ? 0x1e293b : 0x343a40, 0xd4a72c);

    const trunkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 }));
    const leafDark = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x264219, roughness: 0.90 }));
    const leafMid  = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x365922, roughness: 0.88 }));
    for (let tx = -54; tx <= 54; tx += 9) {
      for (let row = 0; row < 2; row++) {
        const jx = tx + Math.sin(tx * 1.7 + row * 3.1) * 2.2;
        const jz = -18 - row * 7.5 + Math.cos(tx * 0.9) * 1.8;
        const th = 7.5 + ((Math.abs(Math.round(tx)) + row * 5) % 4);
        this._addStatic(this._trackGeo(new THREE.CylinderGeometry(0.32, 0.52, th, 7)), trunkMat, jx, th * 0.5, jz);
        this._addStatic(this._trackGeo(new THREE.DodecahedronGeometry(3.2 + (row % 2) * 0.6, 1)), (Math.round(tx) + row) % 2 === 0 ? leafDark : leafMid, jx, th + 1.2, jz);
      }
    }

    const podium = this._trackMat(new THREE.MeshStandardMaterial({ color: isNight ? 0x334155 : 0x5d656d, metalness: 0.25, roughness: 0.68 }));
    const f1 = this._createFacadeMaterial(isNight ? '#1b2636' : '#505b66', ['#f6d28b', '#dce9f7'], isNight, 10, 14);
    const f2 = this._createFacadeMaterial(isNight ? '#1f2836' : '#855140', ['#f3cf86', '#e8f0f8'], isNight, 10, 14);
    const f3 = this._createFacadeMaterial(isNight ? '#242c38' : '#7b858f', ['#e6ecf5', '#f5c97a'], isNight, 12, 16);

    this._addFlowerCluster(0, 0, [0xf43f5e, 0xfacc15, 0xf472b6], 12, 9.5, false);
    this._addFlowerCluster(24 * S, 8 * S, [0xfb7185, 0xfef08a, 0xc084fc], 8, 6.5, false);
    this._addTree(24 * S - 5, 8 * S - 4, 'park'); this._addTree(24 * S + 5, 8 * S + 4, 'park');

    this._buildTower(-24 * S, -24 * S, 6, 15, 15, 7.6, [f1, f2], podium, true, [0x38bdf8, 0xfde68a]);
    this._buildTower(-8 * S, -24 * S, 5, 14, 14, 7.4, [f2, f1], podium, false, [0x93c5fd, 0x334155]);
    this._buildTower(8 * S, -24 * S, 7, 13, 13, 7.8, [f3, f1], podium, true, [0xfde68a, 0x334155]);
    this._buildTower(24 * S, -24 * S, 3, 16, 12, 7.0, [f2], podium, false, [0x64748b, 0x94a3b8]);
    this._buildTower(24 * S, -8 * S, 6, 14, 14, 7.6, [f1, f3], podium, true, [0x38bdf8, 0x334155]);
    this._buildTower(-24 * S, 8 * S, 5, 15, 14, 7.2, [f2, f3], podium, false, [0xc4b5fd, 0x334155]);
    const hall = this._addBox({ prefix: 'hall', x: 8 * S, y: 6, z: 8 * S, w: 18, h: 12, d: 18, material: f2, cornice: true, corniceMat: podium, isBase: true, pilasters: true, hp: 100 });
    this._addDome({ prefix: 'hdome', x: 8 * S, y: 12.2, z: 8 * S, r: 7.2, material: podium, supportedBy: hall });
    this._addCyl({ prefix: 'fuel', x: 16 * S, y: 5.5, z: 24 * S, r: 5.0, h: 11, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626 })), type: 'tank', hp: 45, explosive: true });
    this._buildTower(24 * S, 24 * S, 4, 15, 14, 7.2, [f1, f2], podium, false, [0x38bdf8, 0x334155]);
    this._addBridge(0, -10 * S, 24, 14, podium, 0x38bdf8, 3);
    this._populateBlueprintTraffic(46);
  }

  _buildHarbor(isNight) {
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(2200, 0.5, 1180)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.92 })), 0, -0.25, 570);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 1100)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0b4a6e, roughness: 0.24, metalness: 0.45 })), 0, -0.18, -560, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(2200, 1.4, 2.5)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 })), 0, 0.1, -18);
    this._addRoadGrid(isNight, 0x222b36, 0xf59e0b, [-32 * S, 0, 16 * S, 32 * S]);

    const steel = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.38 }));
    this._addBridge(0, -16 * S, 28 * S, 8.5, steel, 0xf59e0b, 5);

    const whMat = this._createFacadeMaterial('#3b4656', ['#fde68a', '#bae6fd'], isNight, 5, 2, '#f59e0b');
    const podium = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.45, roughness: 0.5 }));
    const officeMat = this._createFacadeMaterial('#2c3a4c', ['#fef08a', '#93c5fd', '#ffffff'], isNight, 4, 4);

    [[-46 * S, 18 * S, 28, 13, 18], [-46 * S, 38 * S, 26, 12, 16], [46 * S, 18 * S, 28, 14, 18], [46 * S, 38 * S, 26, 12, 16], [0, 42 * S, 34, 13, 18]].forEach(([x, z, w, h, d]) => {
      this._addBox({ prefix: 'wh', x, y: h * 0.5, z, w, h, d, material: whMat, cornice: true, corniceMat: steel, rooftop: true, type: 'warehouse', hp: 92, points: 240 });
    });
    this._buildTower(-16 * S, 42 * S, 4, 16, 14, 7.2, [officeMat], podium, true, [0x94a3b8, 0xf59e0b]);
    this._buildTower(16 * S, 42 * S, 3, 15, 13, 7.0, [officeMat], podium, false, [0x94a3b8, 0x334155]);

    const tankMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.3 }));
    [[-24 * S, 8 * S], [-18 * S, 14 * S], [8 * S, 8 * S], [24 * S, 8 * S], [24 * S, 22 * S], [-36 * S, 8 * S], [36 * S, 8 * S]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'fuel', x, y: 5.5, z, r: 5.0, h: 11, material: tankMat, type: 'tank', hp: 48, explosive: true, points: 320 });
    });

    const craneMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.35 }));
    [-38 * S, -22 * S, 22 * S, 38 * S].forEach((cx) => {
      const legL = this._addBox({ prefix: 'crn', x: cx - 5, y: 14, z: -20 * S, w: 2.2, h: 28, d: 2.2, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crn', x: cx + 5, y: 14, z: -20 * S, w: 2.2, h: 28, d: 2.2, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crnbm', x: cx, y: 29, z: -24 * S, w: 16, h: 2.2, d: 24, material: craneMat, type: 'crane', hp: 60, supportedBy: legL, points: 320 });
      this._addBox({ prefix: 'crncab', x: cx, y: 25.5, z: -18 * S, w: 3.6, h: 3.0, d: 3.8, material: steel, type: 'crane', hp: 40, supportedBy: legL, points: 140 });
    });

    const cHexes = ['#0284c7', '#ea580c', '#16a34a', '#d97706', '#dc2626', '#475569'];
    const cMats = cHexes.map((hex) => this._trackMat(new THREE.MeshStandardMaterial({ map: this._getContainerTexture(hex), roughness: 0.52, metalness: 0.35 })));
    [[-24 * S, -6 * S], [-14 * S, -6 * S], [14 * S, -6 * S], [24 * S, -6 * S], [-38 * S, -6 * S], [38 * S, -6 * S], [-24 * S, 26 * S], [24 * S, 26 * S]].forEach(([x, z], si) => {
      let prev = null;
      for (let l = 0; l < 3; l++) prev = this._addBox({ prefix: 'ctr', x, y: 2.2 + l * 4.4, z, w: 12, h: 4.2, d: 6, material: cMats[(si + l) % cMats.length], type: 'container', hp: 58, supportedBy: prev });
    });

    const hullMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.58, metalness: 0.35 }));
    const shipBase = this._addBox({ prefix: 'ship', x: 0, y: 3.0, z: -48 * S, w: 72, h: 6.2, d: 18, material: hullMat, type: 'building', hp: 140, points: 500 });
    this._addBox({ prefix: 'sbridge', x: -24, y: 12.5, z: -48 * S, w: 14, h: 13, d: 14, material: officeMat, cornice: true, corniceMat: podium, supportedBy: shipBase, points: 320 });
    for (let k = 0; k < 3; k++) {
      this._addBox({ prefix: 'sctr', x: 6 + k * 13, y: 8.2, z: -48 * S, w: 11.5, h: 4.2, d: 12, material: cMats[k % cMats.length], type: 'container', hp: 55, supportedBy: shipBase });
    }

    this._addFlowerCluster(-24 * S, 24 * S, [0xf59e0b, 0xfef08a], 7, 5.5, false);
    this._addFlowerCluster(24 * S, 24 * S, [0xf97316, 0xfacc15], 7, 5.5, false);
    this._populateBlueprintTraffic(40, [-32 * S, 0, 16 * S, 32 * S]);
  }

  _buildCoastal() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 1110)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf5deb3, roughness: 0.94 })), 0, 0, -545, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 18)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b782, roughness: 0.45, metalness: 0.08 })), 0, 0.02, 2, -Math.PI / 2);
    const oGeo = this._trackGeo(new THREE.PlaneGeometry(2200, 1100, 64, 32)); oGeo.rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(oGeo, this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x033857, emissiveIntensity: 0.32, roughness: 0.14, metalness: 0.55, flatShading: false })));
    ocean.position.set(0, -0.15, 558); this.mapGroup.add(ocean); this.oceanGeo = oGeo;
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 5.5)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.82 })), 0, 0.12, 10.5, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 3.2)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.48 })), 0, 0.10, 17.0, -Math.PI / 2);

    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ map: this._getAsphaltTexture('#475569'), roughness: 0.86 }));
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(760, 0.08, 12)), roadMat, 0, 0.05, -24);
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(12, 0.08, 220)), roadMat, -60, 0.05, -120);
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(12, 0.08, 220)), roadMat, 60, 0.05, -120);

    const h1 = this._createFacadeMaterial('#f8fafc', ['#38bdf8', '#e0f2fe', '#fef08a'], false, 5, 3);
    const h2 = this._createFacadeMaterial('#fda4af', ['#ffffff', '#bae6fd'], false, 4, 3);
    const trim = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));
    [[-34, -52, 4, 20], [34, -52, 5, 22], [-96, -52, 4, 18], [96, -52, 4, 18]].forEach(([x, z, tiers, w]) => {
      const top = this._buildTower(x, z, tiers, w, 14, 7, [h1, h2], trim, false, [0xf8fafc, 0xfb7185], 'hotel');
      this._addDome({ prefix: 'spa', x, y: tiers * 7, z, r: 4.5, material: trim, supportedBy: top });
    });
    const lh = this._addCyl({ prefix: 'lht', x: 26 * S, y: 15, z: -26, rTop: 2.2, rBot: 3.8, h: 30, material: trim, points: 300 });
    this._addDome({ prefix: 'lhd', x: 26 * S, y: 30.2, z: -26, r: 2.6, material: this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a })), supportedBy: lh });

    this._addFlowerCluster(8 * S, -48, [0xfb7185, 0xe879f9, 0xfacc15], 9, 6.2, false);
    this._addFlowerCluster(-8 * S, -48, [0xf43f5e, 0xfbbf24, 0xf472b6], 9, 6.2, false);
    [[-18, -36], [0, -34], [18, -36], [-48, -36], [48, -36]].forEach(([x, z]) => this._addTree(x, z, 'palm'));

    const wood = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 }));
    this._addBridge(-16 * S, 24, 24, 4.5, wood, 0xfef3c7, 3);
    this._addBridge(16 * S, 24, 24, 4.5, wood, 0xfef3c7, 3);

    this._spawnVehicle('car', { x: -165, y: 0.1, z: -21 }, { x: 165, y: 0.1, z: -21 }, 0.07, 0.15);
    this._spawnVehicle('police', { x: 165, y: 0.1, z: -27 }, { x: -165, y: 0.1, z: -27 }, 0.08, 0.65);
    this._spawnVehicle('truck', { x: -63, y: 0.1, z: -190 }, { x: -63, y: 0.1, z: -30 }, 0.048, 0.35);
    this._spawnVehicle('car', { x: 57, y: 0.1, z: -30 }, { x: 57, y: 0.1, z: -190 }, 0.068, 0.8);
    this._spawnVehicle('heli', { x: -110, y: 36, z: -40 }, { x: 110, y: 36, z: 30 }, 0.055, 0.2);
  }

  _buildCyberpunk() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 2200)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0d061f, roughness: 0.82 })), 0, 0, 0, -Math.PI / 2);
    this._addRoadGrid(true, 0x160d2e, 0x22d3ee);

    const corp = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.78, roughness: 0.25 }));
    const n1 = this._createFacadeMaterial('#140d2b', ['#e879f9', '#22d3ee', '#f43f5e'], true, 5, 5, '#e879f9');
    const n2 = this._createFacadeMaterial('#0b1530', ['#22d3ee', '#a3e635', '#f472b6'], true, 4, 4, '#22d3ee');
    const holoMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe879f9 }));

    [[-24 * S, -24 * S, 8], [24 * S, -24 * S, 7], [-24 * S, 24 * S, 6], [24 * S, 24 * S, 6], [0, -24 * S, 9]].forEach(([x, z, tiers]) => {
      const top = this._buildTower(x, z, tiers, 16, 15, 8.2, [n1, n2], corp, true, [0xe879f9, 0x22d3ee, 0x312e81]);
      this._addBox({ prefix: 'holo', x, y: tiers * 8.2 + 2.6, z, w: 10, h: 4.2, d: 0.8, material: holoMat, type: 'billboard', hp: 35, supportedBy: top });
    });
    this._addFlowerCluster(-24 * S, 8 * S, [0x22d3ee, 0xe879f9, 0xa3e635], 8, 6.2, true);
    this._addFlowerCluster(0, 8 * S, [0x22d3ee, 0xf472b6], 9, 7.0, true);
    this._addTree(0, 8 * S, 'holo');
    this._addCyl({ prefix: 'rx', x: 24 * S, y: 7, z: 8 * S, r: 6.2, h: 14, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd946ef, emissive: 0xa21caf, emissiveIntensity: 0.8 })), type: 'tank', hp: 50, explosive: true, points: 400 });
    this._addBridge(0, -10 * S, 28 * S, 12, corp, 0xe879f9, 4);
    this._populateBlueprintTraffic(46);
  }

  _buildDesert() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 2200)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.96 })), 0, 0, 0, -Math.PI / 2);
    this._addRoadGrid(false, 0x78716c, 0xfef08a);

    const concrete = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 }));
    const olive = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x4d5d42, roughness: 0.78 }));
    const siloRed = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.4, roughness: 0.35 }));

    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(24, 140)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0x451a03 })), -16 * S, 0.08, -16 * S, -Math.PI / 2);
    this._addBridge(-16 * S, -16 * S, 26, 6.5, concrete, 0xf59e0b, 3);

    this._addStatic(this._trackGeo(new THREE.BoxGeometry(120, 0.09, 14)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x374151 })), 10 * S, 0.06, 4 * S);

    [[8 * S, -8 * S], [24 * S, -8 * S], [-24 * S, 24 * S]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'silo', x, y: 6.5, z, r: 5.0, h: 13, material: siloRed, type: 'silo', hp: 50, explosive: true, explosionRadius: 30, explosionForce: 155, explosionDamage: 225, points: 400 });
    });
    [[8 * S, 24 * S], [24 * S, 24 * S]].forEach(([x, z]) => {
      const base = this._addBox({ prefix: 'hgr', x, y: 4.5, z, w: 20, h: 9, d: 15, material: olive, type: 'hangar', hp: 85, isBase: true });
      this._addDome({ prefix: 'rdr', x, y: 9.2, z, r: 5.2, material: concrete, supportedBy: base, type: 'radar', points: 260 });
    });
    this._addFlowerCluster(-24 * S, 8 * S, [0xf59e0b, 0xfacc15], 6, 5.2, false);
    this._addTree(-24 * S, 8 * S, 'palm');
    this._populateBlueprintTraffic(38);
  }

  _buildAlpine(isNight) {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(2200, 2200)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.94 })), 0, 0, 0, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(420, 140)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.2, metalness: 0.4 })), 0, 12, -108, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(420, 140)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.22 })), 0, -0.1, 125, -Math.PI / 2);
    this._addRoadGrid(isNight, 0x334155, 0xe2e8f0, [-24 * S, 24 * S]);

    const damMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }));
    this._addBridge(0, -12 * S, 56 * S, 14, damMat, 0x60a5fa, 6);

    const towerMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 }));
    [-24 * S, 24 * S].forEach((x) => {
      this._addCyl({ prefix: 'cool', x, y: 13, z: 16 * S, rTop: 5.8, rBot: 9.2, h: 26, material: towerMat, type: 'skyscraper', hp: 85, points: 320 });
    });
    const hvMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x1d4ed8, emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.25 }));
    this._addCyl({ prefix: 'hv', x: 8 * S, y: 8, z: 0, r: 2.2, h: 16, material: hvMat, type: 'transformer', hp: 45, explosive: true, points: 240 });
    this._addFlowerCluster(-24 * S, 0, [0xa855f7, 0xf43f5e, 0xfef08a], 8, 6.0, false);
    this._addFlowerCluster(24 * S, 0, [0xc084fc, 0xf8fafc, 0xfb7185], 8, 6.0, false);
    [[-28 * S, -4], [-22 * S, 6], [28 * S, -4], [22 * S, 6]].forEach(([x, z]) => this._addTree(x, z, 'pine'));
    this._populateBlueprintTraffic(42, [-24 * S, 24 * S]);
  }

  findNearestInteractableVehicle(pos, maxDist = 13) {
    let best = null;
    let bestDist = maxDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.destroyed || v.detached || v.kind === 'heli' || v.playerDriven) continue;
      const d = Math.hypot(v.group.position.x - pos.x, v.group.position.z - pos.z);
      if (d <= bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best ? {
      vehicle: best,
      distance: bestDist,
      kind: best.kind,
      label: best.kind === 'police' ? 'POLICE' : best.kind === 'truck' ? 'TRUCK' : 'CAR',
    } : null;
  }

  enterVehicle(v) {
    if (!v || v.destroyed || v.detached || v.kind === 'heli') return false;
    v.playerDriven = true;
    v.parked = false;
    const dirVec = new THREE.Vector3(0, 0, 1).applyQuaternion(v.group.quaternion);
    v.driveHeading = Math.atan2(dirVec.x, dirVec.z);
    v.driveSpeed = 0;
    return true;
  }

  exitVehicle(v) {
    if (!v) return;
    v.playerDriven = false;
    v.driveSpeed = 0;
    if (!v.destroyed && !v.detached) v.parked = true;
  }

  driveVehicle(v, throttle, steer, boost, dt) {
    if (!v || v.destroyed || v.detached || !v.playerDriven) return 0;
    const clampedDt = Math.min(dt, 0.05);
    const maxSpeed = (v.kind === 'police' ? 54 : v.kind === 'truck' ? 32 : 44) * (boost ? 1.38 : 1);
    const accel = (v.kind === 'police' ? 42 : v.kind === 'truck' ? 22 : 34) * (boost ? 1.35 : 1);

    let speed = v.driveSpeed || 0;
    if (Math.abs(throttle) > 0.05) {
      const target = throttle > 0 ? throttle * maxSpeed : throttle * maxSpeed * 0.5;
      const rate = Math.sign(target) !== Math.sign(speed) && Math.abs(speed) > 1 ? accel * 1.9 : accel;
      if (speed < target) speed = Math.min(target, speed + rate * clampedDt);
      else speed = Math.max(target, speed - rate * clampedDt);
    } else {
      const drag = 26 * clampedDt;
      if (Math.abs(speed) <= drag) speed = 0;
      else speed -= Math.sign(speed) * drag;
    }

    const turnRate = v.kind === 'truck' ? 1.55 : v.kind === 'police' ? 2.45 : 2.15;
    if (Math.abs(steer) > 0.04 && Math.abs(speed) > 0.6) {
      const speedFactor = Math.min(1, Math.abs(speed) / 14);
      const revSign = speed >= 0 ? 1 : -1;
      v.driveHeading = (v.driveHeading || 0) - steer * turnRate * speedFactor * revSign * clampedDt;
    }

    const sinH = Math.sin(v.driveHeading || 0);
    const cosH = Math.cos(v.driveHeading || 0);
    v.group.position.x = THREE.MathUtils.clamp(v.group.position.x + sinH * speed * clampedDt, -260, 260);
    v.group.position.z = THREE.MathUtils.clamp(v.group.position.z + cosH * speed * clampedDt, -260, 260);
    v.group.rotation.set(0, v.driveHeading || 0, 0);
    v.driveSpeed = speed;

    if (Math.abs(speed) > 14) {
      const vp = v.group.position;
      for (let i = 0; i < this.vehicles.length; i++) {
        const o = this.vehicles[i];
        if (o === v || o.destroyed || o.detached || o.kind === 'heli') continue;
        const dx = o.group.position.x - vp.x;
        const dz = o.group.position.z - vp.z;
        if (Math.hypot(dx, dz) < 7.2) {
          this._detachVehicle(o, vp, 18, Math.abs(speed) * 0.95);
        }
      }
    }
    return speed;
  }

  _detachVehicle(v, origin, radius, force) {
    if (!v.detached) {
      v.detached = true;
      v.playerDriven = false;
      v.parked = false;
      const p = v.group.position;
      const body = new CANNON.Body({
        mass: v.kind === 'truck' ? 8 : 3.2,
        shape: new CANNON.Box(new CANNON.Vec3(v.size.x * 0.5, v.size.y * 0.5, v.size.z * 0.5)),
        position: new CANNON.Vec3(p.x, p.y, p.z),
        linearDamping: 0.08, angularDamping: 0.15,
      });
      body.quaternion.set(v.group.quaternion.x, v.group.quaternion.y, v.group.quaternion.z, v.group.quaternion.w);
      this.physicsWorld.world.addBody(body);
      v.body = body;
    }
    if (origin && radius > 0) {
      const p = v.group.position;
      const dx = p.x - origin.x, dy = p.y - origin.y, dz = p.z - origin.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const falloff = this.physicsWorld.getDistanceFalloff(d, radius, 1.6);
      const imp = force * 0.25 * falloff;
      v.body.wakeUp();
      v.body.velocity.x += (dx / d) * imp;
      v.body.velocity.y += (dy / d) * imp + imp * 0.65;
      v.body.velocity.z += (dz / d) * imp;
      v.body.angularVelocity.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
    }
  }

  damageVehiclesInRadius(origin, radius, force, damage, onDestroyed) {
    const rSq = radius * radius;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i]; if (v.destroyed) continue;
      const p = v.group.position;
      const dSq = (p.x - origin.x) ** 2 + (p.y - origin.y) ** 2 + (p.z - origin.z) ** 2;
      if (dSq > rSq) continue;
      const falloff = this.physicsWorld.getDistanceFalloff(Math.sqrt(dSq), radius, 1.6);
      if (falloff <= 0.02) continue;
      this._detachVehicle(v, origin, radius, force);
      if (damage * falloff >= 70) this._destroyVehicle(v, onDestroyed);
    }
  }

  _destroyVehicle(v, onDestroyed) {
    if (v.destroyed) return;
    v.destroyed = true;
    const pos = v.group.position.clone();
    v.group.visible = false;
    if (v.body) { this.physicsWorld.world.removeBody(v.body); v.body = null; }
    this.physicsWorld.spawnParticles(pos.x, pos.y + 0.8, pos.z, 18, { color: 0xff6b1a, altColor: 0xfef08a, speed: 18, size: 1.5, maxLife: 0.75, gravity: 2 });
    if (onDestroyed) onDestroyed(v, pos);
  }

  update(dt, onVehicleDestroyed) {
    this._blinkTime += dt;
    const flash = Math.floor(this._blinkTime * 6) % 2 === 0;
    for (let i = 0; i < this.policeBars.length; i++) {
      this.policeBars[i].rBar.visible = flash;
      this.policeBars[i].bBar.visible = !flash;
    }

    if (this.oceanGeo) {
      const pos = this.oceanGeo.attributes.position;
      const t = this._blinkTime * 2.1;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, Math.sin(pos.getX(i) * 0.04 + t) * 0.85 + Math.cos(pos.getZ(i) * 0.06 + t * 1.3) * 0.65);
      }
      pos.needsUpdate = true;
    }

    for (let b = 0; b < this.bridgeZones.length; b++) {
      const bz = this.bridgeZones[b];
      if (!bz.dropped && bz.ids.some((id) => this.physicsWorld.structures.get(id)?.destroyed)) {
        bz.dropped = true;
        if (bz.decorGroup) bz.decorGroup.visible = false;
        this.vehicles.forEach((v) => {
          if (!v.destroyed && v.kind !== 'heli' && v.group.position.x >= bz.minX && v.group.position.x <= bz.maxX && v.group.position.z >= bz.minZ && v.group.position.z <= bz.maxZ) {
            this._detachVehicle(v, null, 0, 0);
          }
        });
      }
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i]; if (v.destroyed) continue;
      if (v.rotor) v.rotor.rotation.y += dt * 24;
      if (v.tailRotor) v.tailRotor.rotation.x += dt * 30;
      if (!v.detached && !v.playerDriven && !v.parked) {
        let blocked = false;
        if (v.kind !== 'heli') {
          const vp = v.group.position;
          const fx = (v.end.x - v.start.x) * v.dir, fz = (v.end.z - v.start.z) * v.dir;
          const fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
          for (let j = 0; j < this.vehicles.length; j++) {
            if (i === j) continue;
            const o = this.vehicles[j]; if (o.destroyed || o.detached || o.kind === 'heli') continue;
            const dx = o.group.position.x - vp.x, dz = o.group.position.z - vp.z;
            if (Math.hypot(dx, dz) < 14.5 && dx * ux + dz * uz > 2.2) { blocked = true; break; }
          }
        }
        if (!blocked) {
          v.t += dt * v.speed * v.dir;
          if (v.t >= 1) { v.t = 1; v.dir = -1; v.group.lookAt(v.start); }
          else if (v.t <= 0) { v.t = 0; v.dir = 1; v.group.lookAt(v.end); }
          v.group.position.lerpVectors(v.start, v.end, v.t);
        }
      } else if (v.body) {
        v.airTime += dt;
        v.group.position.set(v.body.position.x, v.body.position.y, v.body.position.z);
        v.group.quaternion.set(v.body.quaternion.x, v.body.quaternion.y, v.body.quaternion.z, v.body.quaternion.w);
        if (v.airTime > 0.35 && v.body.position.y <= v.size.y * 0.65 && Math.abs(v.body.velocity.y) > 4) this._destroyVehicle(v, onVehicleDestroyed);
      }
    }
  }

  clearMap() {
    this.physicsWorld.clearStructures();
    for (let i = 0; i < this.vehicles.length; i++) if (this.vehicles[i].body) this.physicsWorld.world.removeBody(this.vehicles[i].body);
    this.vehicles.length = 0; this.policeBars.length = 0; this.bridgeZones.length = 0; this.oceanGeo = null;
    this._sharedVehicleAssets = null; this._helipadTex = null; this._asphaltTex = null; this._hazardTex = null;
    while (this.vehicleGroup.children.length > 0) this.vehicleGroup.remove(this.vehicleGroup.children[0]);
    while (this.mapGroup.children.length > 0) this.mapGroup.remove(this.mapGroup.children[0]);
    for (let i = 0; i < this.disposableGeometries.length; i++) this.disposableGeometries[i].dispose(); this.disposableGeometries.length = 0;
    for (let i = 0; i < this.disposableMaterials.length; i++) this.disposableMaterials[i].dispose(); this.disposableMaterials.length = 0;
    for (let i = 0; i < this.disposableTextures.length; i++) this.disposableTextures[i].dispose(); this.disposableTextures.length = 0;
  }

  dispose() {
    this.clearMap();
    this.scene.remove(this.mapGroup);
    this.scene.remove(this.vehicleGroup);
    this.scene.remove(this.skyGroup);
  }

  _buildDenseSkyline(mapId, isNight = true) {
    const isCoastal = mapId === 'coastal';
    const isCyber = mapId === 'cyberpunk';
    const isDesert = mapId === 'desert';
    const winWarm = isCyber ? ['#e879f9', '#22d3ee', '#f472b6'] : (isNight ? ['#f5c97a', '#fde68a', '#dce9f7'] : ['#e0f2fe', '#f8fafc']);
    const winCool = isCyber ? ['#38bdf8', '#a78bfa', '#f472b6'] : (isNight ? ['#b8d8f8', '#93c5fd', '#e2e8f0'] : ['#bae6fd', '#e0f2fe']);
    const matGlassDark = this._createFacadeMaterial(isCoastal ? '#475569' : (isCyber ? '#14102b' : '#162130'), winCool, isNight, 6, 10);
    const matGlassWarm = this._createFacadeMaterial(isDesert ? '#7c5d41' : (isCoastal ? '#f1f5f9' : '#242b38'), winWarm, isNight, 6, 8);
    const matStone     = this._createFacadeMaterial(isCoastal ? '#e2e8f0' : (isDesert ? '#c29b72' : '#3d4554'), winWarm, isNight, 5, 6);
    const matTerra     = this._createFacadeMaterial(isCoastal ? '#fda4af' : (isDesert ? '#b46947' : '#523438'), winWarm, isNight, 4, 5);
    const facades = [matGlassDark, matGlassWarm, matStone, matTerra];
    const trimDark = this._trackMat(new THREE.MeshStandardMaterial({ color: isCoastal ? 0xf8fafc : 0x334155, metalness: 0.48, roughness: 0.42 }));
    const trimAccent = this._trackMat(new THREE.MeshStandardMaterial({ color: isCyber ? 0x22d3ee : (isCoastal ? 0x0ea5e9 : 0x64748b), metalness: 0.6, roughness: 0.35 }));
    const debris = isCyber ? [0xe879f9, 0x22d3ee, 0x312e81] : [0x475569, 0x94a3b8, 0x1e293b];

    const ringCount = 42;
    for (let i = 0; i < ringCount; i++) {
      const isOuter = i % 2 === 1;
      const angle = (i / ringCount) * Math.PI * 2 + 0.05;
      const r = (isOuter ? 188 : 146) + ((i * 29) % 20) - 10;
      const x = Math.round(Math.cos(angle) * r);
      const z = Math.round(Math.sin(angle) * r);
      if (isCoastal && z > -24) continue;

      const arch = i % 5;
      const mat = facades[i % facades.length];
      if (arch === 0) {
        const baseH = 26 + ((i * 17) % 14), topH = 22 + ((i * 13) % 16);
        const base = this._addBox({ prefix: 'sky', x, y: baseH * 0.5, z, w: 22, h: baseH, d: 22, material: matGlassDark, cornice: true, corniceMat: trimDark, isBase: true, pilasters: true, type: 'skyscraper', hp: 85, debrisColors: debris, debrisCount: 10, points: 180 });
        this._addBox({ prefix: 'sky', x, y: baseH + topH * 0.5, z, w: 14, h: topH, d: 14, material: matGlassWarm, cornice: true, corniceMat: trimAccent, rooftop: true, spire: true, supportedBy: base, type: 'skyscraper', hp: 65, debrisColors: debris, debrisCount: 8, points: 180 });
      } else if (arch === 1) {
        const h = 28 + ((i * 23) % 22);
        const cyl = this._addCyl({ prefix: 'sky', x, y: h * 0.5, z, rTop: 7.5, rBot: 9.2, h, material: matStone, type: 'skyscraper', hp: 78, debrisColors: debris, debrisCount: 8, points: 170 });
        this._addDome({ prefix: 'sky', x, y: h, z, r: 7.2, material: trimAccent, supportedBy: cyl });
      } else if (arch === 2) {
        const w = 24 + (i % 6), d = 14 + (i % 4), h = 20 + ((i * 11) % 12);
        this._addBox({ prefix: 'sky', x, y: h * 0.5, z, w, h, d, material: matTerra, cornice: true, corniceMat: trimDark, rooftop: true, type: 'building', hp: 60, debrisColors: debris, debrisCount: 8, points: 140 });
      } else if (arch === 3) {
        const h = 36 + ((i * 19) % 20);
        this._addBox({ prefix: 'sky', x, y: h * 0.5, z, w: 18, h, d: 18, material: mat, cornice: true, corniceMat: trimAccent, rooftop: true, helipad: true, type: 'skyscraper', hp: 85, debrisColors: debris, debrisCount: 10, points: 200 });
      } else {
        const h = 34 + ((i * 15) % 24);
        const s1 = this._addBox({ prefix: 'sky', x, y: h * 0.5, z, w: 20, h, d: 12, material: matGlassDark, cornice: true, corniceMat: trimDark, isBase: true, type: 'skyscraper', hp: 80, debrisColors: debris, debrisCount: 9, points: 180 });
        this._addBox({ prefix: 'sky', x: x + (i % 2 === 0 ? 5 : -5), y: h + 7, z, w: 12, h: 14, d: 15, material: matGlassWarm, cornice: true, corniceMat: trimAccent, spire: i % 10 === 4, supportedBy: s1, type: 'skyscraper', hp: 50, debrisColors: debris, debrisCount: 7, points: 140 });
      }
    }
  }
}
