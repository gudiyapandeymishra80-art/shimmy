import { VoxelDestructionSystem } from './VoxelDestruction.js';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const FIXED_TIME_STEP = 1 / 60;
const MAX_SUB_STEPS = 3;
const HIDDEN_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

const COLLISION_GROUP_GROUND = 1;
const COLLISION_GROUP_STRUCTURE = 2;
const COLLISION_GROUP_DEBRIS = 4;

export class PhysicsWorld {
  constructor(scene, options = {}) {
    this.voxelSystem = new VoxelDestructionSystem(scene, this);
    this.scene = scene;
    this.maxDebris = options.maxDebris ?? 150;
    this.maxParticles = options.maxParticles ?? 320;
    this.onStructureDestroyed = options.onStructureDestroyed ?? null;
    this.onExplosion = options.onExplosion ?? null;
    this.onShadowDirty = options.onShadowDirty ?? null;
    this.spatialCellSize = 40;
    this.spatialGrid = new Map();
    this.activeDebrisCount = 0;

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -24, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    const solver = new CANNON.GSSolver();
    solver.iterations = 6;
    solver.tolerance = 0.01;
    this.world.solver = solver;

    this.groundMaterial = new CANNON.Material('ground');
    this.structureMaterial = new CANNON.Material('structure');
    this.debrisMaterial = new CANNON.Material('debris');

    this.world.addContactMaterial(new CANNON.ContactMaterial(this.groundMaterial, this.debrisMaterial, { friction: 0.68, restitution: 0.16 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.structureMaterial, this.debrisMaterial, { friction: 0.55, restitution: 0.18 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.groundMaterial, this.structureMaterial, { friction: 0.85, restitution: 0.05 }));

    this.groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
      material: this.groundMaterial,
      collisionFilterGroup: COLLISION_GROUP_GROUND,
      collisionFilterMask: COLLISION_GROUP_STRUCTURE | COLLISION_GROUP_DEBRIS,
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);

    this.structures = new Map();
    this.bodyToStructure = new Map();
    this.childrenBySupport = new Map();
    this.clonedDamageMaterials = [];
    this.pendingCollapses = [];
    this.pendingExplosions = [];

    this._tmpVec3 = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpMat4 = new THREE.Matrix4();
    this._tmpColor = new THREE.Color();
    this._cannonImpulse = new CANNON.Vec3();

    this._initDebrisPool();
    this.meltingStructures = new Set();
    this._initParticlePool();
    this._initCraterPool();
  }

  getDistanceFalloff(distance, radius, exponent = 1.8) {
    if (radius <= 0 || distance >= radius) return 0;
    const norm = Math.max(0, 1 - distance / radius);
    return Math.pow(norm, exponent);
  }

  _initDebrisPool() {
    this.debrisGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.debrisMaterialThree = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.18 });
    this.debrisMesh = new THREE.InstancedMesh(this.debrisGeometry, this.debrisMaterialThree, this.maxDebris);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.receiveShadow = true;
    this.debrisMesh.frustumCulled = false;

