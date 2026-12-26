import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { getMapBlueprint } from './maps/index.js';

export const MAP_PRESETS = [
  { id: 'downtown',  name: 'Downtown Metropolis', badge: 'NIGHT',    accent: '#38bdf8', skyColor: 0x091326, fogColor: 0x0f1c33, fogDensity: 0.0020, ambientIntensity: 0.55, hemiSky: 0x3b82f6, hemiGround: 0x1e293b, hemiIntensity: 0.65, sunColor: 0xbfd9ff, sunIntensity: 1.05, isNight: true },
  { id: 'harbor',    name: 'Industrial Harbor',   badge: 'DUSK',     accent: '#f59e0b', skyColor: 0x2a1f1d, fogColor: 0x3d2e29, fogDensity: 0.0019, ambientIntensity: 0.58, hemiSky: 0xf59e0b, hemiGround: 0x27272a, hemiIntensity: 0.62, sunColor: 0xfdba74, sunIntensity: 1.55, isNight: false },
  { id: 'coastal',   name: 'Coastal Resort',      badge: 'DAY',      accent: '#0ea5e9', skyColor: 0x7dd3fc, fogColor: 0xbae6fd, fogDensity: 0.0013, ambientIntensity: 0.72, hemiSky: 0xe0f2fe, hemiGround: 0xf5deb3, hemiIntensity: 0.85, sunColor: 0xfff7ed, sunIntensity: 2.35, isNight: false },
  { id: 'cyberpunk', name: 'Cyberpunk Neon',      badge: 'NEON',     accent: '#e879f9', skyColor: 0x0b0718, fogColor: 0x150e2b, fogDensity: 0.0022, ambientIntensity: 0.48, hemiSky: 0x8b5cf6, hemiGround: 0x0f172a, hemiIntensity: 0.58, sunColor: 0x22d3ee, sunIntensity: 0.95, isNight: true },
  { id: 'desert',    name: 'Desert Military Base',badge: 'GOLDEN',   accent: '#f59e0b', skyColor: 0xc29b67, fogColor: 0xd9b382, fogDensity: 0.0015, ambientIntensity: 0.70, hemiSky: 0xfde68a, hemiGround: 0x78350f, hemiIntensity: 0.75, sunColor: 0xffedd5, sunIntensity: 2.25, isNight: false },
  { id: 'alpine',    name: 'Alpine Dam & Plant',  badge: 'TWILIGHT', accent: '#38bdf8', skyColor: 0x1e293b, fogColor: 0x334155, fogDensity: 0.0017, ambientIntensity: 0.58, hemiSky: 0x93c5fd, hemiGround: 0x1e3a2f, hemiIntensity: 0.68, sunColor: 0xe2e8f0, sunIntensity: 1.45, isNight: false },
];

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export class MapManager {
  constructor(scene, physicsWorld) {
    this.scene = scene; this.physicsWorld = physicsWorld;
    this.mapGroup = new THREE.Group(); this.vehicleGroup = new THREE.Group();
    this.scene.add(this.mapGroup); this.scene.add(this.vehicleGroup);
    this.disposableGeometries = []; this.disposableMaterials = []; this.disposableTextures = [];
    this.vehicles = []; this.policeBars = []; this.treeRecords = []; this._treeTrunks = null; this._treeFoliage = null; this.bridgeZones = []; this.bridgeSurfaces = []; this.solidColliders = []; this.oceanMeshes = []; this.lampLights = []; this.treeRecords = []; this._treeTrunks = null; this._treeFoliage = null; this._treeDummy = new THREE.Object3D(); this._glowTex = null;
    this.currentMapId = null; this.currentBlueprint = null; this._idSeq = 0; this._blinkTime = 0;
    this._facadeCache = new Map(); this._grassTex = null; this._helipadTex = null; this._hazardTex = null; this._sharedVeh = null;
  }
  _nextId(prefix) { this._idSeq += 1; return `${prefix}_${this._idSeq}`; }
  _trackGeo(g) { this.disposableGeometries.push(g); return g; }
  _trackMat(m) { this.disposableMaterials.push(m); return m; }
  _trackTex(t) { this.disposableTextures.push(t); return t; }
  getMinimapBlueprint() { return this.currentBlueprint; }

  _addStatic(geo, mat, x, y, z, rx = 0, ry = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry;
    m.receiveShadow = true; this.mapGroup.add(m); return m;
  }

  _getGrassTexture() {
    if (this._grassTex) return this._grassTex;
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d'), rand = seededRand(4219);
    ctx.fillStyle = '#2d521a'; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) {
      const x = rand() * 512, y = rand() * 512, r = 36 + rand() * 88;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, rand() > 0.45 ? 'rgba(72,118,36,0.28)' : 'rgba(22,46,12,0.30)');
      g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3);
    this._grassTex = tex; return tex;
  }

  _getHelipadTexture() {
    if (this._helipadTex) return this._helipadTex;
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1f2937'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(128, 128, 92, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#facc15'; ctx.fillRect(88, 72, 22, 112); ctx.fillRect(146, 72, 22, 112); ctx.fillRect(88, 117, 80, 22);
    const tex = this._trackTex(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
    this._helipadTex = tex; return tex;
  }

  _getHazardTexture() {
    if (this._hazardTex) return this._hazardTex;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#f59e0b'; ctx.fillRect(0, 48, 256, 32); ctx.fillStyle = '#18181b';
    for (let x = -32; x < 288; x += 32) { ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x + 16, 48); ctx.lineTo(x + 2, 80); ctx.lineTo(x - 14, 80); ctx.closePath(); ctx.fill(); }
    const tex = this._trackTex(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
    this._hazardTex = tex; return tex;
  }

    _getGlowTexture() {
    if (this._glowTex) return this._glowTex;
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(255,250,220,0.95)');
    g.addColorStop(0.28, 'rgba(255,232,165,0.58)');
    g.addColorStop(0.62, 'rgba(255,210,120,0.18)');
    g.addColorStop(1.0, 'rgba(255,200,100,0.0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const tex = this._trackTex(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    this._glowTex = tex;
    return tex;
  }

  _getFacadeMaterial(style, isNight) {
    const key = `${style}_${isNight ? 'n' : 'd'}`;
    if (this._facadeCache.has(key)) return this._facadeCache.get(key);
    const palettes = {
      glass: { base: isNight ? '#172334' : '#505b66', win: isNight ? ['#f5d28b', '#b8d8f8', '#dce9f7'] : ['#e0f2fe', '#93c5fd'], cols: 8, rows: 12 },
      slate: { base: isNight ? '#1e2736' : '#6c7680', win: isNight ? ['#e6ecf5', '#f5c97a'] : ['#dbeafe', '#f8fafc'], cols: 8, rows: 10 },
      brick: { base: isNight ? '#3b2422' : '#855140', win: isNight ? ['#fde68a', '#f59e0b'] : ['#e2e8f0', '#cbd5e1'], cols: 6, rows: 8 },
      neon:  { base: '#120d26', win: ['#e879f9', '#22d3ee', '#f472b6'], cols: 8, rows: 12, strip: '#22d3ee' },
      pastel:{ base: '#f1f5f9', win: ['#bae6fd', '#38bdf8', '#e0f2fe'], cols: 6, rows: 7 },
      industrial: { base: '#4a4e54', win: isNight ? ['#f59e0b', '#e2e8f0'] : ['#64748b', '#475569'], cols: 6, rows: 4 },
      barracks:   { base: '#8c7a62', win: ['#334155', '#475569'], cols: 5, rows: 3 },
      chalet:     { base: '#6e523a', win: ['#fde68a', '#fef3c7'], cols: 4, rows: 4 },
    };
    const p = palettes[style] || palettes.glass, w = 1024, h = 1024;
    const rand = seededRand(style.charCodeAt(0) * 991 + p.cols * 31 + (isNight ? 7 : 19));
    const cBase = document.createElement('canvas'); cBase.width = w; cBase.height = h; const bCtx = cBase.getContext('2d');
    const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h; const eCtx = cEm.getContext('2d');
    const cRough = document.createElement('canvas'); cRough.width = w; cRough.height = h; const rCtx = cRough.getContext('2d');
    bCtx.fillStyle = p.base; bCtx.fillRect(0, 0, w, h); eCtx.fillStyle = '#000'; eCtx.fillRect(0, 0, w, h); rCtx.fillStyle = '#d8d8d8'; rCtx.fillRect(0, 0, w, h);
    const cellW = w / p.cols, cellH = h / p.rows;
    for (let r = 0; r < p.rows; r++) {
      const floorLit = rand() > 0.56;
      bCtx.fillStyle = 'rgba(0,0,0,0.30)'; bCtx.fillRect(0, r * cellH, w, 6);
      for (let c = 0; c < p.cols; c++) {
        const px = Math.round(c * cellW + Math.max(6, cellW * 0.13)), py = Math.round(r * cellH + Math.max(8, cellH * 0.17));
        const pw = Math.round(cellW - Math.max(12, cellW * 0.26)), ph = Math.round(cellH - Math.max(16, cellH * 0.34));
        bCtx.fillStyle = 'rgba(0,0,0,0.52)'; bCtx.fillRect(px - 3, py - 4, pw + 6, ph + 7);
        bCtx.fillStyle = 'rgba(255,255,255,0.22)'; bCtx.fillRect(px - 4, py + ph + 1, pw + 8, 4);
        if (rand() < (isNight ? (floorLit ? 0.52 : 0.22) : 0.0)) {
          const wCol = p.win[Math.floor(rand() * p.win.length)];
          bCtx.fillStyle = wCol; bCtx.fillRect(px, py, pw, ph); eCtx.save(); eCtx.shadowColor = wCol; eCtx.shadowBlur = isNight ? 18 : 10; eCtx.fillStyle = wCol; eCtx.fillRect(px + 1, py + 1, pw - 2, ph - 2); eCtx.restore();
        } else {
          const gg = bCtx.createLinearGradient(px, py, px, py + ph);
          if (isNight) { gg.addColorStop(0, '#1c2b44'); gg.addColorStop(1, '#070b14'); } else { gg.addColorStop(0, '#85bce8'); gg.addColorStop(1, '#1b3552'); }
          bCtx.fillStyle = gg; bCtx.fillRect(px, py, pw, ph);
        }
        bCtx.fillStyle = 'rgba(0,0,0,0.40)'; bCtx.fillRect(px, py, pw, 5);
        rCtx.fillStyle = '#202020'; rCtx.fillRect(px, py, pw, ph);
      }
    }
    if (p.strip && isNight) { bCtx.fillStyle = p.strip; bCtx.fillRect(0, 0, w, 14); eCtx.fillStyle = p.strip; eCtx.fillRect(0, 0, w, 14); }
    const baseTex = this._trackTex(new THREE.CanvasTexture(cBase)); baseTex.colorSpace = THREE.SRGBColorSpace; baseTex.anisotropy = 4;
    const emTex = this._trackTex(new THREE.CanvasTexture(cEm)); emTex.colorSpace = THREE.SRGBColorSpace; emTex.anisotropy = 4;
    const roughTex = this._trackTex(new THREE.CanvasTexture(cRough));
    const mat = this._trackMat(new THREE.MeshStandardMaterial({
      map: baseTex, emissiveMap: emTex, emissive: 0xffffff, emissiveIntensity: isNight ? 1.85 : 0.48,
      roughnessMap: roughTex, roughness: 1.0, metalness: style === 'glass' ? 0.42 : 0.20,
    }));
    this._facadeCache.set(key, mat); return mat;
  }

  _addBox(cfg) {
    const group = new THREE.Group();
    const mainMesh = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d)), cfg.material);
    mainMesh.castShadow = true; mainMesh.receiveShadow = true; group.add(mainMesh);
    if (cfg.cornice) {
      const cap = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 1.1, 1.1, cfg.d + 1.1)), cfg.corniceMat || cfg.material);
      cap.position.y = cfg.h * 0.5 + 0.35;
      group.add(cap);
    }
    if ((cfg.type || 'building') === 'building' && cfg.w >= 14 && cfg.d >= 14) {
      const trimMat = cfg.corniceMat || cfg.material;
      if (cfg.y - cfg.h * 0.5 <= 1.2) {
        const podium = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 1.6, 2.2, cfg.d + 1.6)), trimMat);
        podium.position.y = -cfg.h * 0.5 + 1.1;
        group.add(podium);
      }
      const pGeo = this._trackGeo(new THREE.BoxGeometry(0.95, cfg.h, 0.95));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const fin = new THREE.Mesh(pGeo, trimMat);
          fin.position.set(sx * (cfg.w * 0.5 + 0.05), 0, sz * (cfg.d * 0.5 + 0.05));
          group.add(fin);
        }
      }
    }
    if (cfg.helipad) {
      const pad = new THREE.Mesh(this._trackGeo(new THREE.PlaneGeometry(Math.min(cfg.w, cfg.d) * 0.72, Math.min(cfg.w, cfg.d) * 0.72)), this._trackMat(new THREE.MeshStandardMaterial({ map: this._getHelipadTexture(), roughness: 0.8 })));
      pad.rotation.x = -Math.PI / 2; pad.position.y = cfg.h * 0.5 + 0.82; group.add(pad);
    }
    if (cfg.rooftop) {
      const hvac = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w * 0.28, 2.2, cfg.d * 0.26)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.4 })));
      hvac.position.set(cfg.w * 0.18, cfg.h * 0.5 + 1.1, -cfg.d * 0.14); group.add(hvac);
    }
    if (cfg.spire) {
      const sp = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.18, 0.65, 16, 6)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.25 })));
      sp.position.y = cfg.h * 0.5 + 8.5; group.add(sp);
      const beacon = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.75, 8, 8)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
      beacon.position.y = cfg.h * 0.5 + 16.5; group.add(beacon);
    }
    group.position.set(cfg.x, cfg.y, cfg.z); this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'blk');
    this.physicsWorld.registerStructure({ id, mesh: mainMesh, type: cfg.type || 'building', size: { x: cfg.w, y: cfg.h, z: cfg.d }, position: { x: cfg.x, y: cfg.y, z: cfg.z }, hp: cfg.hp ?? 80, impulseThreshold: cfg.impulseThreshold ?? 42, debrisColors: cfg.debrisColors || [0x64748b, 0x94a3b8], debrisCount: cfg.debrisCount ?? 10, supportedBy: cfg.supportedBy || null, points: cfg.points ?? 150, explosive: Boolean(cfg.explosive), explosionRadius: cfg.explosionRadius ?? 26, explosionDamage: cfg.explosionDamage ?? 160 });
    const reg = this.physicsWorld.structures.get(id); if (reg) reg.mesh = group; if (cfg.type !== "bridge") { this.solidColliders.push({ id, minX: cfg.x - cfg.w * 0.5, maxX: cfg.x + cfg.w * 0.5, minY: cfg.y - cfg.h * 0.5, maxY: cfg.y + cfg.h * 0.5, minZ: cfg.z - cfg.d * 0.5, maxZ: cfg.z + cfg.d * 0.5 }); }
    return id;
  }

  _addCyl(cfg) {
    const rTop = cfg.rTop ?? cfg.r, rBot = cfg.rBot ?? cfg.r;
    const mat = cfg.explosive ? this._trackMat(new THREE.MeshStandardMaterial({ map: this._getHazardTexture(), roughness: 0.45, metalness: 0.35 })) : cfg.material;
    const group = new THREE.Group(), mesh = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(rTop, rBot, cfg.h, 16)), mat);
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); group.position.set(cfg.x, cfg.y, cfg.z); this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'cyl');
    this.physicsWorld.registerStructure({ id, mesh, type: cfg.type || 'tank', size: { x: rBot * 2, y: cfg.h, z: rBot * 2 }, position: { x: cfg.x, y: cfg.y, z: cfg.z }, hp: cfg.hp ?? 55, impulseThreshold: 36, debrisColors: cfg.debrisColors || [0xe2e8f0, 0xf59e0b, 0xdc2626], debrisCount: 10, supportedBy: cfg.supportedBy || null, points: cfg.points ?? 160, explosive: Boolean(cfg.explosive), explosionRadius: 28, explosionDamage: 180 });
    const reg = this.physicsWorld.structures.get(id); if (reg) reg.mesh = group; this.solidColliders.push({ id, minX: cfg.x - rBot, maxX: cfg.x + rBot, minY: cfg.y - cfg.h * 0.5, maxY: cfg.y + cfg.h * 0.5, minZ: cfg.z - rBot, maxZ: cfg.z + rBot });
    return id;
  }

  _addDome(cfg) {
    const group = new THREE.Group(), mesh = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(cfg.r, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2)), cfg.material);
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); group.position.set(cfg.x, cfg.y, cfg.z); this.mapGroup.add(group);
    const id = this._nextId(cfg.prefix || 'dome');
    this.physicsWorld.registerStructure({ id, mesh, type: 'building', size: { x: cfg.r * 2, y: cfg.r, z: cfg.r * 2 }, position: { x: cfg.x, y: cfg.y + cfg.r * 0.4, z: cfg.z }, hp: cfg.hp ?? 75, debrisColors: [0x94a3b8, 0x334155], debrisCount: 8, supportedBy: cfg.supportedBy || null, points: 180 });
    const reg = this.physicsWorld.structures.get(id); if (reg) reg.mesh = group; return id;
  }

  
  _getGreenBeltAssets() {
    if (this._gbCache && this._gbMapKey === this.currentMapId) return this._gbCache;
    const isDesert = this.currentMapId === 'desert';
    const isCyber = this.currentMapId === 'cyberpunk';
    const isAlpine = this.currentMapId === 'alpine';
    const curbHex = isDesert ? 0xa8a29e : isCyber ? 0x334155 : 0x94a3b8;
    const grassHex = isDesert ? 0x6b8e4e : isCyber ? 0x15803d : isAlpine ? 0x1e6b52 : 0x2f855a;
    const hedgeHex = isDesert ? 0x4f772d : isCyber ? 0x16a34a : isAlpine ? 0x166534 : 0x22543d;
    const bloomPalette = isCyber ? [0x38bdf8, 0xe879f9, 0xfef08a] : isDesert ? [0xfbbf24, 0xfb923c, 0xfef3c7] : [0xfef08a, 0xfb7185, 0xf8fafc];
    this._gbMapKey = this.currentMapId;
    this._gbCache = {
      curbMat: this._trackMat(new THREE.MeshStandardMaterial({ color: curbHex, roughness: 0.92 })),
      grassMat: this._trackMat(new THREE.MeshStandardMaterial({ color: grassHex, roughness: 0.95 })),
      hedgeMat: this._trackMat(new THREE.MeshStandardMaterial({ color: hedgeHex, roughness: 0.9 })),
      bloomMats: bloomPalette.map((c) => this._trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }))),
      hedgeGeo: this._trackGeo(new THREE.BoxGeometry(1.6, 0.95, 1.6)),
      bloomGeo: this._trackGeo(new THREE.SphereGeometry(0.32, 6, 5)),
    };
    return this._gbCache;
  }

  _addGreenBelt(b, baseY = 0) {
    const seed = Math.abs(Math.round((b.x || 0) * 3 + (b.z || 0) * 7));
    if (seed % 9 > 4) return;
    const assets = this._getGreenBeltAssets();
    const w = b.w || 26, d = b.d || 26, beltW = 2.4, gap = 0.55;
    const curbH = 0.36, grassH = 0.44;
    const grp = new THREE.Group();
    grp.position.set(b.x, 0, b.z);
    const sides = [
      { id: 0, sx: w + (beltW + gap) * 2, sz: beltW, px: 0, pz: d * 0.5 + gap + beltW * 0.5, alongX: true },
      { id: 1, sx: w + (beltW + gap) * 2, sz: beltW, px: 0, pz: -(d * 0.5 + gap + beltW * 0.5), alongX: true },
      { id: 2, sx: beltW, sz: d + gap * 2, px: w * 0.5 + gap + beltW * 0.5, pz: 0, alongX: false },
      { id: 3, sx: beltW, sz: d + gap * 2, px: -(w * 0.5 + gap + beltW * 0.5), pz: 0, alongX: false },
    ];
    const skipSide = (seed % 3 === 0) ? (seed % 4) : -1;
    sides.forEach((s) => {
      if (s.id === skipSide) return;
      const curb = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(s.sx, curbH, s.sz)), assets.curbMat);
      curb.position.set(s.px, baseY + curbH * 0.5, s.pz); curb.receiveShadow = true; grp.add(curb);
      const turf = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(Math.max(0.8, s.sx - 0.38), grassH, Math.max(0.8, s.sz - 0.38))), assets.grassMat);
      turf.position.set(s.px, baseY + grassH * 0.5, s.pz); turf.receiveShadow = true; grp.add(turf);
      const len = s.alongX ? s.sx : s.sz;
      const count = Math.max(2, Math.floor(len / 6.5));
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * (len - 3.6);
        const hx = s.alongX ? s.px + t : s.px, hz = s.alongX ? s.pz : s.pz + t;
        const hedge = new THREE.Mesh(assets.hedgeGeo, assets.hedgeMat);
        hedge.scale.set(s.alongX ? 1.15 : 0.72, 0.75 + ((seed + i) % 3) * 0.16, s.alongX ? 0.72 : 1.15);
        hedge.position.set(hx, baseY + grassH + 0.36, hz); hedge.castShadow = true; grp.add(hedge);
        if ((seed + i) % 2 === 0) {
          const bloom = new THREE.Mesh(assets.bloomGeo, assets.bloomMats[(seed + i) % assets.bloomMats.length]);
          bloom.position.set(hx + (s.alongX ? 0.45 : 0), baseY + grassH + 0.62, hz + (s.alongX ? 0 : 0.45));
          grp.add(bloom);
        }
      }
    });
    this.mapGroup.add(grp);
  }

  _addSlicedStack(cfg, slices = 3) {
    const n = Math.max(1, Math.min(5, slices));
    const sliceH = cfg.h / n;
    const baseBottom = cfg.y - cfg.h * 0.5;
    let prevId = cfg.supportedBy || null;
    for (let i = 0; i < n; i++) {
      const sy = baseBottom + sliceH * (i + 0.5);
      const isTop = i === n - 1;
      prevId = this._addBox({
        prefix: cfg.prefix || 'bld',
        x: cfg.x,
        y: sy,
        z: cfg.z,
        w: cfg.w,
        h: sliceH,
        d: cfg.d,
        material: cfg.material,
        cornice: isTop && cfg.cornice,
        corniceMat: cfg.corniceMat,
        rooftop: isTop && cfg.rooftop,
        helipad: isTop && cfg.helipad,
        spire: isTop && cfg.spire,
        hp: Math.max(24, Math.round((cfg.hp ?? 80) / Math.max(1.6, n * 0.65))),
        points: Math.max(30, Math.round((cfg.points ?? 150) / n)),
        debrisColors: cfg.debrisColors,
        debrisCount: Math.max(6, Math.round((cfg.debrisCount ?? 10) * 0.8)),
        supportedBy: prevId,
      });
    }
    return prevId;
  }

  _buildModularBuilding(b, palette, isNight) {
    const baseY = b.y || 0, mat = this._getFacadeMaterial(b.style || 'glass', isNight);
    const trim = this._trackMat(new THREE.MeshStandardMaterial({ color: palette.trim || 0x475569, metalness: 0.42, roughness: 0.45 }));
    const debris = palette.debris || [0x475569, 0x94a3b8];
    if (b.shape === 'cyl') {
      const id = this._addCyl({ prefix: 'bld', x: b.x, y: baseY + b.h * 0.5, z: b.z, rTop: b.w * 0.44, rBot: b.w * 0.48, h: b.h, material: mat, hp: b.hp, points: b.points, debrisColors: debris });
      if (b.dome) this._addDome({ prefix: 'bdome', x: b.x, y: baseY + b.h, z: b.z, r: b.w * 0.42, material: trim, supportedBy: id }); return;
    }
    this._addGreenBelt(b, baseY);
    if (b.shape === 'stepped') {
      const h1 = b.h * 0.58, h2 = b.h * 0.42;
      const base = this._addSlicedStack({ prefix: 'bld', x: b.x, y: baseY + h1 * 0.5, z: b.z, w: b.w, h: h1, d: b.d, material: mat, cornice: true, corniceMat: trim, hp: b.hp, points: Math.round(b.points * 0.55), debrisColors: debris }, h1 >= 28 ? 3 : 2);
      this._addSlicedStack({ prefix: 'bld', x: b.x, y: baseY + h1 + h2 * 0.5, z: b.z, w: b.w * 0.66, h: h2, d: b.d * 0.66, material: mat, cornice: true, corniceMat: trim, rooftop: b.rooftop, helipad: b.helipad, spire: b.spire, supportedBy: base, hp: Math.round(b.hp * 0.7), points: Math.round(b.points * 0.45), debrisColors: debris }, h2 >= 22 ? 2 : 1); return;
    }
    if (b.shape === 'lshape') {
      const base = this._addBox({ prefix: 'bld', x: b.x - b.w * 0.14, y: baseY + b.h * 0.5, z: b.z, w: b.w * 0.68, h: b.h, d: b.d, material: mat, cornice: true, corniceMat: trim, rooftop: b.rooftop, hp: b.hp, points: b.points, debrisColors: debris });
      this._addBox({ prefix: 'bld', x: b.x + b.w * 0.28, y: baseY + b.h * 0.34, z: b.z + b.d * 0.16, w: b.w * 0.42, h: b.h * 0.68, d: b.d * 0.58, material: mat, cornice: true, corniceMat: trim, supportedBy: base, hp: Math.round(b.hp * 0.6), points: 90, debrisColors: debris }); return;
    }
    if (b.shape === 'ushape') {
      const wSide = b.w * 0.30;
      const base = this._addBox({ prefix: 'bld', x: b.x, y: baseY + b.h * 0.4, z: b.z - b.d * 0.28, w: b.w, h: b.h * 0.8, d: b.d * 0.38, material: mat, cornice: true, corniceMat: trim, hp: b.hp, points: b.points, debrisColors: debris });
      this._addBox({ prefix: 'bld', x: b.x - b.w * 0.35, y: baseY + b.h * 0.5, z: b.z + b.d * 0.1, w: wSide, h: b.h, d: b.d * 0.68, material: mat, cornice: true, corniceMat: trim, supportedBy: base, hp: Math.round(b.hp * 0.55), points: 80, debrisColors: debris });
      this._addBox({ prefix: 'bld', x: b.x + b.w * 0.35, y: baseY + b.h * 0.5, z: b.z + b.d * 0.1, w: wSide, h: b.h, d: b.d * 0.68, material: mat, cornice: true, corniceMat: trim, supportedBy: base, hp: Math.round(b.hp * 0.55), points: 80, debrisColors: debris }); return;
    }
    if (b.shape === 'angled') {
      const base = this._addBox({ prefix: 'bld', x: b.x, y: baseY + b.h * 0.38, z: b.z, w: b.w, h: b.h * 0.76, d: b.d * 0.85, material: mat, cornice: true, corniceMat: trim, hp: b.hp, points: b.points, debrisColors: debris });
      this._addBox({ prefix: 'bld', x: b.x + 3.5, y: baseY + b.h * 0.86, z: b.z - 2.5, w: b.w * 0.58, h: b.h * 0.28, d: b.d * 0.58, material: mat, cornice: true, corniceMat: trim, spire: b.spire, supportedBy: base, hp: Math.round(b.hp * 0.45), points: 80, debrisColors: debris }); return;
    }
    const slices = b.h >= 65 ? 5 : b.h >= 44 ? 4 : b.h >= 26 ? 3 : 2;
    const id = this._addSlicedStack({ prefix: 'bld', x: b.x, y: baseY + b.h * 0.5, z: b.z, w: b.w, h: b.h, d: b.d, material: mat, cornice: true, corniceMat: trim, rooftop: b.rooftop, helipad: b.helipad, spire: b.spire, hp: b.hp, points: b.points, debrisColors: debris }, slices);
    if (b.dome) this._addDome({ prefix: 'bdome', x: b.x, y: baseY + b.h, z: b.z, r: Math.min(b.w, b.d) * 0.36, material: trim, supportedBy: id });
  }

  _buildBridge(br) {
    const dx = br.x2 - br.x1, dz = br.z2 - br.z1, len = Math.hypot(dx, dz);
    const cx = (br.x1 + br.x2) * 0.5, cz = (br.z1 + br.z2) * 0.5, alongX = Math.abs(dx) >= Math.abs(dz);
    const deckMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.25 }));
    const frameMat = this._trackMat(new THREE.MeshStandardMaterial({ color: br.color || 0x475569, roughness: 0.48, metalness: 0.55 }));
    const cableMat = this._trackMat(new THREE.MeshStandardMaterial({ color: br.cableColor || 0x38bdf8, emissive: br.cableColor || 0x38bdf8, emissiveIntensity: 0.35, roughness: 0.3 }));
    const id = this._addBox({ prefix: 'brg', x: cx, y: br.y, z: cz, w: alongX ? len : br.w, h: 1.6, d: alongX ? br.w : len, material: deckMat, type: 'bridge', hp: 110, points: 260, debrisColors: [br.color || 0x475569, 0x334155] });
    const decorGroup = new THREE.Group();
    const pCount = Math.max(2, Math.floor(len / 34));
    for (let i = 0; i <= pCount; i++) {
      const f = i / pCount, px = br.x1 + dx * f, pz = br.z1 + dz * f, pH = br.y + 8;
      const pillar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? 3.2 : br.w * 0.9, pH, alongX ? br.w * 0.9 : 3.2)), frameMat);
      pillar.position.set(px, br.y - pH * 0.5 - 0.6, pz); decorGroup.add(pillar);
      if ((br.style === 'suspension' || br.style === 'red' || br.style === 'truss') && (i === 1 || i === pCount - 1)) {
        const towerH = br.style === 'red' ? 28 : 22, off = br.w * 0.46;
        [-off, off].forEach((o) => {
          const leg = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.2, towerH, 2.2)), frameMat);
          leg.position.set(px + (alongX ? 0 : o), br.y + towerH * 0.5, pz + (alongX ? o : 0)); decorGroup.add(leg);
        });
        const beam = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? 2.4 : br.w, 2.2, alongX ? br.w : 2.4)), frameMat);
        beam.position.set(px, br.y + towerH - 2, pz); decorGroup.add(beam);
      }
    }
    [-br.w * 0.48, br.w * 0.48].forEach((o) => {
      const rail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? len : 0.65, 1.1, alongX ? 0.65 : len)), cableMat);
      rail.position.set(cx + (alongX ? 0 : o), br.y + 1.35, cz + (alongX ? o : 0)); decorGroup.add(rail);
    });
    this.mapGroup.add(decorGroup);
    const rampLen = br.rampLen || 18, deckTopY = br.y + 0.8, landY = 0.08;
    const rdy = deckTopY - landY, slopeLen = Math.hypot(rampLen, rdy), rAngle = Math.atan2(rdy, rampLen);
    const addRamp = (endX, endZ, sign) => {
      const rMesh = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? slopeLen : br.w, 1.0, alongX ? br.w : slopeLen)), deckMat);
      rMesh.position.set(alongX ? endX + sign * rampLen * 0.5 : endX, (deckTopY + landY) * 0.5 - 0.35, alongX ? endZ : endZ + sign * rampLen * 0.5);
      if (alongX) rMesh.rotation.z = sign * rAngle; else rMesh.rotation.x = -sign * rAngle;
      rMesh.receiveShadow = true; decorGroup.add(rMesh);
    };
    if (alongX) { addRamp(Math.min(br.x1, br.x2), cz, -1); addRamp(Math.max(br.x1, br.x2), cz, 1); }
    else { addRamp(cx, Math.min(br.z1, br.z2), -1); addRamp(cx, Math.max(br.z1, br.z2), 1); }
    const _zone = {
      ids: [id], decorGroup, dropped: false,
      minX: Math.min(br.x1, br.x2) - br.w * 0.55, maxX: Math.max(br.x1, br.x2) + br.w * 0.55,
      minZ: Math.min(br.z1, br.z2) - br.w * 0.55, maxZ: Math.max(br.z1, br.z2) + br.w * 0.55,
    };
    this.bridgeZones.push(_zone);
    this.bridgeSurfaces.push({
      zone: _zone, alongX,
      minA: alongX ? Math.min(br.x1, br.x2) : Math.min(br.z1, br.z2),
      maxA: alongX ? Math.max(br.x1, br.x2) : Math.max(br.z1, br.z2),
      centerB: alongX ? cz : cx, halfW: br.w * 0.55, rampLen, deckTopY, landY,
    });
  }

  _getSurfaceElevation(x, z, fallbackY = 0.22) {
    for (let i = 0; i < this.bridgeSurfaces.length; i++) {
      const bs = this.bridgeSurfaces[i];
      if (bs.zone.dropped) continue;
      const a = bs.alongX ? x : z, b = bs.alongX ? z : x;
      if (Math.abs(b - bs.centerB) > bs.halfW) continue;
      if (a >= bs.minA && a <= bs.maxA) return bs.deckTopY;
      if (a >= bs.minA - bs.rampLen && a < bs.minA) return THREE.MathUtils.lerp(bs.landY, bs.deckTopY, (a - (bs.minA - bs.rampLen)) / bs.rampLen);
      if (a > bs.maxA && a <= bs.maxA + bs.rampLen) return THREE.MathUtils.lerp(bs.landY, bs.deckTopY, 1 - (a - bs.maxA) / bs.rampLen);
    }
    return fallbackY;
  }

  _resolveVehicleBuildingCollision(v) {
    const halfCar = v.kind === 'truck' ? 2.6 : 2.1;
    let px = v.group.position.x, pz = v.group.position.z, hit = false;
    for (let i = 0; i < this.solidColliders.length; i++) {
      const c = this.solidColliders[i];
      const st = this.physicsWorld.structures.get(c.id);
      if (st && st.destroyed) continue;
      const minX = c.minX - halfCar, maxX = c.maxX + halfCar, minZ = c.minZ - halfCar, maxZ = c.maxZ + halfCar;
      if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
        const penL = px - minX, penR = maxX - px, penT = pz - minZ, penB = maxZ - pz;
        const m = Math.min(penL, penR, penT, penB);
        if (m === penL) px = minX; else if (m === penR) px = maxX; else if (m === penT) pz = minZ; else pz = maxZ;
        hit = true;
      }
    }
    if (hit) { v.group.position.x = px; v.group.position.z = pz; v.driveSpeed = -(v.driveSpeed || 0) * 0.25; }
  }

  _buildLandmark(lm, palette, isNight) {
    const baseY = lm.y || 0, mat = this._trackMat(new THREE.MeshStandardMaterial({ color: lm.color || 0x475569, roughness: 0.52, metalness: 0.42 }));
    if (lm.kind === 'stadium') { this._addCyl({ prefix: 'stad', x: lm.x, y: baseY + lm.h * 0.5, z: lm.z, rTop: lm.r, rBot: lm.r * 0.92, h: lm.h, material: mat, hp: lm.hp || 180, points: 400 }); return; }
    if (lm.kind === 'dome') { const b = this._addBox({ prefix: 'lmb', x: lm.x, y: baseY + lm.h * 0.4, z: lm.z, w: lm.w, h: lm.h * 0.8, d: lm.d, material: this._getFacadeMaterial('slate', isNight), cornice: true, corniceMat: mat, hp: lm.hp || 140, points: 320 }); this._addDome({ prefix: 'lmd', x: lm.x, y: baseY + lm.h * 0.8, z: lm.z, r: lm.r, material: mat, supportedBy: b }); return; }
    if (lm.kind === 'lighthouse') { const lh = this._addCyl({ prefix: 'lht', x: lm.x, y: baseY + lm.h * 0.5, z: lm.z, rTop: 2.8, rBot: lm.r, h: lm.h, material: mat, hp: lm.hp || 100, points: 300 }); this._addDome({ prefix: 'lhd', x: lm.x, y: baseY + lm.h, z: lm.z, r: 3.1, material: this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a })), supportedBy: lh }); return; }
    if (lm.kind === 'arcology') { const b1 = this._addBox({ prefix: 'arc', x: lm.x, y: baseY + lm.h * 0.35, z: lm.z, w: lm.w, h: lm.h * 0.7, d: lm.d, material: this._getFacadeMaterial('neon', true), cornice: true, corniceMat: this._trackMat(new THREE.MeshBasicMaterial({ color: 0x22d3ee })), hp: lm.hp || 200, points: 450 }); this._addBox({ prefix: 'arc', x: lm.x, y: baseY + lm.h * 0.82, z: lm.z, w: lm.w * 0.58, h: lm.h * 0.36, d: lm.d * 0.58, material: this._getFacadeMaterial('neon', true), spire: true, supportedBy: b1, hp: 110, points: 280 }); return; }
    if (lm.kind === 'crane') { const cMat = this._trackMat(new THREE.MeshStandardMaterial({ color: lm.color || 0xea580c, metalness: 0.55, roughness: 0.4 })); const b = this._addBox({ prefix: 'crn', x: lm.x, y: baseY + lm.h * 0.5, z: lm.z, w: 6, h: lm.h, d: 6, material: cMat, hp: lm.hp || 70, points: 200 }); this._addBox({ prefix: 'crn', x: lm.x, y: baseY + lm.h - 4, z: lm.z + 10, w: 4, h: 3.2, d: 34, material: cMat, supportedBy: b, hp: 40, points: 100 }); return; }
    if (lm.kind === 'ship') { const h = this._addBox({ prefix: 'shp', x: lm.x, y: baseY + 4, z: lm.z, w: lm.w, h: 9, d: lm.d, material: mat, hp: lm.hp || 120, points: 320 }); this._addBox({ prefix: 'shp', x: lm.x - lm.w * 0.25, y: baseY + 13, z: lm.z, w: 14, h: 12, d: lm.d * 0.72, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })), supportedBy: h, hp: 60, points: 140 }); return; }
    if (lm.kind === 'pier') { this._addStatic(this._trackGeo(new THREE.BoxGeometry(lm.w, lm.h, lm.d)), mat, lm.x, baseY + lm.h * 0.5 - 0.3, lm.z); return; }
    if (lm.kind === 'control_tower') { const s = this._addBox({ prefix: 'ctw', x: lm.x, y: baseY + lm.h * 0.42, z: lm.z, w: 10, h: lm.h * 0.84, d: 10, material: mat, hp: lm.hp || 110, points: 280 }); this._addBox({ prefix: 'ctw', x: lm.x, y: baseY + lm.h * 0.9, z: lm.z, w: 18, h: 8, d: 18, material: this._getFacadeMaterial('glass', false), supportedBy: s, hp: 60, points: 140 }); return; }
    if (lm.kind === 'hangar' || lm.kind === 'dam_wall' || lm.kind === 'turbine_plant' || lm.kind === 'power_tower') { this._addBox({ prefix: lm.kind.slice(0, 3), x: lm.x, y: baseY + lm.h * 0.5 - (lm.kind === 'dam_wall' ? 1 : 0), z: lm.z, w: lm.w, h: lm.h, d: lm.d, material: lm.kind === 'turbine_plant' ? this._getFacadeMaterial('industrial', isNight) : mat, hp: lm.hp || 120, points: lm.kind === 'dam_wall' ? 600 : 240 }); return; }
    if (lm.kind === 'radar') { const b = this._addCyl({ prefix: 'rad', x: lm.x, y: baseY + 8, z: lm.z, rTop: 5, rBot: 6, h: 16, material: mat, hp: lm.hp || 80, points: 190 }); this._addDome({ prefix: 'rad', x: lm.x, y: baseY + 16, z: lm.z, r: lm.r, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })), supportedBy: b }); }
  }

  _buildBoundaries(b) {
    if (!b || b.kind === 'ocean') return;
    const mat = this._trackMat(new THREE.MeshStandardMaterial({ color: b.color || 0x1f2937, roughness: 0.92 }));
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, x = Math.cos(a) * b.r, z = Math.sin(a) * b.r, h = b.h * (0.65 + ((i * 19) % 10) * 0.08);
      const geo = b.kind === 'mountains' ? new THREE.ConeGeometry(54 + (i % 3) * 16, h, 7) : b.kind === 'mesa' ? new THREE.CylinderGeometry(34 + (i % 3) * 8, 52 + (i % 3) * 12, h, 7) : new THREE.BoxGeometry(36, h, 36);
      const m = new THREE.Mesh(this._trackGeo(geo), mat); m.position.set(x, h * 0.5 - (b.kind === 'mountains' ? 6 : 2), z); this.mapGroup.add(m);
    }
  }

  _buildInstancedProps(bp) {
    const dummy = new THREE.Object3D();
    if (bp.props.trees?.length) {
      const trunks = new THREE.InstancedMesh(this._trackGeo(new THREE.CylinderGeometry(0.35, 0.55, 5.5, 6)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x422a1b, roughness: 0.95 })), bp.props.trees.length);
      const foliage = new THREE.InstancedMesh(this._trackGeo(new THREE.DodecahedronGeometry(3.2, 1)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x2d5a27, roughness: 0.88 })), bp.props.trees.length);
      this._treeTrunks = trunks;
      this._treeFoliage = foliage;
      this.treeRecords = [];
      bp.props.trees.forEach(([x, z, kind, s, y], i) => {
        const by = y || 0;
        this.treeRecords.push({ i, x, y: by, z, kind, s, knocked: false, tilt: 0, targetTilt: 0, dirX: 1, dirZ: 0 });
        dummy.position.set(x, by + 2.75 * s, z); dummy.scale.set(s, s, s); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, by + (kind === 'pine' ? 6.5 : 5.8) * s, z); dummy.scale.set(s * (kind === 'pine' ? 0.72 : 1.0), s * (kind === 'pine' ? 1.45 : 0.92), s * (kind === 'pine' ? 0.72 : 1.0)); dummy.updateMatrix(); foliage.setMatrixAt(i, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      foliage.instanceMatrix.needsUpdate = true;
      this.mapGroup.add(trunks); this.mapGroup.add(foliage);
    }
    if (bp.props.containers?.length) {
      const inst = new THREE.InstancedMesh(this._trackGeo(new THREE.BoxGeometry(12, 3.0, 5.2)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35 })), bp.props.containers.length);
      const c = new THREE.Color();
      bp.props.containers.forEach(([x, z, rot, col, y], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix); inst.setColorAt(i, c.setHex(col)); });
      inst.instanceColor.needsUpdate = true; this.mapGroup.add(inst);
    }
    if (bp.props.lamps?.length) {
      const poles = new THREE.InstancedMesh(this._trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 9.5, 6)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 })), bp.props.lamps.length);
      const bulbs = new THREE.InstancedMesh(this._trackGeo(new THREE.SphereGeometry(0.65, 8, 8)), this._trackMat(new THREE.MeshBasicMaterial({ color: bp.id === 'cyberpunk' ? 0xe879f9 : 0xfef08a })), bp.props.lamps.length);
      bp.props.lamps.forEach(([x, z, y], i) => { dummy.position.set(x, (y || 0) + 4.75, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix); dummy.position.set(x, (y || 0) + 9.6, z); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix); });
      this.mapGroup.add(poles); this.mapGroup.add(bulbs);
      {
        const lampHex = bp.id === 'cyberpunk' ? 0x22d3ee : 0xffe49e;
        const isLit = bp.isNight || bp.id === 'harbor' || bp.id === 'alpine';
        const glowTex = this._getGlowTexture();
        const poolGeo = this._trackGeo(new THREE.PlaneGeometry(14, 14)); poolGeo.rotateX(-Math.PI / 2);
        const poolMat = this._trackMat(new THREE.MeshBasicMaterial({ map: glowTex, color: lampHex, transparent: true, opacity: isLit ? 0.46 : 0.14, blending: THREE.AdditiveBlending, depthWrite: false }));
        const pools = new THREE.InstancedMesh(poolGeo, poolMat, bp.props.lamps.length);
        const spMat = this._trackMat(new THREE.SpriteMaterial({ map: glowTex, color: lampHex, transparent: true, opacity: isLit ? 0.85 : 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        bp.props.lamps.forEach(([lx, lz, ly], li) => {
          const by = ly || 0;
          dummy.position.set(lx, by + 0.18, lz); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
          pools.setMatrixAt(li, dummy.matrix);
          const halo = new THREE.Sprite(spMat); halo.position.set(lx, by + 9.6, lz);
          halo.scale.set(isLit ? 7.5 : 4.2, isLit ? 7.5 : 4.2, 1); this.mapGroup.add(halo);
        });
        this.mapGroup.add(pools);
        if (isLit) {
          const step = Math.max(1, Math.floor(bp.props.lamps.length / 3));
          for (let k = 0; k < 3 && k * step < bp.props.lamps.length; k++) {
            const [lx, lz, ly] = bp.props.lamps[k * step];
            const pl = new THREE.PointLight(lampHex, bp.isNight ? 38 : 22, 68, 1.5);
            pl.position.set(lx, (ly || 0) + 10.5, lz); this.mapGroup.add(pl); this.lampLights.push(pl);
          }
        }
      }
    }
    (bp.props.billboards || []).forEach(([x, z, rot, col, y]) => {
      const boardY = Math.max(11, Math.min(26, y || 16));
      const frameW = 16.8, frameH = 8.2;
      const legH = Math.max(2, boardY - frameH * 0.5 + 0.25);
      const legOffX = frameW * 0.34;
      const grp = new THREE.Group();
      grp.position.set(x, 0, z); grp.rotation.y = rot || 0;
      const steelMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.72 }));
      const footMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.1 }));
      const screenMat = this._trackMat(new THREE.MeshBasicMaterial({ color: col }));
      const trimMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      [-legOffX, legOffX].forEach((lx) => {
        const foot = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.0, 0.9, 2.0)), footMat);
        foot.position.set(lx, 0.45, 0); foot.receiveShadow = true; grp.add(foot);
        const leg = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.42, 0.54, legH, 8)), steelMat);
        leg.position.set(lx, legH * 0.5, 0); leg.castShadow = true; grp.add(leg);
      });
      const brace = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(legOffX * 2 + 0.4, 0.45, 0.45)), steelMat);
      brace.position.set(0, legH * 0.52, 0); grp.add(brace);
      const frame = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(frameW, frameH, 0.95)), steelMat);
      frame.position.set(0, boardY, 0); frame.castShadow = true; grp.add(frame);
      const panelF = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(frameW - 1.1, frameH - 1.1, 0.18)), screenMat);
      panelF.position.set(0, boardY, 0.48); grp.add(panelF);
      const panelB = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(frameW - 1.1, frameH - 1.1, 0.18)), screenMat);
      panelB.position.set(0, boardY, -0.48); grp.add(panelB);
      const catwalk = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(frameW + 0.5, 0.28, 1.85)), steelMat);
      catwalk.position.set(0, boardY - frameH * 0.5 - 0.12, 0.45); grp.add(catwalk);
      [-4.6, 0, 4.6].forEach((tx) => {
        const arm = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.18, 0.18, 1.2)), steelMat);
        arm.position.set(tx, boardY + frameH * 0.5 + 0.22, 0.72); grp.add(arm);
        const lamp = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.1, 0.14, 0.28)), trimMat);
        lamp.position.set(tx, boardY + frameH * 0.5 + 0.22, 1.28); grp.add(lamp);
      });
      this.mapGroup.add(grp);
    });
    (bp.props.tanks || []).forEach(([x, z, r, h, col, exp, y]) => {
      this._addCyl({ prefix: 'tank', x, y: (y || 0) + h * 0.5, z, rTop: r, rBot: r, h, material: this._trackMat(new THREE.MeshStandardMaterial({ color: col })), explosive: exp, hp: 45, points: 220 });
    });
    if (bp.props.crates?.length) {
      const inst = new THREE.InstancedMesh(this._trackGeo(new THREE.BoxGeometry(3.2, 2.6, 3.2)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 })), bp.props.crates.length);
      bp.props.crates.forEach(([x, z, y], i) => { dummy.position.set(x, (y || 0) + 1.3, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix); });
      this.mapGroup.add(inst);
    }
  }

  _getSharedVehicleAssets() {
    if (this._sharedVeh) return this._sharedVeh;
    this._sharedVeh = {
      wheelGeo: this._trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.45, 10)).rotateZ(Math.PI / 2),
      tireMat: this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })),
      glassMat: this._trackMat(new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.15, metalness: 0.7 })),
      redMat: this._trackMat(new THREE.MeshBasicMaterial({ color: 0xff2a2a })),
      blueMat: this._trackMat(new THREE.MeshBasicMaterial({ color: 0x2a8cff })),
    };
    return this._sharedVeh;
  }

  _spawnVehicle(kind, start, end, speed, tOffset) {
    const a = this._getSharedVehicleAssets(), group = new THREE.Group();
    let rotor = null, size = { x: 3.2, y: 2.2, z: 6.2 };
    if (kind === 'heli') {
      size = { x: 4.5, y: 3.2, z: 10.5 };
      const body = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.6, 2.2, 6.2)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 })));
      const tail = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.8, 0.9, 5.2)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155 }))); tail.position.set(0, 0.3, -4.8);
      rotor = new THREE.Group(); rotor.position.set(0, 1.5, 0);
      rotor.add(new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(11, 0.14, 0.55)), a.tireMat), new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.55, 0.14, 11)), a.tireMat));
      group.add(body, tail, rotor);
    } else if (kind === 'truck') {
      size = { x: 3.8, y: 4.0, z: 9.8 };
      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.5, 3.0, 3.0)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 }))); cab.position.set(0, 1.9, 3.1);
      const cargo = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.6, 3.4, 6.4)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }))); cargo.position.set(0, 2.2, -1.6);
      group.add(cab, cargo); [-1.7, 1.7].forEach((wx) => [-3.2, 0.2, 3.2].forEach((wz) => { const w = new THREE.Mesh(a.wheelGeo, a.tireMat); w.position.set(wx, 0.6, wz); group.add(w); }));
    } else {
      const col = kind === 'police' ? 0xf8fafc : [0xef4444, 0x3b82f6, 0xeab308, 0x10b981, 0x64748b][Math.floor(Math.random() * 5)];
      const ch = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.8, 1.2, 5.8)), this._trackMat(new THREE.MeshStandardMaterial({ color: col, metalness: 0.45, roughness: 0.35 }))); ch.position.y = 1.0;
      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.4, 1.0, 3.0)), a.glassMat); cab.position.set(0, 1.95, -0.2);
      group.add(ch, cab); [-1.4, 1.4].forEach((wx) => [-1.8, 1.8].forEach((wz) => { const w = new THREE.Mesh(a.wheelGeo, a.tireMat); w.position.set(wx, 0.6, wz); group.add(w); }));
      if (kind === 'police') {
        const rBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.8, 0.32, 0.45)), a.redMat); rBar.position.set(-0.45, 2.6, -0.2);
        const bBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.8, 0.32, 0.45)), a.blueMat); bBar.position.set(0.45, 2.6, -0.2);
        group.add(rBar, bBar); this.policeBars.push({ rBar, bBar });
      }
    }
    group.position.set(start.x, start.y, start.z); group.lookAt(end.x, end.y, end.z); this.vehicleGroup.add(group);
    this.vehicles.push({ id: this._nextId('veh'), kind, group, rotor, size, start: new THREE.Vector3(start.x, start.y, start.z), end: new THREE.Vector3(end.x, end.y, end.z), t: tOffset, dir: 1, speed, destroyed: false, detached: false, playerDriven: false, parked: false, driveSpeed: 0, driveHeading: 0, body: null, airTime: 0 });
  }

  loadMap(mapId) {
    this.clearMap();
    const preset = MAP_PRESETS.find((p) => p.id === mapId) || MAP_PRESETS[0];
    const bp = getMapBlueprint(preset.id);
    this.currentMapId = preset.id; this.currentBlueprint = bp;

    const hasWater = bp.terrain.some((r) => r.kind === 'water' || r.kind === 'shallow_water');
    const _groundMat = this._trackMat(new THREE.MeshStandardMaterial({ color: bp.palette.ground, roughness: 0.94 }));
    if (!hasWater) {
      this._addStatic(this._trackGeo(new THREE.PlaneGeometry(1600, 1600)), _groundMat, 0, -0.05, 0, -Math.PI / 2);
    } else {
      this._addStatic(this._trackGeo(new THREE.PlaneGeometry(1600, 1600)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x082f49, roughness: 0.98 })), 0, -5.5, 0, -Math.PI / 2);
      const slabs = bp.landSlabs || (
        bp.id === 'downtown' ? [{ x: -334, z: 0, w: 932, d: 1600, y: -0.05 }, { x: 504, z: 0, w: 592, d: 1600, y: -0.05 }] :
        bp.id === 'cyberpunk' ? [{ x: -414, z: 0, w: 772, d: 1600, y: -0.05 }, { x: 414, z: 0, w: 772, d: 1600, y: -0.05 }] :
        bp.id === 'harbor' ? [{ x: 0, z: -427.5, w: 1600, d: 745, y: -0.05 }] :
        bp.id === 'alpine' ? [{ x: -417, z: 0, w: 766, d: 1600, y: -0.05 }, { x: 417, z: 0, w: 766, d: 1600, y: -0.05 }, { x: 0, z: -395, w: 68, d: 810, y: -0.05 }] :
        [{ x: 0, z: -400, w: 1600, d: 800, y: -0.05 }]
      );
      slabs.forEach((s) => this._addStatic(this._trackGeo(new THREE.BoxGeometry(s.w, 1.2, s.d)), _groundMat, s.x, s.y - 0.6, s.z));
    }
    bp.terrain.forEach((r) => {
      if (r.kind === 'water') {
        const wGeo = this._trackGeo(new THREE.PlaneGeometry(r.w, r.d, 40, 20)); wGeo.rotateX(-Math.PI / 2);
        const wMesh = new THREE.Mesh(wGeo, this._trackMat(new THREE.MeshStandardMaterial({ color: bp.palette.water, emissive: bp.id === 'cyberpunk' ? 0x06b6d4 : 0x022c44, emissiveIntensity: bp.id === 'cyberpunk' ? 0.5 : 0.25, roughness: 0.14, metalness: 0.55 })));
        wMesh.position.set(r.x, r.y, r.z); this.mapGroup.add(wMesh); this.oceanMeshes.push(wGeo);
      } else if (r.kind === 'park') {
        this._addStatic(this._trackGeo(new THREE.PlaneGeometry(r.w, r.d)), this._trackMat(new THREE.MeshStandardMaterial({ map: this._getGrassTexture(), roughness: 0.96 })), r.x, r.y, r.z, -Math.PI / 2);
      } else if (r.kind === 'cliff') {
        this._addStatic(this._trackGeo(new THREE.BoxGeometry(r.w, r.y + 4, r.d)), this._trackMat(new THREE.MeshStandardMaterial({ color: bp.palette.ground, roughness: 0.92 })), r.x, (r.y - 4) * 0.5, r.z);
      } else if (r.kind === 'shallow_water') {
        const swGeo = this._trackGeo(new THREE.PlaneGeometry(r.w, r.d, 24, 12)); swGeo.rotateX(-Math.PI / 2);
        const swMesh = new THREE.Mesh(swGeo, this._trackMat(new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0e7490, emissiveIntensity: 0.22, roughness: 0.16, metalness: 0.35, transparent: true, opacity: 0.86 })));
        swMesh.position.set(r.x, r.y, r.z); this.mapGroup.add(swMesh); this.oceanMeshes.push(swGeo);
      } else if (r.kind === 'seawall') {
        this._addStatic(this._trackGeo(new THREE.BoxGeometry(r.w, Math.max(0.8, (r.y ?? 0.6) + 1.2), r.d)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78, metalness: 0.12 })), r.x, (r.y ?? 0.6) - 0.3, r.z);
      } else if (r.kind === 'runway') {
        this._addStatic(this._trackGeo(new THREE.BoxGeometry(r.w, 0.2, r.d)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.88 })), r.x, r.y, r.z);
      } else {
        this._addStatic(this._trackGeo(new THREE.BoxGeometry(r.w, 0.25, r.d)), this._trackMat(new THREE.MeshStandardMaterial({ color: r.kind === 'beach' ? 0xf5deb3 : r.kind === 'concrete' ? 0x64748b : bp.palette.plaza, roughness: 0.9 })), r.x, r.y, r.z);
      }
    });
    const roadBaseColor = new THREE.Color(bp.palette.road);
    if (bp.isNight) roadBaseColor.lerp(new THREE.Color(0x64748b), 0.48);
    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: roadBaseColor,
      emissive: bp.isNight ? 0x243247 : 0x0f172a,
      emissiveIntensity: bp.isNight ? 0.55 : 0.08,
      roughness: 0.72,
      metalness: 0.14,
    }));
    const stripeMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: bp.palette.stripe || 0xfacc15,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    const edgeLineMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: 0xe2e8f0, transparent: true, opacity: 0.85,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    const curbMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: bp.isNight ? 0x64748b : 0x94a3b8,
      emissive: bp.isNight ? 0x1e293b : 0x000000,
      emissiveIntensity: bp.isNight ? 0.35 : 0,
      roughness: 0.84,
    }));
    const railMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.4 }));
    bp.roads.forEach((rd) => {
      const dx = rd.x2 - rd.x1, dz = rd.z2 - rd.z1, len = Math.hypot(dx, dz), alongX = Math.abs(dx) >= Math.abs(dz);
      if (rd.isRail) {
        this._addStatic(this._trackGeo(new THREE.BoxGeometry(alongX ? len : rd.w, 0.9, alongX ? rd.w : len)), railMat, (rd.x1 + rd.x2) * 0.5, rd.y ?? 0.09, (rd.z1 + rd.z2) * 0.5);
        return;
      }
      const ry = Math.max(0.14, rd.y ?? 0.14);
      const segs = Math.max(1, Math.min(8, Math.round(len / 68)));
      const segLen = len / segs;
      for (let i = 0; i < segs; i++) {
        const f = (i + 0.5) / segs;
        const sx = rd.x1 + dx * f, sz = rd.z1 + dz * f;
        const w = alongX ? segLen - 0.08 : rd.w;
        const d = alongX ? rd.w : segLen - 0.08;
        const mesh = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(w, 0.22, d)), roadMat);
        mesh.position.set(sx, ry, sz);
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);
        const rid = this._nextId('rd');
        this.physicsWorld.registerStructure({
          id: rid, mesh, type: 'road',
          size: { x: w, y: 0.4, z: d }, position: { x: sx, y: ry, z: sz },
          hp: 95, impulseThreshold: 999, debrisColors: [0x27272a, 0x3f3f46, 0xfacc15], debrisCount: 6, points: 45,
        });
      }
      const rcx = (rd.x1 + rd.x2) * 0.5, rcz = (rd.z1 + rd.z2) * 0.5;
      const edgeOff = rd.w * 0.5 - 0.52;
      const curbOff = rd.w * 0.5 + 0.58;
      [-1, 1].forEach((side) => {
        const edge = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? len : 0.28, 0.05, alongX ? 0.28 : len)), edgeLineMat);
        edge.position.set(alongX ? rcx : rcx + side * edgeOff, ry + 0.14, alongX ? rcz + side * edgeOff : rcz);
        this.mapGroup.add(edge);
        const curb = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(alongX ? len : 1.05, 0.26, alongX ? 1.05 : len)), curbMat);
        curb.position.set(alongX ? rcx : rcx + side * curbOff, ry + 0.06, alongX ? rcz + side * curbOff : rcz);
        curb.receiveShadow = true; this.mapGroup.add(curb);
      });
      const dashLen = 4.4, dashStep = 10.0;
      const dashCount = Math.max(1, Math.floor((len - 4) / dashStep));
      const dashGeo = this._trackGeo(new THREE.BoxGeometry(alongX ? dashLen : 0.38, 0.05, alongX ? 0.38 : dashLen));
      const dashes = new THREE.InstancedMesh(dashGeo, stripeMat, dashCount);
      const dummy = new THREE.Object3D();
      for (let k = 0; k < dashCount; k++) {
        const dist = (k + 0.5) / dashCount;
        dummy.position.set(rd.x1 + dx * dist, ry + 0.145, rd.z1 + dz * dist);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        dashes.setMatrixAt(k, dummy.matrix);
      }
      dashes.instanceMatrix.needsUpdate = true;
      this.mapGroup.add(dashes);
    });
    bp.bridges.forEach((br) => this._buildBridge(br));
    bp.landmarks.forEach((lm) => this._buildLandmark(lm, bp.palette, bp.isNight));
    bp.buildings.forEach((b) => this._buildModularBuilding(b, bp.palette, bp.isNight));
    this._buildBoundaries(bp.boundaries);
    this._buildInstancedProps(bp);
    this._buildDenseSkyline(preset.id);
    bp.traffic.forEach((tr) => { for (let i = 0; i < tr.count; i++) this._spawnVehicle(tr.kind, { x: tr.x1, y: tr.y, z: tr.z1 }, { x: tr.x2, y: tr.y, z: tr.z2 }, tr.speed, (i + 0.25) / tr.count); });
    return preset;
  }

  findNearestInteractableVehicle(pos, maxDist = 13) {
    let best = null, bestDist = maxDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i]; if (v.destroyed || v.detached || v.kind === 'heli' || v.playerDriven) continue;
      const d = Math.hypot(v.group.position.x - pos.x, v.group.position.z - pos.z);
      if (d <= bestDist) { bestDist = d; best = v; }
    }
    return best ? { vehicle: best, distance: bestDist, kind: best.kind, label: best.kind === 'police' ? 'POLICE' : best.kind === 'truck' ? 'TRUCK' : 'CAR' } : null;
  }
  enterVehicle(v) { if (!v || v.destroyed || v.detached || v.kind === 'heli') return false; v.playerDriven = true; v.parked = false; const d = new THREE.Vector3(0, 0, 1).applyQuaternion(v.group.quaternion); v.driveHeading = Math.atan2(d.x, d.z); v.driveSpeed = 0; return true; }
  exitVehicle(v) { if (!v) return; v.playerDriven = false; v.driveSpeed = 0; if (!v.destroyed && !v.detached) v.parked = true; }
  driveVehicle(v, throttle, steer, boost, dt) {
    if (!v || v.destroyed || v.detached || !v.playerDriven) return 0;
    const cDt = Math.min(dt, 0.05), maxSpeed = (v.kind === 'police' ? 54 : v.kind === 'truck' ? 32 : 44) * (boost ? 1.38 : 1), accel = (v.kind === 'police' ? 42 : v.kind === 'truck' ? 22 : 34) * (boost ? 1.35 : 1);
    let speed = v.driveSpeed || 0;
    if (Math.abs(throttle) > 0.05) { const target = throttle > 0 ? throttle * maxSpeed : throttle * maxSpeed * 0.5, rate = Math.sign(target) !== Math.sign(speed) && Math.abs(speed) > 1 ? accel * 1.9 : accel; speed = speed < target ? Math.min(target, speed + rate * cDt) : Math.max(target, speed - rate * cDt); }
    else { const drag = 26 * cDt; speed = Math.abs(speed) <= drag ? 0 : speed - Math.sign(speed) * drag; }
    if (Math.abs(steer) > 0.04 && Math.abs(speed) > 0.6) v.driveHeading = (v.driveHeading || 0) - steer * (v.kind === 'truck' ? 1.55 : 2.25) * Math.min(1, Math.abs(speed) / 14) * (speed >= 0 ? 1 : -1) * cDt;
    v.group.position.x = THREE.MathUtils.clamp(v.group.position.x + Math.sin(v.driveHeading) * speed * cDt, -370, 370);
    v.group.position.z = THREE.MathUtils.clamp(v.group.position.z + Math.cos(v.driveHeading) * speed * cDt, -370, 370);
    v.driveSpeed = speed; this._resolveVehicleBuildingCollision(v); v.group.position.y = this._getSurfaceElevation(v.group.position.x, v.group.position.z, 0.22); v.group.rotation.set(0, v.driveHeading, 0);
    if (Math.abs(speed) > 8) this.damageTreesInRadius(v.group.position, 5.5, Math.abs(speed));
    if (boost && Math.abs(speed) > 12 && Math.random() < 0.35) {
      this.physicsWorld.spawnParticles(v.group.position.x - Math.sin(v.driveHeading) * 3.2, v.group.position.y + 0.6, v.group.position.z - Math.cos(v.driveHeading) * 3.2, 1, { color: 0xf97316, altColor: 0xfef08a, speed: 5, size: 0.7, maxLife: 0.32, gravity: 2 });
    }
    if (Math.abs(speed) > 14) for (let i = 0; i < this.vehicles.length; i++) { const o = this.vehicles[i]; if (o === v || o.destroyed || o.detached || o.kind === 'heli') continue; if (Math.hypot(o.group.position.x - v.group.position.x, o.group.position.z - v.group.position.z) < 7.2) this.physicsWorld.spawnParticles(o.group.position.x, o.group.position.y + 1.5, o.group.position.z, 7, { color: 0xfef08a, altColor: 0xf97316, speed: 14, size: 0.65, maxLife: 0.4, gravity: -12 });
      this._detachVehicle(o, v.group.position, 18, Math.abs(speed) * 0.95); }
    return speed;
  }
  _detachVehicle(v, origin, radius, force) {
    if (!v.detached) {
      v.detached = true; v.playerDriven = false; v.parked = false;
      const p = v.group.position, body = new CANNON.Body({ mass: v.kind === 'truck' ? 8 : 3.2, shape: new CANNON.Box(new CANNON.Vec3(v.size.x * 0.5, v.size.y * 0.5, v.size.z * 0.5)), position: new CANNON.Vec3(p.x, p.y, p.z), linearDamping: 0.08, angularDamping: 0.15 });
      body.quaternion.set(v.group.quaternion.x, v.group.quaternion.y, v.group.quaternion.z, v.group.quaternion.w); this.physicsWorld.world.addBody(body); v.body = body;
    }
    if (origin && radius > 0 && v.body) { const p = v.group.position, dx = p.x - origin.x, dz = p.z - origin.z, dist = Math.hypot(dx, dz) || 1; v.body.velocity.set((dx / dist) * force, Math.max(8, force * 0.6), (dz / dist) * force); }
  }
  damageVehiclesInRadius(origin, radius, force = 42, onVehicleDestroyed, damageType = 'blast') {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i]; if (v.destroyed) continue;
      const dist = v.group.position.distanceTo(origin);
      if (dist > radius) continue;
      if (damageType === 'melt') {
        v.meltAmount = Math.min(1, (v.meltAmount || 0) + Math.max(0.06, force * 0.012));
        v.group.scale.y = Math.max(0.32, 1 - v.meltAmount * 0.68);
        v.group.scale.x = 1 + v.meltAmount * 0.24;
        v.group.scale.z = 1 + v.meltAmount * 0.18;
        v.group.traverse((child) => {
          if (child.isMesh && child.material && child.material.color) {
            child.material = child.material.clone();
            child.material.color.lerp(new THREE.Color(0x27120a), 0.35);
            if (child.material.emissive) {
              child.material.emissive.setHex(0xff5a1f);
              child.material.emissiveIntensity = Math.min(1.6, v.meltAmount * 1.6);
            }
          }
        });
        if (Math.random() < 0.65) {
          this.physicsWorld.spawnParticles(v.group.position.x, v.group.position.y + 0.8, v.group.position.z, 2, { color: 0xff5a1f, altColor: 0xfef08a, speed: 5, size: 0.9, maxLife: 0.5, gravity: 4 });
        }
        if (v.meltAmount >= 1) this._destroyVehicle(v, onVehicleDestroyed);
        continue;
      }
      this._detachVehicle(v, origin, radius, force);
      if (force >= 35 && dist <= radius * 0.62) this._destroyVehicle(v, onVehicleDestroyed);
    }
  }
  _destroyVehicle(v, onVehicleDestroyed) { if (v.destroyed) return; v.destroyed = true; v.group.visible = false; if (v.body) { this.physicsWorld.world.removeBody(v.body); v.body = null; } if (onVehicleDestroyed) onVehicleDestroyed(v); }
  update(dt, onVehicleDestroyed) {
    this._blinkTime += dt; const flash = Math.floor(this._blinkTime * 6) % 2 === 0;
    if (this.treeRecords.length && this._treeTrunks && this._treeFoliage) {
      let treeDirty = false;
      const d = this._treeDummy;
      for (let k = 0; k < this.treeRecords.length; k++) {
        const tr = this.treeRecords[k];
        if (!tr.knocked || tr.tilt >= tr.targetTilt - 0.005) continue;
        tr.tilt = Math.min(tr.targetTilt, tr.tilt + dt * 3.4);
        treeDirty = true;
        const angle = tr.tilt;
        const axX = -tr.dirZ;
        const axZ = tr.dirX;
        const trunkOffset = 2.75 * tr.s;
        d.position.set(tr.x + tr.dirX * Math.sin(angle) * trunkOffset, tr.y + Math.cos(angle) * trunkOffset, tr.z + tr.dirZ * Math.sin(angle) * trunkOffset);
        d.rotation.set(0, 0, 0);
        d.rotateOnWorldAxis(new THREE.Vector3(axX, 0, axZ), angle);
        d.scale.set(tr.s, tr.s, tr.s);
        d.updateMatrix();
        this._treeTrunks.setMatrixAt(tr.i, d.matrix);

        const folOffset = (tr.kind === 'pine' ? 6.5 : 5.8) * tr.s;
        d.position.set(tr.x + tr.dirX * Math.sin(angle) * folOffset, tr.y + Math.cos(angle) * folOffset, tr.z + tr.dirZ * Math.sin(angle) * folOffset);
        d.rotation.set(0, 0, 0);
        d.rotateOnWorldAxis(new THREE.Vector3(axX, 0, axZ), angle);
        d.scale.set(tr.s * (tr.kind === 'pine' ? 0.72 : 1.0), tr.s * (tr.kind === 'pine' ? 1.45 : 0.92), tr.s * (tr.kind === 'pine' ? 0.72 : 1.0));
        d.updateMatrix();
        this._treeFoliage.setMatrixAt(tr.i, d.matrix);
      }
      if (treeDirty) {
        this._treeTrunks.instanceMatrix.needsUpdate = true;
        this._treeFoliage.instanceMatrix.needsUpdate = true;
      }
    }

    for (let i = 0; i < this.policeBars.length; i++) { this.policeBars[i].rBar.visible = flash; this.policeBars[i].bBar.visible = !flash; }
    for (let m = 0; m < this.oceanMeshes.length; m++) {
      const pos = this.oceanMeshes[m].attributes.position, t = this._blinkTime * 1.9;
      for (let i = 0; i < pos.count; i++) pos.setY(i, Math.sin(pos.getX(i) * 0.04 + t) * 0.22 + Math.cos(pos.getZ(i) * 0.06 + t * 1.15) * 0.16);
      pos.needsUpdate = true;
    }
    for (let b = 0; b < this.bridgeZones.length; b++) {
      const bz = this.bridgeZones[b];
      if (!bz.dropped && bz.ids.some((id) => this.physicsWorld.structures.get(id)?.destroyed)) {
        bz.dropped = true; if (bz.decorGroup) bz.decorGroup.visible = false;
        this.vehicles.forEach((v) => { if (!v.destroyed && v.kind !== 'heli' && v.group.position.x >= bz.minX && v.group.position.x <= bz.maxX && v.group.position.z >= bz.minZ && v.group.position.z <= bz.maxZ) this._detachVehicle(v, null, 0, 0); });
      }
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i]; if (v.destroyed) continue;
      if (v.rotor) v.rotor.rotation.y += dt * 24;
      if (!v.detached && !v.playerDriven && !v.parked) {
        v.t += dt * v.speed * v.dir;
        if (v.t >= 1) { v.t = 1; v.dir = -1; v.group.lookAt(v.start); } else if (v.t <= 0) { v.t = 0; v.dir = 1; v.group.lookAt(v.end); }
        v.group.position.lerpVectors(v.start, v.end, v.t); if (v.kind !== 'heli') v.group.position.y = this._getSurfaceElevation(v.group.position.x, v.group.position.z, v.start.y);
      } else if (v.body) {
        v.airTime += dt; v.group.position.copy(v.body.position); v.group.quaternion.copy(v.body.quaternion);
        if (v.airTime > 3.0 || v.group.position.y < -12) this._destroyVehicle(v, onVehicleDestroyed);
      }
    }
  }

  damageTreesInRadius(origin, radius = 14, force = 25) {
    if (!origin || !this.treeRecords.length) return;
    const rSq = radius * radius;
    for (let k = 0; k < this.treeRecords.length; k++) {
      const tr = this.treeRecords[k];
      if (tr.knocked) continue;
      const dx = tr.x - origin.x;
      const dz = tr.z - origin.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const d = Math.sqrt(dSq) || 1;
      tr.knocked = true;
      tr.dirX = dx / d;
      tr.dirZ = dz / d;
      tr.targetTilt = Math.PI * 0.47;
      this.physicsWorld.spawnParticles(tr.x, tr.y + 4.5 * tr.s, tr.z, 5, {
        color: 0x2d5a27, altColor: 0x4ade80, speed: Math.min(18, 6 + force * 0.25), size: 0.75, maxLife: 0.85, gravity: -9,
      });
    }
  }

  clearMap() {
    while (this.mapGroup.children.length) this.mapGroup.remove(this.mapGroup.children[0]);
    while (this.vehicleGroup.children.length) this.vehicleGroup.remove(this.vehicleGroup.children[0]);
    this.vehicles.forEach((v) => { if (v.body) this.physicsWorld.world.removeBody(v.body); });
    this.vehicles = []; this.policeBars = []; this.bridgeZones = []; this.bridgeSurfaces = []; this.solidColliders = []; this.oceanMeshes = []; this.lampLights = [];
    this.disposableGeometries.forEach((g) => g.dispose()); this.disposableGeometries = [];
    this.disposableMaterials.forEach((m) => m.dispose()); this.disposableMaterials = [];
    this.disposableTextures.forEach((t) => t.dispose()); this.disposableTextures = [];
    this._facadeCache.clear(); this._grassTex = null; this._helipadTex = null; this._hazardTex = null; this._glowTex = null; this._sharedVeh = null;
    this.physicsWorld.clearStructures();
  }
  dispose() { this.clearMap(); this.scene.remove(this.mapGroup); this.scene.remove(this.vehicleGroup); }

  _buildDenseSkyline(mapId) {
    const palette = {
      downtown:  [0x1e293b, 0x334155, 0x0f172a],
      harbor:    [0x27303f, 0x3b4252, 0x1e2430],
      coastal:   [0xcbd5e1, 0x94a3b8, 0xe2e8f0],
      cyberpunk: [0x1a1033, 0x2e1065, 0x0f172a],
      desert:    [0xb08968, 0x9c6644, 0x7f5539],
      alpine:    [0x334155, 0x475569, 0x1e293b],
    };
    const cols = palette[mapId] || palette.downtown;
    const count = 112;
    const geo = this._trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const mat = this._trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.receiveShadow = false; inst.castShadow = false;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const ring = i < 56 ? 335 : 420;
      const angle = ((i % 56) / 56) * Math.PI * 2 + (i >= 56 ? 0.055 : 0);
      const r = ring + ((i * 37) % 34) - 17;
      const w = 18 + ((i * 19) % 20);
      const d = 18 + ((i * 23) % 20);
      const h = (i >= 56 ? 48 : 28) + ((i * 41) % 82);
      dummy.position.set(Math.cos(angle) * r, h * 0.5, Math.sin(angle) * r);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, (i % 4) * 0.12, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHex(cols[i % cols.length]);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.mapGroup.add(inst);
  }
}
