import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const FIXED_TIME_STEP = 1 / 60;
const MAX_SUB_STEPS = 3;
const HIDDEN_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

const COLLISION_GROUP_GROUND = 1;
const COLLISION_GROUP_STRUCTURE = 2;
const COLLISION_GROUP_DEBRIS = 4;

export class PhysicsWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {Object} [options]
   * @param {number} [options.maxDebris=240]
   * @param {number} [options.maxParticles=320]
   * @param {Function} [options.onStructureDestroyed]
   * @param {Function} [options.onExplosion]
   */
  constructor(scene, options = {}) {
    this.scene = scene;
    this.maxDebris = options.maxDebris ?? 240;
    this.maxParticles = options.maxParticles ?? 320;
    this.onStructureDestroyed = options.onStructureDestroyed ?? null;
    this.onExplosion = options.onExplosion ?? null;

    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -24, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    const solver = new CANNON.GSSolver();
    solver.iterations = 6;
    solver.tolerance = 0.01;
    this.world.solver = solver;

    this.groundMaterial = new CANNON.Material('ground');
    this.structureMaterial = new CANNON.Material('structure');
    this.debrisMaterial = new CANNON.Material('debris');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMaterial, this.debrisMaterial, {
        friction: 0.65,
        restitution: 0.18,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.structureMaterial, this.debrisMaterial, {
        friction: 0.55,
        restitution: 0.15,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMaterial, this.structureMaterial, {
        friction: 0.85,
        restitution: 0.05,
      })
    );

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

  _initDebrisPool() {
    this.debrisGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.debrisMaterialThree = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.15,
    });

    this.debrisMesh = new THREE.InstancedMesh(
      this.debrisGeometry,
      this.debrisMaterialThree,
      this.maxDebris
    );
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.castShadow = false;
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
        collisionFilterMask:
          COLLISION_GROUP_GROUND |
          COLLISION_GROUP_STRUCTURE |
          COLLISION_GROUP_DEBRIS,
      });

      this.debrisPool.push({
        index: i,
        body,
        active: false,
        life: 0,
        maxLife: 6.5,
        scale: new THREE.Vector3(1, 1, 1),
      });
    }

    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.debrisMesh);
  }

  _initParticlePool() {
    this.particleGeometry = new THREE.DodecahedronGeometry(0.5, 0);
    this.particleMaterialThree = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });

    this.particleMesh = new THREE.InstancedMesh(
      this.particleGeometry,
      this.particleMaterialThree,
      this.maxParticles
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    this.particlePool = [];
    this.particleCursor = 0;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particleMesh.setMatrixAt(i, HIDDEN_MATRIX);
      this.particleMesh.setColorAt(i, this._tmpColor.setHex(0xff7722));

      this.particlePool.push({
        index: i,
        active: false,
        life: 0,
        maxLife: 1.0,
        size: 1.0,
        gravity: -10,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
      });
    }

    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.particleMesh);
  }

  registerStructure(config) {
    const {
      id,
      mesh,
      type = 'building',
      size,
      position,
      hp = 100,
      impulseThreshold = 55,
      explosive = false,
      explosionRadius = 18,
      explosionForce = 95,
      explosionDamage = 135,
      debrisColors = [0x64748b, 0x94a3b8, 0x334155],
      debrisCount = 10,
      supportedBy = null,
      points = 100,
      shapeType = 'box',
      radius = null,
    } = config;

    const cannonShape =
      shapeType === 'cylinder' && radius !== null
        ? new CANNON.Box(new CANNON.Vec3(radius, size.y * 0.5, radius))
        : new CANNON.Box(
            new CANNON.Vec3(size.x * 0.5, size.y * 0.5, size.z * 0.5)
          );

    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: cannonShape,
      material: this.structureMaterial,
      position: new CANNON.Vec3(position.x, position.y, position.z),
      collisionFilterGroup: COLLISION_GROUP_STRUCTURE,
      collisionFilterMask:
        COLLISION_GROUP_GROUND |
        COLLISION_GROUP_STRUCTURE |
        COLLISION_GROUP_DEBRIS,
    });

    if (mesh.quaternion) {
      body.quaternion.set(
        mesh.quaternion.x,
        mesh.quaternion.y,
        mesh.quaternion.z,
        mesh.quaternion.w
      );
    }

    const structure = {
      id,
      mesh,
      body,
      type,
      size: { x: size.x, y: size.y, z: size.z },
      position: { x: position.x, y: position.y, z: position.z },
      hp,
      maxHp: hp,
      impulseThreshold,
      explosive,
      explosionRadius,
      explosionForce,
      explosionDamage,
      debrisColors,
      debrisCount,
      supportedBy,
      points,
      destroyed: false,
      collapseQueued: false,
    };

    body.addEventListener('collide', (event) => {
      if (structure.destroyed) return;
      const impactVel = Math.abs(event.contact.getImpactVelocityAlongNormal());
      const otherMass = event.body.mass > 0 ? event.body.mass : 1;
      const impulse = impactVel * otherMass;
      if (impulse >= structure.impulseThreshold) {
        this.applyImpact(
          body,
          event.body.position,
          impulse,
          impulse * 0.45
        );
      }
    });

    this.world.addBody(body);
    this.structures.set(id, structure);
    this.bodyToStructure.set(body.id, structure);

    if (supportedBy) {
      let list = this.childrenBySupport.get(supportedBy);
      if (!list) {
        list = [];
        this.childrenBySupport.set(supportedBy, list);
      }
      list.push(id);
    }

    return structure;
  }

  applyImpact(body, impactOrigin, impulseMagnitude, damage) {
    const structure = this.bodyToStructure.get(body.id);
    if (!structure || structure.destroyed) return false;

    structure.hp -= damage;

    const hitPos = impactOrigin || body.position;
    this.spawnParticles(hitPos.x, hitPos.y, hitPos.z, 8, {
      color: 0xe2e8f0,
      speed: 11,
      size: 0.7,
      maxLife: 0.55,
      gravity: -16,
    });

    if (
      structure.hp <= 0 ||
      impulseMagnitude >= structure.impulseThreshold * 1.35
    ) {
      this.collapseStructure(
        structure,
        hitPos,
        Math.max(25, Math.min(110, impulseMagnitude * 0.55))
      );
      return true;
    }

    return false;
  }

  applyExplosion(origin, radius = 16, force = 85, damage = 110, isChain = false) {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;

    this.spawnParticles(ox, oy, oz, isChain ? 28 : 22, {
      color: 0xff6b1a,
      altColor: 0xffd166,
      speed: isChain ? 26 : 20,
      size: isChain ? 2.4 : 1.8,
      maxLife: 0.75,
      gravity: 2.5,
    });
    this.spawnParticles(ox, oy + 1.2, oz, 14, {
      color: 0x334155,
      altColor: 0x1e293b,
      speed: 10,
      size: 2.8,
      maxLife: 1.35,
      gravity: 3.5,
    });

    if (this.onExplosion) {
      this.onExplosion({ origin: { x: ox, y: oy, z: oz }, radius, force, isChain });
    }

    const rSq = radius * radius;

    for (const structure of this.structures.values()) {
      if (structure.destroyed) continue;
      const dx = structure.position.x - ox;
      const dy = structure.position.y - oy;
      const dz = structure.position.z - oz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = Math.max(0.15, 1 - dist / radius);
      const appliedDamage = damage * falloff;
      const appliedImpulse = force * falloff;

      structure.hp -= appliedDamage;
      if (
        structure.hp <= 0 ||
        appliedImpulse >= structure.impulseThreshold * 0.9
      ) {
        this.collapseStructure(structure, origin, appliedImpulse);
      }
    }

    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;
      const p = slot.body.position;
      const dx = p.x - ox;
      const dy = p.y - oy;
      const dz = p.z - oz;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq || distSq < 0.0001) continue;

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      const strength = force * 0.45 * falloff;
      this._cannonImpulse.set(
        (dx / dist) * strength,
        (dy / dist) * strength + strength * 0.45,
        (dz / dist) * strength
      );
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

    const count = Math.min(structure.debrisCount, 24);
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * sx * 0.85;
      const py = y + (Math.random() - 0.5) * sy * 0.85;
      const pz = z + (Math.random() - 0.5) * sz * 0.85;

      const chunkSizeX = Math.max(0.55, Math.min(2.6, sx * (0.2 + Math.random() * 0.22)));
      const chunkSizeY = Math.max(0.55, Math.min(2.6, sy * (0.22 + Math.random() * 0.24)));
      const chunkSizeZ = Math.max(0.55, Math.min(2.6, sz * (0.2 + Math.random() * 0.22)));

      const colorHex =
        structure.debrisColors[i % structure.debrisColors.length];

      const ox = origin ? origin.x : x;
      const oy = origin ? origin.y : y - 1;
      const oz = origin ? origin.z : z;
      const dx = px - ox;
      const dy = Math.max(0.35, py - oy);
      const dz = pz - oz;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const speed = (blastForce * 0.32) * (0.5 + Math.random() * 0.8);

      this.spawnDebris(
        px,
        py,
        pz,
        chunkSizeX,
        chunkSizeY,
        chunkSizeZ,
        (dx / len) * speed,
        (dy / len) * speed + 4 + Math.random() * 6,
        (dz / len) * speed,
        colorHex
      );
    }

    const children = this.childrenBySupport.get(structure.id);
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const child = this.structures.get(children[i]);
        if (child && !child.destroyed && !child.collapseQueued) {
          child.collapseQueued = true;
          this.pendingCollapses.push({
            structure: child,
            origin: { x, y, z },
            force: Math.max(20, blastForce * 0.65),
            delay: 0.08 + Math.random() * 0.14,
          });
        }
      }
    }

    if (structure.explosive) {
      this.pendingExplosions.push({
        origin: { x, y, z },
        radius: structure.explosionRadius,
        force: structure.explosionForce,
        damage: structure.explosionDamage,
        delay: 0.12 + Math.random() * 0.16,
      });
    }

    if (this.onStructureDestroyed) {
      this.onStructureDestroyed(structure);
    }
  }

  spawnDebris(x, y, z, sx, sy, sz, vx, vy, vz, colorHex) {
    const slot = this.debrisPool[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.maxDebris;

    if (slot.active) {
      this.world.removeBody(slot.body);
    }

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 5.0 + Math.random() * 2.5;
    slot.scale.set(sx, sy, sz);

    const halfExtents = slot.body.shapes[0].halfExtents;
    halfExtents.set(sx * 0.5, sy * 0.5, sz * 0.5);
    slot.body.shapes[0].updateConvexPolyhedronRepresentation();
    slot.body.updateBoundingRadius();
    slot.body.mass = Math.max(0.8, sx * sy * sz * 0.9);
    slot.body.updateMassProperties();

    slot.body.position.set(x, y, z);
    slot.body.quaternion.setFromEuler(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );
    slot.body.velocity.set(vx, vy, vz);
    slot.body.angularVelocity.set(
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 9
    );
    slot.body.force.setZero();
    slot.body.torque.setZero();
    slot.body.wakeUp();

    this.world.addBody(slot.body);
    this.debrisMesh.setColorAt(slot.index, this._tmpColor.setHex(colorHex));
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  spawnParticles(x, y, z, count, config = {}) {
    const {
      color = 0xff7722,
      altColor = null,
      speed = 14,
      size = 1.2,
      maxLife = 0.85,
      gravity = -8,
    } = config;

    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = maxLife * (0.65 + Math.random() * 0.7);
      slot.size = size * (0.6 + Math.random() * 0.85);
      slot.gravity = gravity;

      slot.position.set(
        x + (Math.random() - 0.5) * 1.4,
        y + (Math.random() - 0.5) * 1.4,
        z + (Math.random() - 0.5) * 1.4
      );

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.7;
      const spd = speed * (0.35 + Math.random() * 0.85);
      slot.velocity.set(
        Math.cos(theta) * Math.sin(phi) * spd,
        Math.cos(phi) * spd + 2.5,
        Math.sin(theta) * Math.sin(phi) * spd
      );

      const chosenColor =
        altColor !== null && i % 2 === 1 ? altColor : color;
      this.particleMesh.setColorAt(slot.index, this._tmpColor.setHex(chosenColor));
    }

    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  step(deltaTime) {
    const dt = Math.min(deltaTime, 0.05);

    for (let i = this.pendingCollapses.length - 1; i >= 0; i--) {
      const item = this.pendingCollapses[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.pendingCollapses.splice(i, 1);
        this.collapseStructure(item.structure, item.origin, item.force);
      }
    }

    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const item = this.pendingExplosions[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.pendingExplosions.splice(i, 1);
        this.applyExplosion(
          item.origin,
          item.radius,
          item.force,
          item.damage,
          true
        );
      }
    }

    this.world.step(FIXED_TIME_STEP, dt, MAX_SUB_STEPS);

    let debrisDirty = false;
    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;

      debrisDirty = true;
      slot.life += dt;

      if (slot.life >= slot.maxLife || slot.body.position.y < -15) {
        slot.active = false;
        this.world.removeBody(slot.body);
        this.debrisMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
        continue;
      }

      const fadeStart = slot.maxLife * 0.72;
      const shrink =
        slot.life > fadeStart
          ? Math.max(0.01, 1 - (slot.life - fadeStart) / (slot.maxLife - fadeStart))
          : 1;

      this._tmpVec3.set(
        slot.body.position.x,
        slot.body.position.y,
        slot.body.position.z
      );
      this._tmpQuat.set(
        slot.body.quaternion.x,
        slot.body.quaternion.y,
        slot.body.quaternion.z,
        slot.body.quaternion.w
      );
      this._tmpScale.set(
        slot.scale.x * shrink,
        slot.scale.y * shrink,
        slot.scale.z * shrink
      );

      this._tmpMat4.compose(this._tmpVec3, this._tmpQuat, this._tmpScale);
      this.debrisMesh.setMatrixAt(slot.index, this._tmpMat4);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    let particlesDirty = false;
    for (let i = 0; i < this.particlePool.length; i++) {
      const slot = this.particlePool[i];
      if (!slot.active) continue;

      particlesDirty = true;
      slot.life += dt;

      if (slot.life >= slot.maxLife) {
        slot.active = false;
        this.particleMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
        continue;
      }

      slot.velocity.y += slot.gravity * dt;
      slot.position.addScaledVector(slot.velocity, dt);

      const t = slot.life / slot.maxLife;
      const s = slot.size * (1 - t * 0.85);
      this._tmpQuat.identity();
      this._tmpScale.set(s, s, s);
      this._tmpMat4.compose(slot.position, this._tmpQuat, this._tmpScale);
      this.particleMesh.setMatrixAt(slot.index, this._tmpMat4);
    }
    if (particlesDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  clearStructures() {
    this.pendingCollapses.length = 0;
    this.pendingExplosions.length = 0;

    for (const structure of this.structures.values()) {
      if (!structure.destroyed) {
        this.world.removeBody(structure.body);
      }
    }
    this.structures.clear();
    this.bodyToStructure.clear();
    this.childrenBySupport.clear();

    for (let i = 0; i < this.debrisPool.length; i++) {
      const slot = this.debrisPool[i];
      if (slot.active) {
        slot.active = false;
        this.world.removeBody(slot.body);
      }
      this.debrisMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.particlePool.length; i++) {
      const slot = this.particlePool[i];
      slot.active = false;
      this.particleMesh.setMatrixAt(slot.index, HIDDEN_MATRIX);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  getDestructionStats() {
    let total = 0;
    let destroyed = 0;
    for (const structure of this.structures.values()) {
      total++;
      if (structure.destroyed) destroyed++;
    }
    return {
      total,
      destroyed,
      percent: total > 0 ? Math.round((destroyed / total) * 100) : 0,
    };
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
