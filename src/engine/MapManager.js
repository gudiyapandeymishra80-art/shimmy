import * as THREE from 'three';

export const MAP_PRESETS = [
  {
    id: 'downtown',
    name: 'Downtown Metropolis',
    skyColor: 0x0f172a,
    fogColor: 0x1e293b,
    fogDensity: 0.0055,
    ambientIntensity: 0.65,
    sunColor: 0xfff3d6,
    sunIntensity: 1.5,
  },
  {
    id: 'harbor',
    name: 'Industrial Harbor',
    skyColor: 0x1c2530,
    fogColor: 0x2d3748,
    fogDensity: 0.006,
    ambientIntensity: 0.6,
    sunColor: 0xffd8a8,
    sunIntensity: 1.4,
  },
  {
    id: 'coastal',
    name: 'Coastal Resort',
    skyColor: 0x38bdf8,
    fogColor: 0xbae6fd,
    fogDensity: 0.0042,
    ambientIntensity: 0.85,
    sunColor: 0xffffff,
    sunIntensity: 1.65,
  },
];

export class MapManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./PhysicsWorld').PhysicsWorld} physicsWorld
   */
  constructor(scene, physicsWorld) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.mapGroup = new THREE.Group();
    this.scene.add(this.mapGroup);

    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.currentMapId = null;
    this._idCounter = 0;
  }

  _nextId(prefix) {
    this._idCounter += 1;
    return `${prefix}_${this._idCounter}`;
  }

  _trackGeo(geometry) {
    this.disposableGeometries.push(geometry);
    return geometry;
  }

  _trackMat(material) {
    this.disposableMaterials.push(material);
    return material;
  }

  _addStaticMesh(geometry, material, x, y, z, receiveShadow = true, castShadow = false) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    this.mapGroup.add(mesh);
    return mesh;
  }

  _addDestructibleBox(config) {
    const {
      prefix = 'blk',
      x,
      y,
      z,
      w,
      h,
      d,
      material,
      type,
      hp,
      impulseThreshold,
      debrisColors,
      debrisCount,
      supportedBy = null,
      points = 100,
      explosive = false,
      explosionRadius = 18,
      explosionForce = 95,
      explosionDamage = 135,
    } = config;

    const geo = this._trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);

    const id = this._nextId(prefix);
    this.physicsWorld.registerStructure({
      id,
      mesh,
      type,
      size: { x: w, y: h, z: d },
      position: { x, y, z },
      hp,
      impulseThreshold,
      debrisColors,
      debrisCount,
      supportedBy,
      points,
      explosive,
      explosionRadius,
      explosionForce,
      explosionDamage,
    });

    return id;
  }

  _addDestructibleCylinder(config) {
    const {
      prefix = 'cyl',
      x,
      y,
      z,
      radius,
      h,
      material,
      type,
      hp,
      impulseThreshold,
      debrisColors,
      debrisCount,
      supportedBy = null,
      points = 150,
      explosive = false,
      explosionRadius = 22,
      explosionForce = 120,
      explosionDamage = 180,
    } = config;

    const geo = this._trackGeo(new THREE.CylinderGeometry(radius, radius, h, 14));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mapGroup.add(mesh);

    const id = this._nextId(prefix);
    this.physicsWorld.registerStructure({
      id,
      mesh,
      type,
      shapeType: 'cylinder',
      radius,
      size: { x: radius * 2, y: h, z: radius * 2 },
      position: { x, y, z },
      hp,
      impulseThreshold,
      debrisColors,
      debrisCount,
      supportedBy,
      points,
      explosive,
      explosionRadius,
      explosionForce,
      explosionDamage,
    });

    return id;
  }

  loadMap(mapId) {
    const preset =
      MAP_PRESETS.find((m) => m.id === mapId) || MAP_PRESETS[0];

    this.clearMap();
    this.currentMapId = preset.id;

    this.scene.background = new THREE.Color(preset.skyColor);
    this.scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

    if (preset.id === 'downtown') {
      this._buildDowntownMetropolis();
    } else if (preset.id === 'harbor') {
      this._buildIndustrialHarbor();
    } else {
      this._buildCoastalResort();
    }

    return preset;
  }

  _buildDowntownMetropolis() {
    const groundGeo = this._trackGeo(new THREE.PlaneGeometry(240, 240));
    const groundMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92 })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.mapGroup.add(ground);

    const roadMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 })
    );
    const stripeMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7 })
    );
    const roadH = this._trackGeo(new THREE.BoxGeometry(160, 0.08, 12));
    const roadV = this._trackGeo(new THREE.BoxGeometry(12, 0.08, 160));
    this._addStaticMesh(roadH, roadMat, 0, 0.04, 0);
    this._addStaticMesh(roadV, roadMat, 0, 0.04, 0);

    const stripeGeo = this._trackGeo(new THREE.BoxGeometry(4, 0.1, 0.45));
    for (let i = -72; i <= 72; i += 12) {
      if (Math.abs(i) < 8) continue;
      this._addStaticMesh(stripeGeo, stripeMat, i, 0.05, 0, false);
    }

    const glassMats = [
      this._trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          metalness: 0.65,
          roughness: 0.22,
        })
      ),
      this._trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x64748b,
          metalness: 0.5,
          roughness: 0.35,
        })
      ),
      this._trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x818cf8,
          metalness: 0.6,
          roughness: 0.25,
        })
      ),
    ];
    const steelMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.7,
        roughness: 0.4,
      })
    );

    const towerCoords = [
      { x: -28, z: -28, tiers: 5, w: 12, d: 12, h: 7.5, mat: 0 },
      { x: -12, z: -30, tiers: 4, w: 10, d: 10, h: 7, mat: 1 },
      { x: 14, z: -28, tiers: 6, w: 12, d: 12, h: 7.5, mat: 2 },
      { x: 32, z: -24, tiers: 4, w: 11, d: 11, h: 7, mat: 0 },
      { x: -28, z: 22, tiers: 5, w: 12, d: 11, h: 7.5, mat: 1 },
      { x: 18, z: 22, tiers: 5, w: 13, d: 12, h: 7.5, mat: 0 },
      { x: -46, z: -6, tiers: 3, w: 10, d: 12, h: 7, mat: 2 },
      { x: 46, z: 6, tiers: 4, w: 10, d: 12, h: 7, mat: 1 },
    ];

    for (let t = 0; t < towerCoords.length; t++) {
      const spec = towerCoords[t];
      let prevId = null;
      for (let f = 0; f < spec.tiers; f++) {
        const taper = 1 - f * 0.04;
        const w = spec.w * taper;
        const d = spec.d * taper;
        const y = spec.h * 0.5 + f * spec.h;
        prevId = this._addDestructibleBox({
          prefix: 'sky',
          x: spec.x,
          y,
          z: spec.z,
          w,
          h: spec.h - 0.12,
          d,
          material: f === 0 ? steelMat : glassMats[(spec.mat + f) % glassMats.length],
          type: 'skyscraper',
          hp: f === 0 ? 115 : 75,
          impulseThreshold: f === 0 ? 60 : 42,
          debrisColors: [0x38bdf8, 0x94a3b8, 0x1e293b],
          debrisCount: 11,
          supportedBy: prevId,
          points: 180 + f * 40,
        });
      }
    }

    const leftPillar = this._addDestructibleBox({
      prefix: 'brp',
      x: -14,
      y: 7,
      z: 0,
      w: 3.2,
      h: 14,
      d: 4,
      material: steelMat,
      type: 'bridge',
      hp: 90,
      impulseThreshold: 48,
      debrisColors: [0x64748b, 0x334155],
      debrisCount: 9,
      points: 160,
    });
    const rightPillar = this._addDestructibleBox({
      prefix: 'brp',
      x: 14,
      y: 7,
      z: 0,
      w: 3.2,
      h: 14,
      d: 4,
      material: steelMat,
      type: 'bridge',
      hp: 90,
      impulseThreshold: 48,
      debrisColors: [0x64748b, 0x334155],
      debrisCount: 9,
      points: 160,
    });

    this._addDestructibleBox({
      prefix: 'brdeck',
      x: -7,
      y: 14.9,
      z: 0,
      w: 14,
      h: 1.8,
      d: 6,
      material: steelMat,
      type: 'bridge',
      hp: 70,
      impulseThreshold: 38,
      debrisColors: [0x94a3b8, 0x475569],
      debrisCount: 10,
      supportedBy: leftPillar,
      points: 200,
    });
    this._addDestructibleBox({
      prefix: 'brdeck',
      x: 7,
      y: 14.9,
      z: 0,
      w: 14,
      h: 1.8,
      d: 6,
      material: steelMat,
      type: 'bridge',
      hp: 70,
      impulseThreshold: 38,
      debrisColors: [0x94a3b8, 0x475569],
      debrisCount: 10,
      supportedBy: rightPillar,
      points: 200,
    });
  }

  _buildIndustrialHarbor() {
    const dockGeo = this._trackGeo(new THREE.BoxGeometry(160, 0.5, 110));
    const dockMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 })
    );
    this._addStaticMesh(dockGeo, dockMat, 0, -0.25, -18);

    const waterGeo = this._trackGeo(new THREE.PlaneGeometry(260, 140));
    const waterMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0c4a6e,
        roughness: 0.25,
        metalness: 0.45,
      })
    );
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.18, 65);
    this.mapGroup.add(water);

    const tankMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        metalness: 0.45,
        roughness: 0.32,
      })
    );
    const tankCapMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef2f2,
        metalness: 0.2,
        roughness: 0.6,
      })
    );

    const tankClusters = [
      { x: -24, z: -22 },
      { x: -13, z: -22 },
      { x: -18.5, z: -12 },
      { x: 18, z: -24 },
      { x: 29, z: -24 },
      { x: 23.5, z: -14 },
      { x: 0, z: -34 },
      { x: 10, z: -34 },
    ];

    for (let i = 0; i < tankClusters.length; i++) {
      const c = tankClusters[i];
      this._addDestructibleCylinder({
        prefix: 'fuel',
        x: c.x,
        y: 4.5,
        z: c.z,
        radius: 4.2,
        h: 9,
        material: i % 3 === 2 ? tankCapMat : tankMat,
        type: 'tank',
        hp: 52,
        impulseThreshold: 30,
        debrisColors: [0xdc2626, 0xf97316, 0x1f2937],
        debrisCount: 14,
        points: 300,
        explosive: true,
        explosionRadius: 21,
        explosionForce: 115,
        explosionDamage: 165,
      });
    }

    const containerColors = [0x0284c7, 0xea580c, 0x16a34a, 0xd97706];
    const containerMats = containerColors.map((color) =>
      this._trackMat(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.6,
          metalness: 0.3,
        })
      )
    );

    const stacks = [
      { x: -22, z: 12, levels: 3 },
      { x: -11, z: 12, levels: 2 },
      { x: 4, z: 12, levels: 3 },
      { x: 15, z: 12, levels: 2 },
      { x: -38, z: -6, levels: 3 },
    ];

    for (let s = 0; s < stacks.length; s++) {
      const st = stacks[s];
      let prevId = null;
      for (let l = 0; l < st.levels; l++) {
        prevId = this._addDestructibleBox({
          prefix: 'ctr',
          x: st.x,
          y: 2 + l * 4,
          z: st.z,
          w: 9.2,
          h: 3.9,
          d: 4.2,
          material: containerMats[(s + l) % containerMats.length],
          type: 'container',
          hp: 65,
          impulseThreshold: 36,
          debrisColors: [containerColors[(s + l) % containerColors.length], 0x334155],
          debrisCount: 8,
          supportedBy: prevId,
          points: 120,
        });
      }
    }

    const craneMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        metalness: 0.55,
        roughness: 0.38,
      })
    );
    const cranePositions = [-16, 20];
    for (let i = 0; i < cranePositions.length; i++) {
      const cx = cranePositions[i];
      const legA = this._addDestructibleBox({
        prefix: 'crn',
        x: cx - 5,
        y: 12,
        z: 28,
        w: 2.2,
        h: 24,
        d: 2.2,
        material: craneMat,
        type: 'crane',
        hp: 80,
        impulseThreshold: 40,
        debrisColors: [0xf59e0b, 0x374151],
        debrisCount: 10,
        points: 220,
      });
      this._addDestructibleBox({
        prefix: 'crn',
        x: cx + 5,
        y: 12,
        z: 28,
        w: 2.2,
        h: 24,
        d: 2.2,
        material: craneMat,
        type: 'crane',
        hp: 80,
        impulseThreshold: 40,
        debrisColors: [0xf59e0b, 0x374151],
        debrisCount: 10,
        points: 220,
      });
      this._addDestructibleBox({
        prefix: 'crnbm',
        x: cx,
        y: 25,
        z: 30,
        w: 16,
        h: 2.4,
        d: 14,
        material: craneMat,
        type: 'crane',
        hp: 65,
        impulseThreshold: 32,
        debrisColors: [0xf59e0b, 0x1f2937],
        debrisCount: 12,
        supportedBy: legA,
        points: 320,
      });
    }
  }

  _buildCoastalResort() {
    const sandGeo = this._trackGeo(new THREE.PlaneGeometry(240, 120));
    const sandMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.95 })
    );
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0, -35);
    sand.receiveShadow = true;
    this.mapGroup.add(sand);

    const oceanGeo = this._trackGeo(new THREE.PlaneGeometry(260, 160));
    const oceanMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.18,
        metalness: 0.3,
      })
    );
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -0.22, 62);
    this.mapGroup.add(ocean);

    const hotelWallMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 })
    );
    const coralMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 })
    );

    const hotels = [
      { x: -28, z: -26, tiers: 4, w: 18, d: 12 },
      { x: 0, z: -32, tiers: 5, w: 22, d: 14 },
      { x: 30, z: -24, tiers: 4, w: 16, d: 12 },
    ];

    for (let h = 0; h < hotels.length; h++) {
      const spec = hotels[h];
      let prevId = null;
      for (let f = 0; f < spec.tiers; f++) {
        prevId = this._addDestructibleBox({
          prefix: 'htl',
          x: spec.x,
          y: 3.5 + f * 6.4,
          z: spec.z,
          w: spec.w - f * 1.1,
          h: 6.2,
          d: spec.d - f * 0.6,
          material: f % 2 === 1 ? coralMat : hotelWallMat,
          type: 'hotel',
          hp: f === 0 ? 95 : 65,
          impulseThreshold: f === 0 ? 50 : 36,
          debrisColors: [0xf8fafc, 0xfb7185, 0x38bdf8],
          debrisCount: 11,
          supportedBy: prevId,
          points: 200 + f * 35,
        });
      }
    }

    const woodMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 })
    );
    const pierX = [-20, 18];
    for (let p = 0; p < pierX.length; p++) {
      const px = pierX[p];
      let supportId = null;
      for (let seg = 0; seg < 4; seg++) {
        const z = 8 + seg * 10;
        const postId = this._addDestructibleBox({
          prefix: 'ppst',
          x: px,
          y: 1.5,
          z,
          w: 6,
          h: 3,
          d: 2.2,
          material: woodMat,
          type: 'pier',
          hp: 45,
          impulseThreshold: 26,
          debrisColors: [0x92400e, 0xd97706],
          debrisCount: 7,
          points: 110,
        });
        this._addDestructibleBox({
          prefix: 'pdeck',
          x: px,
          y: 3.5,
          z,
          w: 8.5,
          h: 1.1,
          d: 9.6,
          material: woodMat,
          type: 'pier',
          hp: 40,
          impulseThreshold: 24,
          debrisColors: [0xb45309, 0xfde68a],
          debrisCount: 8,
          supportedBy: supportId || postId,
          points: 140,
        });
        supportId = postId;
      }
    }

    const rockMat = this._trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd6b98c, roughness: 0.96 })
    );
    for (let i = -3; i <= 3; i++) {
      const x = i * 11;
      const baseH = 3.2 + (Math.abs(i) % 2) * 1.4;
      const baseId = this._addDestructibleBox({
        prefix: 'trn',
        x,
        y: baseH * 0.5,
        z: -6,
        w: 8.8,
        h: baseH,
        d: 7.5,
        material: rockMat,
        type: 'terrain',
        hp: 55,
        impulseThreshold: 30,
        debrisColors: [0xd6b98c, 0xfde68a, 0xa8a29e],
        debrisCount: 9,
        points: 90,
      });

      if (Math.abs(i) % 2 === 1) {
        this._addDestructibleBox({
          prefix: 'trn',
          x,
          y: baseH + 1.8,
          z: -6,
          w: 6.2,
          h: 3.4,
          d: 5.5,
          material: rockMat,
          type: 'terrain',
          hp: 42,
          impulseThreshold: 24,
          debrisColors: [0xd6b98c, 0xfde68a],
          debrisCount: 7,
          supportedBy: baseId,
          points: 110,
        });
      }
    }
  }

  clearMap() {
    this.physicsWorld.clearStructures();

    while (this.mapGroup.children.length > 0) {
      this.mapGroup.remove(this.mapGroup.children[0]);
    }

    for (let i = 0; i < this.disposableGeometries.length; i++) {
      this.disposableGeometries[i].dispose();
    }
    this.disposableGeometries.length = 0;

    for (let i = 0; i < this.disposableMaterials.length; i++) {
      this.disposableMaterials[i].dispose();
    }
    this.disposableMaterials.length = 0;
  }

  dispose() {
    this.clearMap();
    this.scene.remove(this.mapGroup);
  }
}