    this.debrisPool = [];
    this.debrisCursor = 0;
    for (let i = 0; i < this.maxDebris; i++) {
      this.debrisMesh.setMatrixAt(i, HIDDEN_MATRIX);
      this.debrisMesh.setColorAt(i, this._tmpColor.setHex(0x8899aa));
      const body = new CANNON.Body({
        mass: 1.5,
        shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)),
        material: this.debrisMaterial,
        linearDamping: 0.14,
        angularDamping: 0.24,
        sleepSpeedLimit: 0.65,
        sleepTimeLimit: 0.75,
        collisionFilterGroup: COLLISION_GROUP_DEBRIS,
        collisionFilterMask: COLLISION_GROUP_GROUND | COLLISION_GROUP_STRUCTURE | COLLISION_GROUP_DEBRIS,
      });
      this.debrisPool.push({ index: i, body, active: false, life: 0, maxLife: 5.5, scale: new THREE.Vector3(1, 1, 1) });
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.debrisMesh);
  }

  _initParticlePool() {
    this.particleGeometry = new THREE.DodecahedronGeometry(0.5, 0);
    this.particleMaterialThree = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
    this.particleMesh = new THREE.InstancedMesh(this.particleGeometry, this.particleMaterialThree, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    this.particlePool = [];
    this.particleCursor = 0;
    for (let i = 0; i < this.maxParticles; i++) {
      this.particleMesh.setMatrixAt(i, HIDDEN_MATRIX);
      this.particleMesh.setColorAt(i, this._tmpColor.setHex(0xff7722));
      this.particlePool.push({ index: i, active: false, life: 0, maxLife: 1.0, size: 1.0, gravity: -10, position: new THREE.Vector3(), velocity: new THREE.Vector3() });
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }


  _initCraterPool() {
    this.maxCraters = 64;
    this.craterCursor = 0;
    this.craterGeometry = new THREE.CircleGeometry(1, 18);
    this.craterGeometry.rotateX(-Math.PI / 2);
    this.craterMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.craterMesh = new THREE.InstancedMesh(this.craterGeometry, this.craterMaterial, this.maxCraters);
    this.craterMesh.frustumCulled = false;
    for (let i = 0; i < this.maxCraters; i++) {
      this.craterMesh.setMatrixAt(i, HIDDEN_MATRIX);
      this.craterMesh.setColorAt(i, this._tmpColor.setHex(0x18181b));
    }
    this.craterMesh.instanceMatrix.needsUpdate = true;
    if (this.craterMesh.instanceColor) this.craterMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.craterMesh);
  }

  spawnCrater(x, z, radius = 6, colorHex = 0x18181b) {
    const idx = this.craterCursor;
    this.craterCursor = (this.craterCursor + 1) % this.maxCraters;
    this._tmpVec3.set(x, 0.19, z);
    this._tmpQuat.identity();
    this._tmpScale.set(radius, 1, radius);
    this._tmpMat4.compose(this._tmpVec3, this._tmpQuat, this._tmpScale);
    this.craterMesh.setMatrixAt(idx, this._tmpMat4);
    this.craterMesh.setColorAt(idx, this._tmpColor.setHex(colorHex));
    this.craterMesh.instanceMatrix.needsUpdate = true;
    if (this.craterMesh.instanceColor) this.craterMesh.instanceColor.needsUpdate = true;
  }

  _distanceToBox(px, py, pz, structure) {
    const hx = structure.size.x * 0.5;
    const hy = structure.size.y * 0.5;
    const hz = structure.size.z * 0.5;
    const dx = Math.max(0, Math.abs(px - structure.position.x) - hx);
    const dy = Math.max(0, Math.abs(py - structure.position.y) - hy);
    const dz = Math.max(0, Math.abs(pz - structure.position.z) - hz);
    return Math.hypot(dx, dy, dz);
  }


  _cellCoord(v) { return Math.floor(v / this.spatialCellSize); }

  _addToSpatialGrid(structure) {
    const hx = structure.size.x * 0.5;
    const hz = structure.size.z * 0.5;
    const minCx = this._cellCoord(structure.position.x - hx);
    const maxCx = this._cellCoord(structure.position.x + hx);
    const minCz = this._cellCoord(structure.position.z - hz);
    const maxCz = this._cellCoord(structure.position.z + hz);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = this.spatialGrid.get(key);
        if (!bucket) { bucket = []; this.spatialGrid.set(key, bucket); }
        bucket.push(structure);
      }
    }
  }

  _querySpatialRadius(ox, oz, radius) {
    const minCx = this._cellCoord(ox - radius);
    const maxCx = this._cellCoord(ox + radius);
    const minCz = this._cellCoord(oz - radius);
    const maxCz = this._cellCoord(oz + radius);
    const out = new Set();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.spatialGrid.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) out.add(bucket[i]);
      }
    }
    return out;
  }

  // BFS flood-fill: drop only disconnected floating upper islands when their base is destroyed
  _runStructuralBFS(destroyedStructure, origin, blastForce) {
    const startChildren = this.childrenBySupport.get(destroyedStructure.id);
    if (!startChildren || !startChildren.length) return;

    const toCheck = [];
    for (let i = 0; i < startChildren.length; i++) {
      const ch = this.structures.get(startChildren[i]);
      if (ch && !ch.destroyed && !ch.collapseQueued) toCheck.push(ch);
    }

    for (const seed of toCheck) {
      if (seed.destroyed || seed.collapseQueued) continue;
      // Walk support graph from seed to see if any intact ground-anchored node is reachable
      const visited = new Set([seed.id]);
      const queue = [seed];
      let anchored = false;

      while (queue.length > 0) {
        const cur = queue.shift();
        const bottomY = cur.position.y - cur.size.y * 0.5;
        if (bottomY <= 1.6 || !cur.supportedBy) {
          anchored = true;
          break;
        }
        // Check support parent
        const parent = this.structures.get(cur.supportedBy);
        if (parent && !parent.destroyed && !visited.has(parent.id)) {
          visited.add(parent.id);
          queue.push(parent);
        }
        // Check intact children
        const kids = this.childrenBySupport.get(cur.id);
        if (kids) {
          for (let k = 0; k < kids.length; k++) {
            const kn = this.structures.get(kids[k]);
            if (kn && !kn.destroyed && !visited.has(kn.id)) {
              visited.add(kn.id);
              queue.push(kn);
            }
          }
        }
      }

      if (!anchored) {
        // Disconnected floating island -> drop realistically with staggered gravity timing
        for (const vid of visited) {
          const floating = this.structures.get(vid);
          if (floating && !floating.destroyed && !floating.collapseQueued) {
            floating.collapseQueued = true;
            this.pendingCollapses.push({
              structure: floating,
              origin,
              force: Math.max(16, blastForce * 0.45),
              delay: 0.08 + Math.random() * 0.18,
            });
          }
        }
      }
    }
  }

  registerStructure(config) {
    const {
      id, mesh, type = 'building', size, position, hp = 100, impulseThreshold = 55,
      explosive = false, explosionRadius = 22, explosionForce = 110, explosionDamage = 155,
      debrisColors = [0x64748b, 0x94a3b8, 0x334155], debrisCount = 10,
      supportedBy = null, points = 120, shapeType = 'box', radius = null,
    } = config;

    const cannonShape = shapeType === 'cylinder' && radius !== null
      ? new CANNON.Box(new CANNON.Vec3(radius, size.y * 0.5, radius))
      : new CANNON.Box(new CANNON.Vec3(size.x * 0.5, size.y * 0.5, size.z * 0.5));

    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: cannonShape,
      material: this.structureMaterial,
      position: new CANNON.Vec3(position.x, position.y, position.z),
      collisionFilterGroup: COLLISION_GROUP_STRUCTURE,
      collisionFilterMask: COLLISION_GROUP_GROUND | COLLISION_GROUP_STRUCTURE | COLLISION_GROUP_DEBRIS,
    });

    const structure = {
      id, mesh, body, type,
      size: { x: size.x, y: size.y, z: size.z },
      position: { x: position.x, y: position.y, z: position.z },
      hp, maxHp: hp, impulseThreshold, explosive,
      explosionRadius, explosionForce, explosionDamage,
      debrisColors, debrisCount, supportedBy, points,
      destroyed: false, collapseQueued: false, damagedVisual: false, meltFactor: 0, frozen: false, electrified: 0, lastDamageType: "blast",
    };

    // Only allow physical bounce from debris blocks; never let stray debris wipe out entire buildings.
    body.addEventListener('collide', (event) => {
      if (structure.destroyed) return;
      if (event.body.collisionFilterGroup === COLLISION_GROUP_DEBRIS) return;
      const impactVel = Math.abs(event.contact.getImpactVelocityAlongNormal());
      const otherMass = event.body.mass > 0 ? event.body.mass : 1;
      const impulse = impactVel * otherMass;
      if (impulse >= structure.impulseThreshold) {
        this.damageStructure(structure, Math.min(35, impulse * 0.25), event.body.position, impulse * 0.45);
      }
    });

    this.world.addBody(body);
    this.structures.set(id, structure);
    this.bodyToStructure.set(body.id, structure);
    this._addToSpatialGrid(structure);
    if (supportedBy) {
      let list = this.childrenBySupport.get(supportedBy);
      if (!list) { list = []; this.childrenBySupport.set(supportedBy, list); }
      list.push(id);
    }
    return structure;
  }

  damageStructure(structure, damage, origin, force = 40, damageType = 'blast') {
    if (origin && structure && structure.type !== 'road' && structure.type !== 'bridge' && !structure.destroyed && this.voxelSystem) {
      const carveR = Math.max(3.2, Math.min(16, 2.8 + force * 0.095));
      const res = this.voxelSystem.carveSphere(structure, origin, carveR, force, damageType);
      if (res && res.carved > 0) {
        structure.hp = Math.max(0, Math.round(structure.maxHp * res.remaining));
        if (damageType === 'melt') this.spawnParticles(origin.x, origin.y, origin.z, 4, { color: 0xff5a1f, altColor: 0xfef08a, speed: 6, size: 1.0, maxLife: 0.65, gravity: 4 });
        if (res.remaining <= 0.04) {
          structure.destroyed = true;
          this.destroyedCount = (this.destroyedCount || 0) + 1;
          this.score = (this.score || 0) + (structure.points || 120);
        } else {
          this.score = (this.score || 0) + Math.min(45, res.carved * 3);
        }
        if (this.onScoreChange) this.onScoreChange(this.getDestructionStats());
        return;
      }
    }
    const _isBld = structure && (structure.type === 'building' || structure.type === 'landmark' || !structure.type);
    if (_isBld && damage > 0 && structure.maxHp && force < 145) damage = Math.min(damage, structure.maxHp * 0.45);
    // Localized impact cap: prevent single blast from vaporizing entire buildings
    const isSlice = structure && (structure.type === 'building' || structure.type === 'landmark' || !structure.type);
    if (isSlice && damage > 0 && structure.maxHp) {
      damage = Math.min(damage, structure.maxHp * 0.58);
    }
    if (!structure || structure.destroyed || damage <= 0) return false;

    // Brittle bonus when hitting frozen structures
    let finalDamage = damage;
    if (structure.frozen && damageType !== 'cryo') {
      finalDamage *= 1.45;
    }

    structure.lastDamageType = damageType;
    structure.hp -= finalDamage;

    const mesh = structure.mesh;
    const applyTint = (tintHex, emissiveHex, emInt, roughness = null) => {
      const target = mesh.isMesh ? mesh : (mesh.children && mesh.children[0]);
      if (!target || !target.isMesh || !target.material || Array.isArray(target.material)) return;
      if (!target.userData._clonedForDmg) {
        const cloned = target.material.clone();
        target.material = cloned;
        target.userData._clonedForDmg = true;
        this.clonedDamageMaterials.push(cloned);
      }
      const mat = target.material;
      if (mat.color && tintHex !== null) mat.color.lerp(this._tmpColor.setHex(tintHex), 0.35);
      if (mat.emissive && emissiveHex !== null) {
        mat.emissive.setHex(emissiveHex);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, emInt);
      }
      if (roughness !== null && mat.roughness !== undefined) mat.roughness = roughness;
    };

    if (damageType === 'melt') {
      structure.meltFactor = Math.min(1, structure.meltFactor + Math.min(0.28, finalDamage / Math.max(30, structure.maxHp)));
      structure.debrisColors = [0xff4500, 0xf97316, 0x27272a];
      applyTint(0x3b1d14, 0xff4500, 0.9 + structure.meltFactor * 1.4, 0.32);
      this.meltingStructures.add(structure);
      this.spawnParticles(structure.position.x, structure.position.y, structure.position.z, 2, {
        color: 0xff5a1f, altColor: 0xfef08a, speed: 5, size: 0.95, maxLife: 0.65, gravity: 5,
      });
    } else if (damageType === 'cryo') {
      structure.frozen = true;
      structure.debrisColors = [0x67e8f9, 0xe0f2fe, 0x38bdf8];
      applyTint(0x99f6e4, 0x06b6d4, 0.45, 0.14);
      this.spawnParticles(structure.position.x, structure.position.y, structure.position.z, 3, {
        color: 0xa5f3fc, altColor: 0xffffff, speed: 6, size: 0.85, maxLife: 0.55, gravity: -3,
      });
    } else if (damageType === 'electric') {
      structure.electrified = 0.6;
      applyTint(0x1e293b, 0x38bdf8, 1.4, 0.4);
      this.spawnParticles(structure.position.x, structure.position.y, structure.position.z, 2, {
        color: 0x60a5fa, altColor: 0xe0f2fe, speed: 9, size: 0.65, maxLife: 0.35, gravity: -2,
      });
    } else if (damageType === 'seismic') {
      if (origin) {
        mesh.position.x += (Math.random() - 0.5) * 0.25;
        mesh.position.z += (Math.random() - 0.5) * 0.25;
      }
      applyTint(0x475569, null, 0);
    }

    if (structure.hp <= 0) {
      if (structure.type === 'road') {
        this.spawnCrater(structure.position.x, structure.position.z, Math.max(structure.size.x, structure.size.z) * 0.42, damageType === 'melt' ? 0x7c2d12 : 0x111827);
      }
      this.collapseStructure(structure, origin, force);
      return true;
    }

    if (!structure.damagedVisual && structure.hp <= structure.maxHp * 0.6) {
      structure.damagedVisual = true;
      if (damageType === 'blast' || damageType === 'kinetic') {
        applyTint(0x334155, null, 0);
      }
      if (structure.type !== 'road') {
        const dirX = origin ? Math.sign(structure.position.x - origin.x) : 1;
        mesh.rotation.z += dirX * -0.055;
        mesh.rotation.x += (Math.random() - 0.5) * 0.045;
      }
      this.spawnParticles(structure.position.x, structure.position.y, structure.position.z, 4, {
        color: 0x475569, altColor: 0x94a3b8, speed: 6, size: 1.0, maxLife: 0.65, gravity: 2,
      });
    }
    return false;
  }

  applyExplosion(origin, radius = 20, force = 95, damage = 135, isChain = false, damageType = 'blast') {
    const ox = origin.x, oy = origin.y, oz = origin.z;
    this.spawnParticles(ox, oy, oz, isChain ? 26 : 20, { color: 0xff6b1a, altColor: 0xffd166, speed: isChain ? 26 : 20, size: isChain ? 2.4 : 1.8, maxLife: 0.75, gravity: 2.5 });
    this.spawnParticles(ox, oy + 1.2, oz, 12, { color: 0x334155, altColor: 0x1e293b, speed: 10, size: 2.8, maxLife: 1.3, gravity: 3.5 });
    if (oy < 12) this.spawnCrater(ox, oz, Math.min(20, radius * 0.36), damageType === 'melt' ? 0x7c2d12 : damageType === 'cryo' ? 0x0891b2 : 0x111827);
    if (this.onExplosion) this.onExplosion({ origin: { x: ox, y: oy, z: oz }, radius, force, isChain, damageType });

    const rSq = radius * radius;
    const nearby = this._querySpatialRadius(ox, oz, radius);
    for (const structure of nearby) {
      if (structure.destroyed) continue;
      const dx = structure.position.x - ox, dy = structure.position.y - oy, dz = structure.position.z - oz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq) continue;
      const dist = this._distanceToBox(ox, oy, oz, structure);
      if (dist > radius) continue;
      const falloff = this.getDistanceFalloff(dist, radius, 1.8);
      if (falloff <= 0.01) continue;
      const localFalloff = Math.pow(Math.max(0, falloff), 2.1);
      if (localFalloff >= 0.08) this.damageStructure(structure, damage * localFalloff, origin, force * localFalloff, damageType);
    }

    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;
      const p = slot.body.position;
      const dx = p.x - ox, dy = p.y - oy, dz = p.z - oz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq || distSq < 0.0001) continue;
      const dist = Math.sqrt(distSq);
      const falloff = this.getDistanceFalloff(dist, radius, 1.5);
      const strength = force * 0.35 * falloff;
      this._cannonImpulse.set((dx / dist) * strength, (dy / dist) * strength + strength * 0.4, (dz / dist) * strength);
      slot.body.wakeUp();
      slot.body.applyImpulse(this._cannonImpulse);
    }
  }

  collapseStructure(structure, origin, blastForce = 45) {
    if (!structure || structure.destroyed) return;
    structure.destroyed = true;
    structure.hp = 0;
    structure.mesh.visible = false;

    this.bodyToStructure.delete(structure.body.id);
    this.world.removeBody(structure.body);

    const { x, y, z } = structure.position;
    const { x: sx, y: sy, z: sz } = structure.size;
    if (this.onShadowDirty) this.onShadowDirty();
    const count = structure.type === "road" ? 6 : 8;
    const nx = structure.type === 'road' ? 3 : 2;
    const ny = structure.type === 'road' ? 1 : 2;
    const nz = 2;
    const bx = Math.max(0.7, Math.min(2.6, sx / nx * 0.72));
    const by = Math.max(0.6, Math.min(2.6, sy / ny * 0.72));
    const bz = Math.max(0.7, Math.min(2.6, sz / nz * 0.72));
    let ci = 0;
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          const px = x + ((ix + 0.5) / nx - 0.5) * sx * 0.82;
          const py = y + ((iy + 0.5) / ny - 0.5) * sy * 0.82;
          const pz = z + ((iz + 0.5) / nz - 0.5) * sz * 0.82;
          const colorHex = structure.debrisColors[ci % structure.debrisColors.length];
          ci++;
          const ox = origin ? origin.x : x, oy = origin ? origin.y : y - 1, oz = origin ? origin.z : z;
          const dx = px - ox, dy = Math.max(0.35, py - oy), dz = pz - oz;
          const len = Math.hypot(dx, dy, dz) || 1;
          const speed = Math.max(5.5, blastForce * 0.28) * (0.55 + Math.random() * 0.55);
          this.spawnDebris(px, py, pz, bx, by, bz, (dx / len) * speed, (dy / len) * speed + 3.5, (dz / len) * speed, colorHex);
        }
      }
    }

    // Strictly localized destruction: only propagate light shock damage to directly resting upper chunk, never wipe whole tower
    const children = this.childrenBySupport.get(structure.id);
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const child = this.structures.get(children[i]);
        if (child && !child.destroyed) {
          this.damageStructure(child, Math.round(child.maxHp * 0.08), { x, y, z }, Math.max(8, blastForce * 0.22));
        }
      }
    }

    if (structure.explosive) {
      this.pendingExplosions.push({ origin: { x, y, z }, radius: structure.explosionRadius, force: structure.explosionForce, damage: structure.explosionDamage, delay: 0.12 + Math.random() * 0.16 });
    }
    if (blastForce >= 65) if (blastForce >= 145) if (blastForce >= 145) if (blastForce >= 145) this._runStructuralBFS(structure, { x, y, z }, blastForce);
    if (this.onStructureDestroyed) this.onStructureDestroyed(structure);
  }

  spawnDebris(x, y, z, sx, sy, sz, vx, vy, vz, colorHex) {
    const slot = this.debrisPool[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.maxDebris;
    if (slot.active) { this.world.removeBody(slot.body); } else { this.activeDebrisCount++; }

    slot.active = true;
    slot.life = 0;
    slot.maxLife = this.activeDebrisCount > 95 ? (2.4 + Math.random() * 1.1) : (4.0 + Math.random() * 1.8);
    slot.scale.set(sx, sy, sz);

    const he = slot.body.shapes[0].halfExtents;
    he.set(sx * 0.5, sy * 0.5, sz * 0.5);
    slot.body.shapes[0].updateConvexPolyhedronRepresentation();
    slot.body.updateBoundingRadius();
    slot.body.mass = Math.min(4.0, Math.max(0.8, sx * sy * sz * 0.25));
    slot.body.updateMassProperties();
    slot.body.position.set(x, y, z);
    slot.body.quaternion.setFromEuler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    slot.body.velocity.set(vx, vy, vz);
    slot.body.angularVelocity.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    slot.body.force.setZero();
    slot.body.torque.setZero();
    slot.body.wakeUp();
    this.world.addBody(slot.body);

    this.debrisMesh.setColorAt(slot.index, this._tmpColor.setHex(colorHex));
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  spawnParticles(x, y, z, count, config = {}) {
    const { color = 0xff7722, altColor = null, speed = 14, size = 1.2, maxLife = 0.85, gravity = -8 } = config;
    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
      slot.active = true;
      slot.life = 0;
      slot.maxLife = maxLife * (0.65 + Math.random() * 0.7);
      slot.size = size * (0.6 + Math.random() * 0.85);
      slot.gravity = gravity;
      slot.position.set(x + (Math.random() - 0.5) * 1.4, y + (Math.random() - 0.5) * 1.4, z + (Math.random() - 0.5) * 1.4);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const spd = speed * (0.35 + Math.random() * 0.85);
      slot.velocity.set(Math.cos(theta) * Math.sin(phi) * spd, Math.cos(phi) * spd + 2.5, Math.sin(theta) * Math.sin(phi) * spd);
      this.particleMesh.setColorAt(slot.index, this._tmpColor.setHex(altColor !== null && i % 2 === 1 ? altColor : color));
    }
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  step(deltaTime) {
    const dt = Math.min(deltaTime, 0.05);
    for (let i = this.pendingCollapses.length - 1; i >= 0; i--) {
      const item = this.pendingCollapses[i];
      item.delay -= dt;
      if (item.delay <= 0) { this.pendingCollapses.splice(i, 1); this.collapseStructure(item.structure, item.origin, item.force); }
    }
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const item = this.pendingExplosions[i];
      item.delay -= dt;
      if (item.delay <= 0) { this.pendingExplosions.splice(i, 1); this.applyExplosion(item.origin, item.radius, item.force, item.damage, true, item.damageType || 'blast'); }
    }

    this.world.step(FIXED_TIME_STEP, dt, MAX_SUB_STEPS);

    for (const st of this.meltingStructures) {
      if (st.destroyed) { this.meltingStructures.delete(st); continue; }
      const targetScaleY = Math.max(0.32, 1 - st.meltFactor * 0.58);
      st.mesh.scale.y += (targetScaleY - st.mesh.scale.y) * Math.min(1, dt * 3.5);
      const baseBottom = st.position.y - st.size.y * 0.5;
      st.mesh.position.y = baseBottom + st.size.y * st.mesh.scale.y * 0.5;
      if (Math.random() < 0.08) {
        this.spawnParticles(st.position.x, st.mesh.position.y + st.size.y * st.mesh.scale.y * 0.45, st.position.z, 1, {
          color: 0xff5a1f, altColor: 0xfde047, speed: 3.5, size: 0.75, maxLife: 0.55, gravity: 4,
        });
      }
    }

    let dDirty = false;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;
      dDirty = true;
      slot.life += dt;
      if (slot.life >= slot.maxLife || slot.body.position.y < -15) {
        slot.active = false;
        this.activeDebrisCount = Math.max(0, this.activeDebrisCount - 1);
        this.world.removeBody(slot.body);
        this.debrisMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
        continue;
      }
      const fadeStart = slot.maxLife * 0.72;
      const shrink = slot.life > fadeStart ? Math.max(0.01, 1 - (slot.life - fadeStart) / (slot.maxLife - fadeStart)) : 1;
      this._tmpVec3.set(slot.body.position.x, slot.body.position.y, slot.body.position.z);
      this._tmpQuat.set(slot.body.quaternion.x, slot.body.quaternion.y, slot.body.quaternion.z, slot.body.quaternion.w);
      this._tmpScale.set(slot.scale.x * shrink, slot.scale.y * shrink, slot.scale.z * shrink);
      this._tmpMat4.compose(this._tmpVec3, this._tmpQuat, this._tmpScale);
      this.debrisMesh.setMatrixAt(slot.index, this._tmpMat4);
    }
    if (dDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;

    let pDirty = false;
    for (let i = 0; i < this.particlePool.length; i++) {
      const slot = this.particlePool[i];
      if (!slot.active) continue;
      pDirty = true;
      slot.life += dt;
      if (slot.life >= slot.maxLife) { slot.active = false; this.particleMesh.setMatrixAt(slot.index, HIDDEN_MATRIX); continue; }
      slot.velocity.y += slot.gravity * dt;
      slot.position.addScaledVector(slot.velocity, dt);
      const s = slot.size * (1 - (slot.life / slot.maxLife) * 0.85);
      this._tmpQuat.identity();
      this._tmpScale.set(s, s, s);
      this._tmpMat4.compose(slot.position, this._tmpQuat, this._tmpScale);
      this.particleMesh.setMatrixAt(slot.index, this._tmpMat4);
    }
    if (pDirty) this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  clearStructures() {
    this.voxelSystem?.clear();
    this.pendingCollapses.length = 0;
    this.pendingExplosions.length = 0;
    for (const s of this.structures.values()) if (!s.destroyed) this.world.removeBody(s.body);
    this.structures.clear();
    this.bodyToStructure.clear();
    this.childrenBySupport.clear();
    this.spatialGrid.clear();
    this.activeDebrisCount = 0;
    for (let i = 0; i < this.clonedDamageMaterials.length; i++) this.clonedDamageMaterials[i].dispose();
    this.clonedDamageMaterials.length = 0;
    this.meltingStructures.clear();
    if (this.craterMesh) { for (let i = 0; i < this.maxCraters; i++) this.craterMesh.setMatrixAt(i, HIDDEN_MATRIX); this.craterMesh.instanceMatrix.needsUpdate = true; }
    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (slot.active) { slot.active = false; this.world.removeBody(slot.body); }
      this.debrisMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.particlePool.length; i++) { this.particlePool[i].active = false; this.particleMesh.setMatrixAt(this.particlePool[i].index, HIDDEN_MATRIX); }
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  getDestructionStats() {
    let total = 0, destroyed = 0;
    for (const s of this.structures.values()) { total++; if (s.destroyed) destroyed++; }
    return { total, destroyed, percent: total > 0 ? Math.round((destroyed / total) * 100) : 0 };
  }

  dispose() {
    this.voxelSystem?.dispose();
    this.clearStructures();
    this.world.removeBody(this.groundBody);
    this.scene.remove(this.debrisMesh);
    this.debrisGeometry.dispose();
    this.debrisMaterialThree.dispose();
    this.scene.remove(this.particleMesh);
    this.particleGeometry.dispose();
    this.particleMaterialThree.dispose();
    if (this.craterMesh) { this.scene.remove(this.craterMesh); this.craterGeometry.dispose(); this.craterMaterial.dispose(); }
  }
}
