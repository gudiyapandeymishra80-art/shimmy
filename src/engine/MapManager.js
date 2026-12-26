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
    this._idCounter = 0;
    this._blinkTime = 0;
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

  _createFacadeMaterial(baseColor, winColors, isNight, cols = 4, rows = 4, accentStrip = null) {
    const w = 128, h = 128;
    const cBase = document.createElement('canvas'); cBase.width = w; cBase.height = h;
    const bCtx = cBase.getContext('2d'); bCtx.fillStyle = baseColor; bCtx.fillRect(0, 0, w, h);
    const cEm = document.createElement('canvas'); cEm.width = w; cEm.height = h;
    const eCtx = cEm.getContext('2d'); eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);

    const cellW = w / cols, cellH = h / rows;
    for (let r = 0; r < rows; r++) {
      bCtx.fillStyle = 'rgba(0,0,0,0.22)'; bCtx.fillRect(0, r * cellH, w, 2);
      for (let c = 0; c < cols; c++) {
        const px = c * cellW + 5, py = r * cellH + 6, pw = cellW - 10, ph = cellH - 12;
        const lit = isNight ? Math.random() > 0.34 : Math.random() > 0.72;
        const wc = winColors[Math.floor(Math.random() * winColors.length)];
        bCtx.fillStyle = lit ? wc : '#1e293b'; bCtx.fillRect(px, py, pw, ph);
        if (lit) { eCtx.fillStyle = wc; eCtx.fillRect(px, py, pw, ph); }
      }
    }
    if (accentStrip) {
      bCtx.fillStyle = accentStrip; bCtx.fillRect(0, h - 6, w, 4);
      eCtx.fillStyle = accentStrip; eCtx.fillRect(0, h - 6, w, 4);
    }

    const map = this._trackTex(new THREE.CanvasTexture(cBase)); map.colorSpace = THREE.SRGBColorSpace;
    const emissiveMap = this._trackTex(new THREE.CanvasTexture(cEm)); emissiveMap.colorSpace = THREE.SRGBColorSpace;
    return this._trackMat(new THREE.MeshStandardMaterial({
      map, emissive: new THREE.Color(0xffffff), emissiveMap,
      emissiveIntensity: isNight ? 1.05 : 0.22, roughness: 0.42, metalness: 0.35,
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

  /**
   * Decorative flowerbeds / trees / palms (kept outside PhysicsWorld structure counts so DAMAGE% tracks real buildings).
   */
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
    const poolMat = this._trackMat(new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }));

    for (let i = 0; i < coords.length; i++) {
      const [x, z] = coords[i];
      const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, 3.25, z);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(x, 6.6, z);
      const pool = new THREE.Mesh(poolGeo, poolMat); pool.position.set(x, 0.14, z);
      this.mapGroup.add(pole, bulb, pool);
    }
  }

  _addRoadGrid(isNight, roadColor = 0x1f2937, stripeColor = 0xfacc15, lines = [-32 * S, -16 * S, 16 * S, 32 * S]) {
    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.85 }));
    const swMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 }));
    const stripeMat = this._trackMat(new THREE.MeshBasicMaterial({ color: stripeColor }));

    const rH = this._trackGeo(new THREE.BoxGeometry(760, 0.08, 10));
    const rV = this._trackGeo(new THREE.BoxGeometry(10, 0.08, 760));
    const swH = this._trackGeo(new THREE.BoxGeometry(760, 0.05, 13.5));
    const swV = this._trackGeo(new THREE.BoxGeometry(13.5, 0.05, 760));
    const dashH = this._trackGeo(new THREE.BoxGeometry(4, 0.1, 0.35));
    const dashV = this._trackGeo(new THREE.BoxGeometry(0.35, 0.1, 4));

    lines.forEach((p) => {
      this._addStatic(swH, swMat, 0, 0.02, p);
      this._addStatic(swV, swMat, p, 0.02, 0);
      this._addStatic(rH, roadMat, 0, 0.05, p);
      this._addStatic(rV, roadMat, p, 0.05, 0);
      for (let i = -110; i <= 110; i += 14) {
        if (lines.some((ln) => Math.abs(i - ln) < 7)) continue;
        this._addStatic(dashH, stripeMat, i, 0.06, p);
        this._addStatic(dashV, stripeMat, p, 0.06, i);
      }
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

    if (cfg.cornice) {
      const cm = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w + 0.65, 0.45, cfg.d + 0.65)), cfg.corniceMat || cfg.material);
      cm.position.y = cfg.h * 0.5 - 0.15;
      group.add(cm);
    }
    if (cfg.rooftop) {
      const phMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));
      const ph = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(cfg.w * 0.44, 2.0, cfg.d * 0.44)), phMat);
      ph.position.y = cfg.h * 0.5 + 1.0;
      group.add(ph);
      if (cfg.spire) {
        const sp = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(0.14, 0.28, 7.2, 6)), phMat);
        sp.position.y = cfg.h * 0.5 + 5.2;
        const b = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(0.42, 8, 8)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
        b.position.y = cfg.h * 0.5 + 8.9;
        group.add(sp, b);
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
    const mesh = new THREE.Mesh(this._trackGeo(new THREE.CylinderGeometry(cfg.rTop ?? cfg.r, cfg.rBot ?? cfg.r, cfg.h, cfg.seg ?? 16)), cfg.material);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.mapGroup.add(mesh);
    const id = this._nextId(cfg.prefix || 'cyl');
    const rMax = Math.max(cfg.rTop ?? cfg.r, cfg.rBot ?? cfg.r);
    this.physicsWorld.registerStructure({
      id, mesh, type: cfg.type || 'tower', shapeType: 'cylinder', radius: rMax,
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
    const mesh = new THREE.Mesh(this._trackGeo(new THREE.SphereGeometry(cfg.r, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), cfg.material);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.castShadow = true;
    this.mapGroup.add(mesh);
    const id = this._nextId(cfg.prefix || 'dome');
    this.physicsWorld.registerStructure({
      id, mesh, type: cfg.type || 'dome', shapeType: 'cylinder', radius: cfg.r,
      size: { x: cfg.r * 2, y: cfg.r, z: cfg.r * 2 },
      position: { x: cfg.x, y: cfg.y, z: cfg.z },
      hp: cfg.hp ?? 65, impulseThreshold: 36,
      debrisColors: cfg.debrisColors || [0x38bdf8, 0xe2e8f0],
      debrisCount: 10, supportedBy: cfg.supportedBy ?? null, points: cfg.points ?? 220,
    });
    return id;
  }

  /**
   * Multi-segment destructible bridge: destroys pier -> drops vehicles inside zone into water/canyon.
   */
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
    // Decorative suspension pylons & side railings
    const railMat = this._trackMat(new THREE.MeshBasicMaterial({ color: cableColor }));
    [-spanW * 0.5, spanW * 0.5].forEach((ox) => {
      const pylon = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.4, 10, 1.4)), mat);
      pylon.position.set(x + ox, deckY + 5.8, z - 4.6);
      const pylon2 = pylon.clone(); pylon2.position.z = z + 4.6;
      this.mapGroup.add(pylon, pylon2);
    });
    const cable = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(spanW, 0.35, 0.35)), railMat);
    cable.position.set(x, deckY + 6.5, z - 4.6);
    const cable2 = cable.clone(); cable2.position.z = z + 4.6;
    this.mapGroup.add(cable, cable2);

    this.bridgeZones.push({ minX: x - spanW * 0.5, maxX: x + spanW * 0.5, minZ: z - 6.5, maxZ: z + 6.5, ids: [pierL, pierR, ...deckIds], dropped: false });
  }

  _buildTower(x, z, tiers, w, d, h, mats, corniceMat, isSpire, debrisColors, type = 'skyscraper') {
    let prev = null;
    for (let f = 0; f < tiers; f++) {
      const taper = 1 - f * 0.05;
      prev = this._addBox({
        prefix: 'twr', x, y: h * 0.5 + f * h, z,
        w: w * taper, h: h - 0.06, d: d * taper,
        material: f === 0 ? corniceMat : mats[f % mats.length],
        cornice: f === tiers - 1 || f === 0, corniceMat,
        rooftop: f === tiers - 1, spire: isSpire && f === tiers - 1,
        type, hp: f === 0 ? 115 : 72, debrisColors, supportedBy: prev, points: 160 + f * 40,
      });
    }
    return prev;
  }

  _spawnVehicle(kind, start, end, speed, tOffset = null) {
    const group = new THREE.Group();
    const darkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }));
    const glassMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.8, roughness: 0.15 }));
    const headMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const tailMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    const wheelGeo = this._trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 8)); wheelGeo.rotateZ(Math.PI / 2);

    let w = 2.4, h = 1.6, d = 5.0, rotor = null, tailRotor = null;
    if (kind === 'car' || kind === 'police') {
      const pal = [0xef4444, 0x38bdf8, 0xf59e0b, 0x22c55e, 0xe2e8f0];
      const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({ color: kind === 'police' ? 0xf8fafc : pal[Math.floor(Math.random() * pal.length)], roughness: 0.3, metalness: 0.5 }));
      const ch = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.3, 0.85, 4.9)), bodyMat); ch.position.y = 0.7; ch.castShadow = true;
      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.9, 0.7, 2.4)), kind === 'police' ? darkMat : glassMat); cab.position.set(0, 1.4, -0.25);
      const roof = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(1.85, 0.14, 2.1)), bodyMat); roof.position.set(0, 1.78, -0.25);
      group.add(ch, cab, roof);
      [[-1.15, 0.45, 1.4], [1.15, 0.45, 1.4], [-1.15, 0.45, -1.4], [1.15, 0.45, -1.4]].forEach(([wx, wy, wz]) => { const wh = new THREE.Mesh(wheelGeo, darkMat); wh.position.set(wx, wy, wz); group.add(wh); });
      const hlGeo = this._trackGeo(new THREE.BoxGeometry(0.48, 0.22, 0.12));
      [-0.75, 0.75].forEach((lx) => {
        const hl = new THREE.Mesh(hlGeo, headMat); hl.position.set(lx, 0.78, 2.46); group.add(hl);
        const tl = new THREE.Mesh(hlGeo, tailMat); tl.position.set(lx, 0.78, -2.46); group.add(tl);
      });
      if (kind === 'police') {
        const rBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.65, 0.26, 0.42)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
        const bBar = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.65, 0.26, 0.42)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0x3b82f6 })));
        rBar.position.set(-0.35, 1.98, -0.2); bBar.position.set(0.35, 1.98, -0.2);
        group.add(rBar, bBar); this.policeBars.push({ rBar, bBar });
      }
    } else if (kind === 'truck') {
      w = 3.0; h = 3.2; d = 9.4;
      const cabMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.45 }));
      const cargoMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.25 }));
      const cab = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.8, 2.4, 2.8)), cabMat); cab.position.set(0, 1.6, 3.1); cab.castShadow = true;
      const wind = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.5, 0.9, 0.14)), glassMat); wind.position.set(0, 2.0, 4.5);
      const tr = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(3.0, 2.8, 6.2)), cargoMat); tr.position.set(0, 1.9, -1.6); tr.castShadow = true;
      group.add(cab, wind, tr);
      [[-1.4, 0.5, 3.2], [1.4, 0.5, 3.2], [-1.4, 0.5, -0.6], [1.4, 0.5, -0.6], [-1.4, 0.5, -3.5], [1.4, 0.5, -3.5]].forEach(([wx, wy, wz]) => { const wh = new THREE.Mesh(wheelGeo, darkMat); wh.position.set(wx, wy, wz); group.add(wh); });
    } else {
      w = 3.2; h = 2.6; d = 8.4;
      const bodyMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.3 }));
      const fuse = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.6, 1.9, 4.4)), bodyMat);
      const cockpit = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(2.2, 1.1, 1.6)), glassMat); cockpit.position.set(0, 0.15, 2.1);
      const boom = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.65, 0.65, 4.2)), bodyMat); boom.position.set(0, 0.3, -3.8);
      const fin = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.25, 1.8, 1.1)), bodyMat); fin.position.set(0, 0.9, -5.6);
      rotor = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(11.5, 0.14, 0.5)), darkMat); rotor.position.set(0, 1.45, 0.2);
      tailRotor = new THREE.Mesh(this._trackGeo(new THREE.BoxGeometry(0.14, 2.2, 0.32)), darkMat); tailRotor.position.set(0.28, 1.2, -5.6);
      group.add(fuse, cockpit, boom, fin, rotor, tailRotor);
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
    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
    this._buildSky(preset);

    if (preset.id === 'downtown') this._buildDowntown(preset.isNight);
    else if (preset.id === 'harbor') this._buildHarbor(preset.isNight);
    else if (preset.id === 'coastal') this._buildCoastal();
    else if (preset.id === 'cyberpunk') this._buildCyberpunk();
    else if (preset.id === 'desert') this._buildDesert();
    else this._buildAlpine(preset.isNight);
    this._buildDenseSkyline(mapId);
    return preset;
  }

  _buildDowntown(isNight) {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 900)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x162032, roughness: 0.92 })), 0, 0, 0, -Math.PI / 2);
    this._addRoadGrid(isNight, 0x1e293b, 0xfacc15);

    const podium = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.45 }));
    const f1 = this._createFacadeMaterial('#1e3a5f', ['#fde68a', '#bae6fd', '#e0f2fe'], isNight, 4, 4);
    const f2 = this._createFacadeMaterial('#273449', ['#fef08a', '#93c5fd', '#ffffff'], isNight, 5, 4);
    const f3 = this._createFacadeMaterial('#312e59', ['#c4b5fd', '#fde68a', '#7dd3fc'], isNight, 4, 3);

    // Central Park Flower Roundabout at (0, 0) + botanical park
    this._addFlowerCluster(0, 0, [0xf43f5e, 0xfacc15, 0xf472b6], 12, 9.5, false);
    this._addFlowerCluster(24 * S, 8 * S, [0xfb7185, 0xfef08a, 0xc084fc], 8, 6.5, false);
    this._addTree(24 * S - 5, 8 * S - 4, 'park'); this._addTree(24 * S + 5, 8 * S + 4, 'park');

    // Blueprint landmark blocks
    this._buildTower(-24 * S, -24 * S, 6, 15, 15, 7.6, [f1, f2], podium, true, [0x38bdf8, 0xfde68a]); // Bank HQ
    this._buildTower(-8 * S, -24 * S, 5, 14, 14, 7.4, [f2, f1], podium, false, [0x93c5fd, 0x334155]); // Glass Atrium
    this._buildTower(8 * S, -24 * S, 7, 13, 13, 7.8, [f3, f1], podium, true, [0xfde68a, 0x334155]); // Clock Tower
    this._buildTower(24 * S, -24 * S, 3, 16, 12, 7.0, [f2], podium, false, [0x64748b, 0x94a3b8]); // Metro Station
    this._buildTower(24 * S, -8 * S, 6, 14, 14, 7.6, [f1, f3], podium, true, [0x38bdf8, 0x334155]); // News Tower
    this._buildTower(-24 * S, 8 * S, 5, 15, 14, 7.2, [f2, f3], podium, false, [0xc4b5fd, 0x334155]); // Hotel Tower
    const hall = this._addBox({ prefix: 'hall', x: 8 * S, y: 6, z: 8 * S, w: 18, h: 12, d: 18, material: f2, cornice: true, corniceMat: podium, hp: 100 });
    this._addDome({ prefix: 'hdome', x: 8 * S, y: 12.2, z: 8 * S, r: 7.2, material: podium, supportedBy: hall }); // City Hall Dome
    this._addBox({ prefix: 'fuel', x: 16 * S, y: 4.5, z: 24 * S, w: 10, h: 9, d: 10, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626 })), type: 'tank', hp: 45, explosive: true }); // Fuel Station*
    this._buildTower(24 * S, 24 * S, 4, 15, 14, 7.2, [f1, f2], podium, false, [0x38bdf8, 0x334155]); // Tech Plaza
    this._addBridge(0, -10 * S, 24, 14, podium, 0x38bdf8, 3); // Skybridge Overpass
    this._populateBlueprintTraffic(46);
  }

  _buildHarbor(isNight) {
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(900, 0.5, 420)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3f4854, roughness: 0.9 })), 0, -0.25, 190);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 320)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.25, metalness: 0.45 })), 0, -0.18, -120, -Math.PI / 2);
    this._addRoadGrid(isNight, 0x2a3340, 0xf59e0b, [0, 16 * S]);

    const steel = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.38 }));
    this._addBridge(0, -16 * S, 28 * S, 8.5, steel, 0xf59e0b, 5); // Suspension Bridge spanning channel

    const tankMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.3 }));
    [[-24 * S, 8 * S], [-20 * S, 12 * S], [8 * S, 8 * S], [24 * S, 8 * S]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'fuel', x, y: 5.5, z, r: 5.0, h: 11, material: tankMat, type: 'tank', hp: 48, explosive: true, points: 320 });
    });

    const craneMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.35 }));
    [-24 * S, 24 * S].forEach((cx) => {
      const leg = this._addBox({ prefix: 'crn', x: cx - 5, y: 14, z: -24 * S, w: 2.5, h: 28, d: 2.5, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crn', x: cx + 5, y: 14, z: -24 * S, w: 2.5, h: 28, d: 2.5, material: craneMat, type: 'crane', hp: 75 });
      this._addBox({ prefix: 'crnbm', x: cx, y: 29, z: -24 * S, w: 18, h: 2.8, d: 14, material: craneMat, type: 'crane', hp: 60, supportedBy: leg, points: 320 });
    });

    const cMats = [0x0284c7, 0xea580c, 0x16a34a, 0xd97706].map((c) => this._trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.58 })));
    [[-24 * S, -8 * S], [24 * S, -8 * S]].forEach(([x, z], si) => {
      let prev = null;
      for (let l = 0; l < 3; l++) prev = this._addBox({ prefix: 'ctr', x, y: 2.2 + l * 4.4, z, w: 12, h: 4.2, d: 6, material: cMats[(si + l) % cMats.length], type: 'container', hp: 58, supportedBy: prev });
    });

    this._addFlowerCluster(-24 * S, 24 * S, [0xf59e0b, 0xfef08a], 7, 5.5, false);
    this._addFlowerCluster(24 * S, 24 * S, [0xf97316, 0xfacc15], 7, 5.5, false);
    this._populateBlueprintTraffic(38, [0, 16 * S]);
  }

  _buildCoastal() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 260)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.95 })), 0, 0, -105, -Math.PI / 2);
    const oGeo = this._trackGeo(new THREE.PlaneGeometry(900, 340, 44, 24)); oGeo.rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(oGeo, this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.2, metalness: 0.35, flatShading: true })));
    ocean.position.set(0, -0.35, 165); this.mapGroup.add(ocean); this.oceanGeo = oGeo;
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 4.5)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 })), 0, 0.08, 12, -Math.PI / 2);

    const roadMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.86 }));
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
    // Lighthouse landmark
    const lh = this._addCyl({ prefix: 'lht', x: 26 * S, y: 15, z: -26, rTop: 2.2, rBot: 3.8, h: 30, material: trim, points: 300 });
    this._addDome({ prefix: 'lhd', x: 26 * S, y: 30.2, z: -26, r: 2.6, material: this._trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a })), supportedBy: lh });

    // Tropical Hibiscus Gardens & Coconut Palms
    this._addFlowerCluster(8 * S, -48, [0xfb7185, 0xe879f9, 0xfacc15], 9, 6.2, false);
    this._addFlowerCluster(-8 * S, -48, [0xf43f5e, 0xfbbf24, 0xf472b6], 9, 6.2, false);
    [[-18, -36], [0, -34], [18, -36], [-48, -36], [48, -36]].forEach(([x, z]) => this._addTree(x, z, 'palm'));

    // Two arched canal bridges over water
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
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 900)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0d061f, roughness: 0.82 })), 0, 0, 0, -Math.PI / 2);
    this._addRoadGrid(true, 0x160d2e, 0x22d3ee);

    const corp = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.78, roughness: 0.25 }));
    const n1 = this._createFacadeMaterial('#140d2b', ['#e879f9', '#22d3ee', '#f43f5e'], true, 5, 5, '#e879f9');
    const n2 = this._createFacadeMaterial('#0b1530', ['#22d3ee', '#a3e635', '#f472b6'], true, 4, 4, '#22d3ee');
    const holoMat = this._trackMat(new THREE.MeshBasicMaterial({ color: 0xe879f9 }));

    [[-24 * S, -24 * S, 8], [24 * S, -24 * S, 7], [-24 * S, 24 * S, 6], [24 * S, 24 * S, 6], [0, -24 * S, 9]].forEach(([x, z, tiers]) => {
      const top = this._buildTower(x, z, tiers, 16, 15, 8.2, [n1, n2], corp, true, [0xe879f9, 0x22d3ee, 0x312e81]);
      this._addBox({ prefix: 'holo', x, y: tiers * 8.2 + 2.6, z, w: 10, h: 4.2, d: 0.8, material: holoMat, type: 'billboard', hp: 35, supportedBy: top });
    });
    // Bioluminescent Holo-Gardens & Plasma Reactor Core*
    this._addFlowerCluster(-24 * S, 8 * S, [0x22d3ee, 0xe879f9, 0xa3e635], 8, 6.2, true);
    this._addFlowerCluster(0, 8 * S, [0x22d3ee, 0xf472b6], 9, 7.0, true);
    this._addTree(0, 8 * S, 'holo');
    this._addCyl({ prefix: 'rx', x: 24 * S, y: 7, z: 8 * S, r: 6.2, h: 14, material: this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd946ef, emissive: 0xa21caf, emissiveIntensity: 0.8 })), type: 'tank', hp: 50, explosive: true, points: 400 });
    this._addBridge(0, -10 * S, 28 * S, 12, corp, 0xe879f9, 4); // Neon Overpass Bridge
    this._populateBlueprintTraffic(46);
  }

  _buildDesert() {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 900)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.96 })), 0, 0, 0, -Math.PI / 2);
    this._addRoadGrid(false, 0x78716c, 0xfef08a);

    const concrete = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 }));
    const olive = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x4d5d42, roughness: 0.78 }));
    const siloRed = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.4, roughness: 0.35 }));

    // Dry desert canyon trench + Steel Bailey Bridge
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(24, 140)), this._trackMat(new THREE.MeshBasicMaterial({ color: 0x451a03 })), -16 * S, 0.08, -16 * S, -Math.PI / 2);
    this._addBridge(-16 * S, -16 * S, 26, 6.5, concrete, 0xf59e0b, 3);

    // Central airstrip runway
    this._addStatic(this._trackGeo(new THREE.BoxGeometry(120, 0.09, 14)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x374151 })), 10 * S, 0.06, 4 * S);

    // Missile silos*, Ammo Depot*, Hangars & Radar
    [[8 * S, -8 * S], [24 * S, -8 * S], [-24 * S, 24 * S]].forEach(([x, z]) => {
      this._addCyl({ prefix: 'silo', x, y: 6.5, z, r: 5.0, h: 13, material: siloRed, type: 'silo', hp: 50, explosive: true, explosionRadius: 30, explosionForce: 155, explosionDamage: 225, points: 400 });
    });
    [[8 * S, 24 * S], [24 * S, 24 * S]].forEach(([x, z]) => {
      const base = this._addBox({ prefix: 'hgr', x, y: 4.5, z, w: 20, h: 9, d: 15, material: olive, type: 'hangar', hp: 85 });
      this._addDome({ prefix: 'rdr', x, y: 9.2, z, r: 5.2, material: concrete, supportedBy: base, type: 'radar', points: 260 });
    });
    this._addFlowerCluster(-24 * S, 8 * S, [0xf59e0b, 0xfacc15], 6, 5.2, false);
    this._addTree(-24 * S, 8 * S, 'palm');
    this._populateBlueprintTraffic(38);
  }

  _buildAlpine(isNight) {
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(900, 900)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.94 })), 0, 0, 0, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(420, 140)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.2, metalness: 0.4 })), 0, 12, -108, -Math.PI / 2);
    this._addStatic(this._trackGeo(new THREE.PlaneGeometry(420, 140)), this._trackMat(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.22 })), 0, -0.1, 125, -Math.PI / 2);
    this._addRoadGrid(isNight, 0x334155, 0xe2e8f0, [-24 * S, 24 * S]);

    const damMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }));
    this._addBridge(0, -12 * S, 56 * S, 14, damMat, 0x60a5fa, 6); // Hydroelectric Dam Crest Bridge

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

  _detachVehicle(v, origin, radius, force) {
    if (!v.detached) {
      v.detached = true;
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

    // Drop any vehicle crossing a collapsed bridge!
    for (let b = 0; b < this.bridgeZones.length; b++) {
      const bz = this.bridgeZones[b];
      if (!bz.dropped && bz.ids.some((id) => this.physicsWorld.structures.get(id)?.destroyed)) {
        bz.dropped = true;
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
      if (!v.detached) {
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
    const count = 96;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.receiveShadow = false;
    inst.castShadow = false;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ring = i < 48 ? 165 : 235;
      const angle = ((i % 48) / 48) * Math.PI * 2 + (i >= 48 ? 0.065 : 0);
      const jitter = ((i * 37) % 32) - 16;
      const r = ring + jitter;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const w = 16 + ((i * 19) % 18);
      const d = 16 + ((i * 23) % 18);
      const h = (i >= 48 ? 38 : 24) + ((i * 41) % 68);
      dummy.position.set(x, h * 0.5, z);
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
