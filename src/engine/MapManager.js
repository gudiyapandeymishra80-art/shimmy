import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const MAP_PRESETS = [
  { id: 'downtown', name: 'Downtown Metropolis', badge: 'METRO', accent: '#38bdf8', skyColor: 0x0f172a, fogColor: 0x1e293b, fogDensity: 0.0052, ambientIntensity: 0.65, sunColor: 0xfff3d6, sunIntensity: 1.5 },
  { id: 'harbor', name: 'Industrial Harbor', badge: 'EXPLOSIVE', accent: '#ef4444', skyColor: 0x1c2530, fogColor: 0x2d3748, fogDensity: 0.0058, ambientIntensity: 0.6, sunColor: 0xffd8a8, sunIntensity: 1.4 },
  { id: 'coastal', name: 'Coastal Resort', badge: 'TROPICAL', accent: '#06b6d4', skyColor: 0x38bdf8, fogColor: 0xbae6fd, fogDensity: 0.004, ambientIntensity: 0.85, sunColor: 0xffffff, sunIntensity: 1.65 },
  { id: 'cyberpunk', name: 'Cyberpunk Neon District', badge: 'NEON', accent: '#e879f9', skyColor: 0x0a041a, fogColor: 0x1e1038, fogDensity: 0.0062, ambientIntensity: 0.55, sunColor: 0xf0abfc, sunIntensity: 1.2 },
  { id: 'desert', name: 'Desert Military Base', badge: 'SILOS', accent: '#f59e0b', skyColor: 0xd99b52, fogColor: 0xe6be8a, fogDensity: 0.0048, ambientIntensity: 0.78, sunColor: 0xfff7ed, sunIntensity: 1.6 },
  { id: 'alpine', name: 'Alpine Dam & Power Plant', badge: 'HYDRO', accent: '#60a5fa', skyColor: 0x475569, fogColor: 0x94a3b8, fogDensity: 0.005, ambientIntensity: 0.72, sunColor: 0xe0f2fe, sunIntensity: 1.45 },
];

