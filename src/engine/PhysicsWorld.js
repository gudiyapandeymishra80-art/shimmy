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
    this.scene = scene;
    this.maxDebris = options.maxDebris ?? 240;
    this.maxParticles = options.maxParticles ?? 320;
    this.onStructureDestroyed = options.onStructureDestroyed ?? null;
    this.onExplosion = options.onExplosion ?? null;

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

    this.world.addContactMaterial(new CANNON.ContactMaterial(this.groundMaterial, this.debrisMaterial, { friction: 0.65, restitution: 0.18 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.structureMaterial, this.debrisMaterial, { friction: 0.55, restitution: 0.15 }));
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
    this._initParticlePool();
  }

  /**
   * True inverse-distance falloff curve: 1.0 at epicenter, drops sharply toward 0 at edge.
   */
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
        linearDamping: 0.12,
        angularDamping: 0.22,
        sleepSpeedLimit: 0.6,
        sleepTimeLimit: 0.8,
        collisionFilterGroup: COLLISION_GROUP_DEBRIS,
        collisionFilterMask: COLLISION_GROUP_GROUND | COLLISION_GROUP_STRUCTURE | COLLISION_GROUP_DEBRIS,
      });
      this.debrisPool.push({ index: i, body, active: false, life: 0, maxLife: 6.0, scale: new THREE.Vector3(1, 1, 1) });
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
      destroyed: false, collapseQueued: false, damagedVisual: false,
    };

    body.addEventListener('collide', (event) => {
      if (structure.destroyed) return;
      const impactVel = Math.abs(event.contact.getImpactVelocityAlongNormal());
      const otherMass = event.body.mass > 0 ? event.body.mass : 1;
      const impulse = impactVel * otherMass;
      if (impulse >= structure.impulseThreshold) {
        this.damageStructure(structure, impulse * 0.4, event.body.position, impulse * 0.55);
      }
    });

    this.world.addBody(body);
    this.structures.set(id, structure);
    this.bodyToStructure.set(body.id, structure);
    if (supportedBy) {
      let list = this.childrenBySupport.get(supportedBy);
      if (!list) { list = []; this.childrenBySupport.set(supportedBy, list); }
      list.push(id);
    }
    return structure;
  }

  /**
   * Shared damage helper that applies visible scorching & structural tilt before collapse.
   */
  damageStructure(structure, damage, origin, force = 40) {
    if (!structure || structure.destroyed || damage <= 0) return false;
    structure.hp -= damage;

    if (structure.hp <= 0) {
      this.collapseStructure(structure, origin, force);
      return true;
    }

    // Visual partial-damage feedback (only clones material once per damaged segment)
    if (!structure.damagedVisual && structure.hp <= structure.maxHp * 0.58) {
      structure.damagedVisual = true;
      const mesh = structure.mesh;
      if (mesh.material && !Array.isArray(mesh.material)) {
        const cloned = mesh.material.clone();
        if (cloned.color) cloned.color.multiplyScalar(0.56);
        if (cloned.emissiveIntensity !== undefined) cloned.emissiveIntensity *= 0.35;
        mesh.material = cloned;
        this.clonedDamageMaterials.push(cloned);
      }
      mesh.rotation.z += (Math.random() - 0.5) * 0.06;
      mesh.rotation.x += (Math.random() - 0.5) * 0.05;
      this.spawnParticles(structure.position.x, structure.position.y, structure.position.z, 5, {
        color: 0x475569, altColor: 0x94a3b8, speed: 6, size: 1.1, maxLife: 0.7, gravity: 2,
      });
    }
    return false;
  }

  applyExplosion(origin, radius = 20, force = 95, damage = 135, isChain = false) {
    const ox = origin.x, oy = origin.y, oz = origin.z;

    this.spawnParticles(ox, oy, oz, isChain ? 26 : 20, { color: 0xff6b1a, altColor: 0xffd166, speed: isChain ? 26 : 20, size: isChain ? 2.4 : 1.8, maxLife: 0.75, gravity: 2.5 });
    this.spawnParticles(ox, oy + 1.2, oz, 12, { color: 0x334155, altColor: 0x1e293b, speed: 10, size: 2.8, maxLife: 1.3, gravity: 3.5 });
    if (this.onExplosion) this.onExplosion({ origin: { x: ox, y: oy, z: oz }, radius, force, isChain });

    const rSq = radius * radius;
    for (const structure of this.structures.values()) {
      if (structure.destroyed) continue;
      const dx = structure.position.x - ox;
      const dy = structure.position.y - oy;
      const dz = structure.position.z - oz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = this.getDistanceFalloff(dist, radius, 1.8);
      if (falloff <= 0.01) continue;

      this.damageStructure(structure, damage * falloff, origin, force * falloff);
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
      const strength = force * 0.45 * falloff;
      this._cannonImpulse.set((dx / dist) * strength, (dy / dist) * strength + strength * 0.45, (dz / dist) * strength);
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
    const count = Math.min(structure.debrisCount, 18);
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * sx * 0.85;
      const py = y + (Math.random() - 0.5) * sy * 0.85;
      const pz = z + (Math.random() - 0.5) * sz * 0.85;
      const cX = Math.max(0.6, Math.min(2.8, sx * (0.2 + Math.random() * 0.2)));
      const cY = Math.max(0.6, Math.min(2.8, sy * (0.2 + Math.random() * 0.22)));
      const cZ = Math.max(0.6, Math.min(2.8, sz * (0.2 + Math.random() * 0.2)));
      const colorHex = structure.debrisColors[i % structure.debrisColors.length];
      const ox = origin ? origin.x : x, oy = origin ? origin.y : y - 1, oz = origin ? origin.z : z;
      const dx = px - ox, dy = Math.max(0.35, py - oy), dz = pz - oz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const speed = Math.max(6, blastForce * 0.34) * (0.5 + Math.random() * 0.75);
      this.spawnDebris(px, py, pz, cX, cY, cZ, (dx / len) * speed, (dy / len) * speed + 4, (dz / len) * speed, colorHex);
    }

    const children = this.childrenBySupport.get(structure.id);
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const child = this.structures.get(children[i]);
        if (child && !child.destroyed && !child.collapseQueued) {
          child.collapseQueued = true;
          this.pendingCollapses.push({ structure: child, origin: { x, y, z }, force: Math.max(18, blastForce * 0.6), delay: 0.08 + Math.random() * 0.14 });
        }
      }
    }

    if (structure.explosive) {
      this.pendingExplosions.push({ origin: { x, y, z }, radius: structure.explosionRadius, force: structure.explosionForce, damage: structure.explosionDamage, delay: 0.12 + Math.random() * 0.16 });
    }
    if (this.onStructureDestroyed) this.onStructureDestroyed(structure);
  }

  spawnDebris(x, y, z, sx, sy, sz, vx, vy, vz, colorHex) {
    const slot = this.debrisPool[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.maxDebris;
    if (slot.active) this.world.removeBody(slot.body);

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 4.8 + Math.random() * 2.2;
    slot.scale.set(sx, sy, sz);

    const he = slot.body.shapes[0].halfExtents;
    he.set(sx * 0.5, sy * 0.5, sz * 0.5);
    slot.body.shapes[0].updateConvexPolyhedronRepresentation();
    slot.body.updateBoundingRadius();
    slot.body.mass = Math.max(0.8, sx * sy * sz * 0.9);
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
      if (item.delay <= 0) { this.pendingExplosions.splice(i, 1); this.applyExplosion(item.origin, item.radius, item.force, item.damage, true); }
    }

    this.world.step(FIXED_TIME_STEP, dt, MAX_SUB_STEPS);

    let dDirty = false;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;
      dDirty = true;
      slot.life += dt;
      if (slot.life >= slot.maxLife || slot.body.position.y < -15) {
        slot.active = false;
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
    this.pendingCollapses.length = 0;
    this.pendingExplosions.length = 0;
    for (const s of this.structures.values()) if (!s.destroyed) this.world.removeBody(s.body);
    this.structures.clear();
    this.bodyToStructure.clear();
    this.childrenBySupport.clear();
    for (let i = 0; i < this.clonedDamageMaterials.length; i++) this.clonedDamageMaterials[i].dispose();
    this.clonedDamageMaterials.length = 0;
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
    this.clearStructures();
    this.world.removeBody(this.groundBody);
    this.scene.remove(this.debrisMesh);
    this.debrisGeometry.dispose();
    this.debrisMaterialThree.dispose();
    this.scene.remove(this.particleMesh);
    this.particleGeometry.dispose();
    this.particleMaterialThree.dispose();
  }
}