export class MapManager {
  constructor(scene, physicsWorld) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.mapGroup = new THREE.Group();
    this.vehicleGroup = new THREE.Group();
    this.scene.add(this.mapGroup);
    this.scene.add(this.vehicleGroup);

    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.vehicles = [];
    this.currentMapId = null;
    this._idCounter = 0;
  }

  _nextId(prefix) {
    this._idCounter += 1;
    return `${prefix}_${this._idCounter}`;
  }

  _trackGeo(g) { this.disposableGeometries.push(g); return g; }
  _trackMat(m) { this.disposableMaterials.push(m); return m; }

  _addStatic(geo, mat, x, y, z, rx = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    m.receiveShadow = true;
    this.mapGroup.add(m);
    return m;
  }

  _addBox(cfg) {
    const geo = this._trackGeo(new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d));
    const mesh = new THREE.Mesh(geo, cfg.material);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);
    const id = this._nextId(cfg.prefix || 'blk');
    this.physicsWorld.registerStructure({
      id, mesh, type: cfg.type || 'building',
      size: { x: cfg.w, y: cfg.h, z: cfg.d },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 75,
      impulseThreshold: cfg.impulseThreshold ?? 40,
      debrisColors: cfg.debrisColors || [0x64748b, 0x94a3b8],
      debrisCount: cfg.debrisCount ?? 10,
      supportedBy: cfg.supportedBy ?? null,
      points: cfg.points ?? 120,
      explosive: Boolean(cfg.explosive),
      explosionRadius: cfg.explosionRadius ?? 20,
      explosionForce: cfg.explosionForce ?? 110,
      explosionDamage: cfg.explosionDamage ?? 155,
    });
    return id;
  }

  _addCyl(cfg) {
    const geo = this._trackGeo(new THREE.CylinderGeometry(cfg.rTop ?? cfg.r, cfg.rBot ?? cfg.r, cfg.h, cfg.seg ?? 14));
    const mesh = new THREE.Mesh(geo, cfg.material);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);
    const id = this._nextId(cfg.prefix || 'cyl');
    const rMax = Math.max(cfg.rTop ?? cfg.r, cfg.rBot ?? cfg.r);
    this.physicsWorld.registerStructure({
      id, mesh, type: cfg.type || 'tower', shapeType: 'cylinder', radius: rMax,
      size: { x: rMax * 2, y: cfg.h, z: rMax * 2 },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 65,
      impulseThreshold: cfg.impulseThreshold ?? 35,
      debrisColors: cfg.debrisColors || [0x94a3b8, 0x334155],
      debrisCount: cfg.debrisCount ?? 12,
      supportedBy: cfg.supportedBy ?? null,
      points: cfg.points ?? 200,
      explosive: Boolean(cfg.explosive),
      explosionRadius: cfg.explosionRadius ?? 22,
      explosionForce: cfg.explosionForce ?? 125,
      explosionDamage: cfg.explosionDamage ?? 185,
    });
    return id;
  }

  _addDome(cfg) {
    const geo = this._trackGeo(new THREE.SphereGeometry(cfg.r, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const mesh = new THREE.Mesh(geo, cfg.material);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);
    const id = this._nextId(cfg.prefix || 'dome');
    this.physicsWorld.registerStructure({
      id, mesh, type: cfg.type || 'dome', shapeType: 'cylinder', radius: cfg.r,
      size: { x: cfg.r * 2, y: cfg.r, z: cfg.r * 2 },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 70, impulseThreshold: 36,
      debrisColors: cfg.debrisColors || [0x38bdf8, 0xe2e8f0],
      debrisCount: 11, supportedBy: cfg.supportedBy ?? null, points: cfg.points ?? 220,
      explosive: Boolean(cfg.explosive),
    });
    return id;
  }

  _spawnVehicle(kind, start, end, speed) {
    const group = new THREE.Group();
    let w = 2.6, h = 1.6, d = 4.6, color = 0x38bdf8;
    if (kind === 'truck') { w = 3.2; h = 3.0; d = 9.0; color = 0xe2e8f0; }
    else if (kind === 'police') { w = 2.6; h = 1.7; d = 4.8; color = 0x1e293b; }
    else if (kind === 'heli') { w = 3.2; h = 2.6; d = 7.2; color = 0x475569; }

    const bodyGeo = this._trackGeo(new THREE.BoxGeometry(w, h, d));
    const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 }));
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    let rotor = null;
    if (kind === 'police') {
      const barGeo = this._trackGeo(new THREE.BoxGeometry(1.8, 0.35, 0.6));
      const barMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(0, h * 0.5 + 0.2, 0);
      group.add(bar);
    } else if (kind === 'heli') {
      const rGeo = this._trackGeo(new THREE.BoxGeometry(10.5, 0.16, 0.55));
      const rMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
      rotor = new THREE.Mesh(rGeo, rMat);
      rotor.position.set(0, h * 0.5 + 0.35, 0);
      group.add(rotor);
    }

    group.position.set(start.x, start.y, start.z);
    group.lookAt(end.x, end.y, end.z);
    this.vehicleGroup.add(group);

    this.vehicles.push({
      id: this._nextId('veh'),
      kind,
      group,
      rotor,
      start: new THREE.Vector3(start.x, start.y, start.z),
      end: new THREE.Vector3(end.x, end.y, end.z),
      t: Math.random(),
      dir: 1,
      speed,
      size: { x: w, y: h, z: d },
      detached: false,
      destroyed: false,
      airTime: 0,
      body: null,
    });
  }

  _populateDefaultTraffic(airHeight = 32) {
    this._spawnVehicle('car', { x: -65, y: 1.0, z: 3 }, { x: 65, y: 1.0, z: 3 }, 0.11);
    this._spawnVehicle('police', { x: 65, y: 1.0, z: -3 }, { x: -65, y: 1.0, z: -3 }, 0.13);
    this._spawnVehicle('truck', { x: -3, y: 1.7, z: -65 }, { x: -3, y: 1.7, z: 65 }, 0.075);
    this._spawnVehicle('car', { x: 3, y: 1.0, z: 65 }, { x: 3, y: 1.0, z: -65 }, 0.12);
    this._spawnVehicle('heli', { x: -50, y: airHeight, z: -22 }, { x: 50, y: airHeight, z: 18 }, 0.09);
    this._spawnVehicle('heli', { x: 45, y: airHeight + 8, z: -34 }, { x: -45, y: airHeight + 8, z: -20 }, 0.07);
  }

  loadMap(mapId) {
    const preset = MAP_PRESETS.find((m) => m.id === mapId) || MAP_PRESETS[0];
    this.clearMap();
    this.currentMapId = preset.id;
    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

    if (preset.id === 'downtown') this._buildDowntown();
    else if (preset.id === 'harbor') this._buildHarbor();
    else if (preset.id === 'coastal') this._buildCoastal();
    else if (preset.id === 'cyberpunk') this._buildCyberpunk();
    else if (preset.id === 'desert') this._buildDesert();
    else this._buildAlpine();

    return preset;
  }

  _buildDowntown() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(240, 240)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 })), 0, 0, 0, -Math.PI / 2);
    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 }));
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(160, 0.08, 12)), roadMat, 0, 0.04, 0);
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(12, 0.08, 160)), roadMat, 0, 0.04, 0);

    const glass = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.65, roughness: 0.2 }));
    const steel = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.38 }));
    const slate = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x818cf8, metalness: 0.55, roughness: 0.25 }));

    const towers = [
      { x: -28, z: -28, tiers: 5, w: 12, d: 12, m: glass },
      { x: -12, z: -30, tiers: 4, w: 10, d: 10, m: steel },
      { x: 16, z: -28, tiers: 6, w: 13, d: 13, m: slate },
      { x: 32, z: -22, tiers: 4, w: 11, d: 11, m: glass },
      { x: -28, z: 22, tiers: 5, w: 12, d: 11, m: steel },
      { x: 20, z: 22, tiers: 5, w: 13, d: 12, m: glass },
    ];
    towers.forEach((sp) => {
      let prev = null;
      for (let f = 0; f < sp.tiers; f++) {
        const taper = 1 - f * 0.06;
        prev = this._addBox({
          prefix: 'sky', x: sp.x, y: 3.7 + f * 7.2, z: sp.z, w: sp.w * taper, h: 7.0, d: sp.d * taper,
          material: f === 0 ? steel : sp.m, type: 'skyscraper', hp: f === 0 ? 115 : 70,
          debrisColors: [0x38bdf8, 0x94a3b8, 0x1e293b], supportedBy: prev, points: 180 + f * 40,
        });
      }
      if (sp.tiers >= 5) this._addDome({ prefix: 'atrm', x: sp.x, y: sp.tiers * 7.2 + 0.5, z: sp.z, r: sp.w * 0.34, material: glass, supportedBy: prev });
    });

    const pL = this._addBox({ prefix: 'brp', x: -15, y: 7, z: 0, w: 3, h: 14, d: 4, material: steel, type: 'bridge', hp: 85 });
    const pR = this._addBox({ prefix: 'brp', x: 15, y: 7, z: 0, w: 3, h: 14, d: 4, material: steel, type: 'bridge', hp: 85 });
    this._addBox({ prefix: 'brdeck', x: -7.5, y: 14.9, z: 0, w: 15, h: 1.8, d: 6, material: steel, type: 'bridge', hp: 65, supportedBy: pL });
    this._addBox({ prefix: 'brdeck', x: 7.5, y: 14.9, z: 0, w: 15, h: 1.8, d: 6, material: steel, type: 'bridge', hp: 65, supportedBy: pR });
    this._populateDefaultTraffic(36);
  }

  _buildHarbor() {
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(160, 0.5, 110)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 })), 0, -0.25, -18);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(260, 140)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.25, metalness: 0.45 })), 0, -0.18, 65, -Math.PI / 2);

    const tankMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.3 }));
    [[-24, -22], [-13, -22], [-18.5, -12], [18, -24], [29, -24], [23.5, -14], [0, -34], [10, -34]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'fuel', x, y: 4.5, z, r: 4.2, h: 9, material: tankMat, type: 'tank', hp: 50, explosive: true, explosionRadius: 22, explosionForce: 120, explosionDamage: 170, debrisColors: [0xdc2626, 0xf97316, 0x1f2937], points: 300 });
    });

    const cColors = [0x0284c7, 0xea580c, 0x16a34a, 0xd97706];
    const cMats = cColors.map((c) => this._trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })));
    [[-22, 12, 3], [-11, 12, 2], [4, 12, 3], [15, 12, 2]].forEach(([x, z, lv], si) => {
      let prev = null;
      for (let l = 0; l < lv; l++) {
        prev = this._addBox({ prefix: 'ctr', x, y: 2 + l * 4, z, w: 9.2, h: 3.9, d: 4.2, material: cMats[(si + l) % cMats.length], type: 'container', hp: 60, supportedBy: prev, debrisColors: [cColors[(si + l) % cColors.length], 0x334155] });
      }
    });

    const craneMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.35 }));
    [-16, 20].forEach((cx) => {
      const leg = this._addBox({ prefix: 'crn', x: cx - 5, y: 12, z: 28, w: 2.2, h: 24, d: 2.2, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crn', x: cx + 5, y: 12, z: 28, w: 2.2, h: 24, d: 2.2, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crnbm', x: cx, y: 25, z: 30, w: 16, h: 2.4, d: 14, material: craneMat, type: 'crane', hp: 60, supportedBy: leg, points: 320 });
    });
    this._populateDefaultTraffic(32);
  }

  _buildCoastal() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(240, 120)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.95 })), 0, 0, -35, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(260, 160)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.18, metalness: 0.3 })), 0, -0.22, 62, -Math.PI / 2);

    const wall = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));
    const coral = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 }));
    [[-28, -26, 4, 18], [0, -32, 5, 22], [30, -24, 4, 16]].forEach(([x, z, tiers, w]) => {
      let prev = null;
      for (let f = 0; f < tiers; f++) {
        prev = this._addBox({ prefix: 'htl', x, y: 3.5 + f * 6.4, z, w: w - f * 1.1, h: 6.2, d: 12 - f * 0.6, material: f % 2 ? coral : wall, type: 'hotel', hp: 65, supportedBy: prev, debrisColors: [0xf8fafc, 0xfb7185] });
      }
      this._addDome({ prefix: 'pav', x, y: tiers * 6.4 + 0.4, z, r: 4.5, material: coral, supportedBy: prev });
    });

    const wood = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 }));
    [-20, 18].forEach((px) => {
      let prev = null;
      for (let s = 0; s < 4; s++) {
        const z = 8 + s * 10;
        const post = this._addBox({ prefix: 'ppst', x: px, y: 1.5, z, w: 6, h: 3, d: 2.2, material: wood, type: 'pier', hp: 45 });
        this._addBox({ prefix: 'pdeck', x: px, y: 3.5, z, w: 8.5, h: 1.1, d: 9.6, material: wood, type: 'pier', hp: 40, supportedBy: prev || post });
        prev = post;
      }
    });

    const rock = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b98c, roughness: 0.96 }));
    for (let i = -3; i <= 3; i++) {
      this._addBox({ prefix: 'trn', x: i * 11, y: 1.8, z: -6, w: 8.8, h: 3.6, d: 7.5, material: rock, type: 'terrain', hp: 50 });
    }
    this._populateDefaultTraffic(30);
  }

  _buildCyberpunk() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(240, 240)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0f0722, roughness: 0.82 })), 0, 0, 0, -Math.PI / 2);
    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.7 }));
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(170, 0.08, 12)), roadMat, 0, 0.04, 0);
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(12, 0.08, 170)), roadMat, 0, 0.04, 0);

    const corpMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.75, roughness: 0.25 }));
    const neonColors = [0xe879f9, 0x22d3ee, 0xf43f5e, 0xa3e635];
    const neonMats = neonColors.map((c) => this._trackMat(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.85, roughness: 0.2 })));

    [[-26, -24, 6], [24, -26, 7], [-24, 22, 5], [26, 20, 6], [0, -34, 8]].forEach(([x, z, tiers], ti) => {
      let prev = null;
      for (let f = 0; f < tiers; f++) {
        const taper = 1 - f * 0.07;
        prev = this._addBox({
          prefix: 'neo', x, y: 4 + f * 7.6, z, w: 13 * taper, h: 7.4, d: 13 * taper,
          material: f % 2 === 1 ? neonMats[(ti + f) % neonMats.length] : corpMat,
          type: 'skyscraper', hp: 72, supportedBy: prev, debrisColors: [neonColors[(ti + f) % neonColors.length], 0x312e81], points: 240,
        });
      }
      // Holographic billboard topper
      this._addBox({ prefix: 'holo', x, y: tiers * 7.6 + 2.8, z, w: 9, h: 4.5, d: 0.8, material: neonMats[ti % neonMats.length], type: 'billboard', hp: 35, supportedBy: prev, debrisColors: [neonColors[ti % neonMats.length], 0xffffff], points: 280 });
    });

    // Elevated monorail track
    const railMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45 }));
    for (let x = -40; x <= 40; x += 20) {
      const p = this._addBox({ prefix: 'mpil', x, y: 7.5, z: -12, w: 2.2, h: 15, d: 2.2, material: corpMat, type: 'bridge', hp: 65 });
      this._addBox({ prefix: 'mrail', x, y: 15.8, z: -12, w: 19.6, h: 1.5, d: 3.4, material: railMat, type: 'bridge', hp: 50, supportedBy: p });
    }
    this._populateDefaultTraffic(40);
  }

  _buildDesert() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(260, 260)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.96 })), 0, 0, 0, -Math.PI / 2);
    const concrete = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 }));
    const olive = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x4d5d42, roughness: 0.78 }));
    const siloRed = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.4, roughness: 0.35 }));

    // Missile silos (massive chain-reaction blasts)
    [[-22, -26], [-8, -26], [8, -26], [22, -26]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'silo', x, y: 6, z, r: 4.5, h: 12, material: siloRed, type: 'silo', hp: 55, explosive: true, explosionRadius: 28, explosionForce: 150, explosionDamage: 220, debrisColors: [0xb91c1c, 0xf97316, 0x374151], points: 400 });
    });

    // Reinforced bunkers + ammo depots
    [[-30, 14], [0, 18], [30, 14]].forEach(([x, z]) => {
      this._addBox({ prefix: 'bnkr', x, y: 3.2, z, w: 16, h: 6.4, d: 10, material: concrete, type: 'bunker', hp: 110, debrisColors: [0x9ca3af, 0x6b7280] });
      this._addBox({ prefix: 'ammo', x: x + 10, y: 2.2, z, w: 4.8, h: 4.4, d: 4.8, material: siloRed, type: 'depot', hp: 35, explosive: true, explosionRadius: 18, explosionForce: 110, explosionDamage: 150 });
    });

    // Hangars & radar dishes
    [-28, 28].forEach((x) => {
      const base = this._addBox({ prefix: 'hgr', x, y: 4, z: -6, w: 18, h: 8, d: 14, material: olive, type: 'hangar', hp: 80 });
      this._addDome({ prefix: 'rdr', x, y: 8.2, z: -6, r: 5.0, material: concrete, supportedBy: base, type: 'radar', points: 260 });
    });
    this._populateDefaultTraffic(34);
  }

  _buildAlpine() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(260, 260)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.94 })), 0, 0, 0, -Math.PI / 2);
    // Reservoir water held behind dam wall
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(180, 90)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.2, metalness: 0.4 })), 0, 12, -55, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(180, 90)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.22 })), 0, -0.1, 45, -Math.PI / 2);

    const damMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }));
    for (let i = -3; i <= 3; i++) {
      const bot = this._addBox({ prefix: 'dam', x: i * 12, y: 6, z: -12, w: 11.8, h: 12, d: 8, material: damMat, type: 'dam', hp: 95, debrisColors: [0x94a3b8, 0x38bdf8], points: 250 });
      this._addBox({ prefix: 'damt', x: i * 12, y: 15, z: -12, w: 11.8, h: 6, d: 5.5, material: damMat, type: 'dam', hp: 70, supportedBy: bot, debrisColors: [0xcbd5e1, 0x38bdf8], points: 220 });
    }

    // Cooling towers
    const towerMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.72 }));
    [-32, 32].forEach((x) => {
      this._addCyl({ prefix: 'cool', x, y: 11, z: 16, rTop: 5.2, rBot: 8.2, h: 22, material: towerMat, type: 'skyscraper', hp: 85, debrisColors: [0xcbd5e1, 0x64748b], points: 320 });
    });

    // High-voltage transformer towers
    const hvMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.8, roughness: 0.25 }));
    [-14, 0, 14].forEach((x) => {
      this._addCyl({ prefix: 'hv', x, y: 7, z: 18, r: 1.6, h: 14, material: hvMat, type: 'transformer', hp: 45, explosive: true, explosionRadius: 16, explosionForce: 85, explosionDamage: 120, debrisColors: [0x60a5fa, 0xfef08a], points: 220 });
    });
    this._populateDefaultTraffic(36);
  }

  damageVehiclesInRadius(origin, radius, force, damage, onDestroyed) {
    const rSq = radius * radius;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.destroyed) continue;
      const p = v.group.position;
      const dx = p.x - origin.x;
      const dy = p.y - origin.y;
      const dz = p.z - origin.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;

      if (!v.detached) {
        v.detached = true;
        const body = new CANNON.Body({
          mass: v.kind === 'truck' ? 8 : 3.2,
          shape: new CANNON.Box(new CANNON.Vec3(v.size.x * 0.5, v.size.y * 0.5, v.size.z * 0.5)),
          position: new CANNON.Vec3(p.x, p.y, p.z),
          linearDamping: 0.08,
          angularDamping: 0.15,
        });
        body.quaternion.set(v.group.quaternion.x, v.group.quaternion.y, v.group.quaternion.z, v.group.quaternion.w);
        this.physicsWorld.world.addBody(body);
        v.body = body;
      }

      const d = Math.sqrt(dSq) || 1;
      const falloff = Math.max(0.25, 1 - d / radius);
      const imp = force * 0.25 * falloff;
      v.body.wakeUp();
      v.body.velocity.x += (dx / d) * imp;
      v.body.velocity.y += (dy / d) * imp + imp * 0.65;
      v.body.velocity.z += (dz / d) * imp;
      v.body.angularVelocity.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);

      if (damage * falloff >= 80) {
        this._destroyVehicle(v, onDestroyed);
      }
    }
  }

  _destroyVehicle(v, onDestroyed) {
    if (v.destroyed) return;
    v.destroyed = true;
    const pos = v.group.position.clone();
    v.group.visible = false;
    if (v.body) {
      this.physicsWorld.world.removeBody(v.body);
      v.body = null;
    }
    this.physicsWorld.spawnParticles(pos.x, pos.y + 0.8, pos.z, 18, { color: 0xff6b1a, altColor: 0xfef08a, speed: 18, size: 1.5, maxLife: 0.75, gravity: 2 });
    if (onDestroyed) onDestroyed(v, pos);
  }

  update(dt, onVehicleDestroyed) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.destroyed) continue;
      if (v.rotor) v.rotor.rotation.y += dt * 22;

      if (!v.detached) {
        v.t += dt * v.speed * v.dir;
        if (v.t >= 1) { v.t = 1; v.dir = -1; v.group.lookAt(v.start); }
        else if (v.t <= 0) { v.t = 0; v.dir = 1; v.group.lookAt(v.end); }
        v.group.position.lerpVectors(v.start, v.end, v.t);
      } else if (v.body) {
        v.airTime += dt;
        v.group.position.set(v.body.position.x, v.body.position.y, v.body.position.z);
        v.group.quaternion.set(v.body.quaternion.x, v.body.quaternion.y, v.body.quaternion.z, v.body.quaternion.w);
        if (v.airTime > 0.35 && v.body.position.y <= v.size.y * 0.65 && Math.abs(v.body.velocity.y) > 4) {
          this._destroyVehicle(v, onVehicleDestroyed);
        }
      }
    }
  }

  clearMap() {
    this.physicsWorld.clearStructures();
    for (let i = 0; i < this.vehicles.length; i++) {
      if (this.vehicles[i].body) this.physicsWorld.world.removeBody(this.vehicles[i].body);
    }
    this.vehicles.length = 0;
    while (this.vehicleGroup.children.length > 0) this.vehicleGroup.remove(this.vehicleGroup.children[0]);
    while (this.mapGroup.children.length > 0) this.mapGroup.remove(this.mapGroup.children[0]);
    for (let i = 0; i < this.disposableGeometries.length; i++) this.disposableGeometries[i].dispose();
    this.disposableGeometries.length = 0;
    for (let i = 0; i < this.disposableMaterials.length; i++) this.disposableMaterials[i].dispose();
    this.disposableMaterials.length = 0;
  }

  dispose() {
    this.clearMap();
    this.scene.remove(this.mapGroup);
    this.scene.remove(this.vehicleGroup);
  }
}
