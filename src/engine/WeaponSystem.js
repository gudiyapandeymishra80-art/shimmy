import * as THREE from 'three';

export const WEAPONS = [
  { id: 'laser', label: 'Ion Laser', color: '#38bdf8' },
  { id: 'nuke', label: 'Tac Nuke', color: '#f97316' },
  { id: 'quake', label: 'Seismic', color: '#facc15' },
  { id: 'blackhole', label: 'Singularity', color: '#a855f7' },
];

export class WeaponSystem {
  constructor(scene, physicsWorld, soundSynth, callbacks = {}) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.soundSynth = soundSynth;
    this.onFlash = callbacks.onFlash ?? null;
    this.onShake = callbacks.onShake ?? null;

    this.activeWeapon = 'nuke';
    this.effectsGroup = new THREE.Group();
    this.scene.add(this.effectsGroup);

    this.laserBeam = null;
    this.laserTimer = 0;
    this.laserOrigin = new THREE.Vector3();
    this.laserDir = new THREE.Vector3(1, 0, 0);

    this.nukes = [];
    this.shockwaves = [];
    this.quakes = [];
    this.singularities = [];

    this._tmpVec = new THREE.Vector3();
    this._initSharedAssets();
  }

  _initSharedAssets() {
    this.laserGeo = new THREE.CylinderGeometry(0.9, 1.35, 110, 12, 1, true);
    this.laserMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.laserCoreGeo = new THREE.CylinderGeometry(0.35, 0.55, 110, 10, 1, true);
    this.laserCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.nukeGeo = new THREE.SphereGeometry(1.4, 14, 14);
    this.nukeMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });

    this.ringGeo = new THREE.RingGeometry(1.2, 2.2, 40);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.holeGeo = new THREE.SphereGeometry(2.6, 18, 18);
    this.holeMat = new THREE.MeshBasicMaterial({ color: 0x05030a });
    this.accretionGeo = new THREE.TorusGeometry(4.2, 0.48, 10, 36);
    this.accretionMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.9,
    });
  }

  setWeapon(weaponId) {
    if (WEAPONS.some((w) => w.id === weaponId)) {
      this.activeWeapon = weaponId;
    }
  }

  fireAt(point) {
    if (!point) return;
    const x = point.x;
    const z = point.z;

    if (this.activeWeapon === 'laser') {
      this._triggerIonLaser(x, z);
    } else if (this.activeWeapon === 'nuke') {
      this._triggerTacticalNuke(x, z);
    } else if (this.activeWeapon === 'quake') {
      this._triggerEarthquake(x, z);
    } else if (this.activeWeapon === 'blackhole') {
      this._triggerSingularity(x, z);
    }
  }

  _triggerIonLaser(x, z) {
    if (!this.laserBeam) {
      const group = new THREE.Group();
      const outer = new THREE.Mesh(this.laserGeo, this.laserMat);
      const inner = new THREE.Mesh(this.laserCoreGeo, this.laserCoreMat);
      outer.position.y = 55;
      inner.position.y = 55;
      group.add(outer, inner);
      this.effectsGroup.add(group);
      this.laserBeam = group;
    }

    this.laserOrigin.set(x - 10, 0, z - 8);
    const angle = Math.atan2(16, 20);
    this.laserDir.set(Math.cos(angle), 0, Math.sin(angle));
    this.laserTimer = 1.65;
    this.laserBeam.visible = true;
    this.laserBeam.position.set(this.laserOrigin.x, 0, this.laserOrigin.z);
    if (this.onShake) this.onShake(0.3);
  }

  _triggerTacticalNuke(x, z) {
    const mesh = new THREE.Mesh(this.nukeGeo, this.nukeMat);
    mesh.position.set(x, 78, z);
    this.effectsGroup.add(mesh);

    this.nukes.push({
      mesh,
      targetX: x,
      targetZ: z,
      vy: -22,
    });
  }

  _triggerEarthquake(x, z) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.35, z);
    this.effectsGroup.add(mesh);

    this.quakes.push({
      mesh,
      mat,
      origin: new THREE.Vector3(x, 0, z),
      radius: 1.5,
      maxRadius: 48,
      speed: 34,
      hitIds: new Set(),
    });

    this.soundSynth.playQuake();
    if (this.onShake) this.onShake(0.85);
  }

  _triggerSingularity(x, z) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.holeGeo, this.holeMat);
    const disk = new THREE.Mesh(this.accretionGeo, this.accretionMat);
    disk.rotation.x = Math.PI * 0.42;
    group.add(core, disk);
    group.position.set(x, 12, z);
    this.effectsGroup.add(group);

    this.singularities.push({
      group,
      disk,
      origin: new THREE.Vector3(x, 12, z),
      timer: 0,
      duration: 2.0,
      radius: 36,
    });

    this.soundSynth.playSingularity(false);
    if (this.onShake) this.onShake(0.45);
  }

  _spawnShockwave(x, z, maxRadius, colorHex) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.6, z);
    this.effectsGroup.add(mesh);

    this.shockwaves.push({
      mesh,
      mat,
      age: 0,
      duration: 0.95,
      maxRadius,
    });
  }

  getActiveProjectilePosition() {
    if (this.nukes.length > 0) {
      return this.nukes[this.nukes.length - 1].mesh.position;
    }
    if (this.singularities.length > 0) {
      return this.singularities[this.singularities.length - 1].origin;
    }
    if (this.laserTimer > 0 && this.laserBeam) {
      return this.laserBeam.position;
    }
    return null;
  }

  update(dt) {
    if (this.laserTimer > 0 && this.laserBeam) {
      this.laserTimer -= dt;
      this.laserOrigin.addScaledVector(this.laserDir, dt * 15);
      this.laserBeam.position.set(this.laserOrigin.x, 0, this.laserOrigin.z);

      this.soundSynth.playLaserTick();
      this.physicsWorld.spawnParticles(
        this.laserOrigin.x,
        1.5,
        this.laserOrigin.z,
        2,
        { color: 0x38bdf8, altColor: 0xe0f2fe, speed: 12, size: 1.0, maxLife: 0.35, gravity: 4 }
      );

      for (const structure of this.physicsWorld.structures.values()) {
        if (structure.destroyed) continue;
        const dx = structure.position.x - this.laserOrigin.x;
        const dz = structure.position.z - this.laserOrigin.z;
        if (dx * dx + dz * dz <= 38) {
          structure.hp -= 190 * dt;
          if (structure.hp <= 0) {
            this.physicsWorld.collapseStructure(
              structure,
              this.laserOrigin,
              52
            );
          }
        }
      }

      if (this.laserTimer <= 0) {
        this.laserBeam.visible = false;
        this.soundSynth.stopLaser();
      }
    }

    for (let i = this.nukes.length - 1; i >= 0; i--) {
      const n = this.nukes[i];
      n.vy -= 48 * dt;
      n.mesh.position.y += n.vy * dt;

      this.physicsWorld.spawnParticles(
        n.mesh.position.x,
        n.mesh.position.y + 1.5,
        n.mesh.position.z,
        2,
        { color: 0xf97316, altColor: 0xfef08a, speed: 5, size: 0.85, maxLife: 0.4, gravity: 2 }
      );

      if (n.mesh.position.y <= 1.2) {
        const origin = { x: n.targetX, y: 2.0, z: n.targetZ };
        this.effectsGroup.remove(n.mesh);
        this.nukes.splice(i, 1);

        this.physicsWorld.applyExplosion(origin, 34, 155, 220, false);
        this._spawnShockwave(n.targetX, n.targetZ, 44, 0xfef08a);
        this.soundSynth.playExplosion(1.9);
        if (this.onFlash) this.onFlash();
        if (this.onShake) this.onShake(1.0);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = sw.age / sw.duration;
      if (t >= 1) {
        this.effectsGroup.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const scale = 1 + t * (sw.maxRadius / 2.2);
      sw.mesh.scale.set(scale, scale, scale);
      sw.mat.opacity = Math.max(0, (1 - t) * 0.92);
    }

    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const q = this.quakes[i];
      q.radius += q.speed * dt;
      const progress = q.radius / q.maxRadius;
      const scale = Math.max(1, q.radius / 2.0);
      q.mesh.scale.set(scale, scale, scale);
      q.mat.opacity = Math.max(0, (1 - progress) * 0.9);

      for (const structure of this.physicsWorld.structures.values()) {
        if (structure.destroyed || q.hitIds.has(structure.id)) continue;
        const dx = structure.position.x - q.origin.x;
        const dz = structure.position.z - q.origin.z;
        const dist = Math.hypot(dx, dz);
        if (Math.abs(dist - q.radius) <= 5.5 && structure.position.y < 14) {
          q.hitIds.add(structure.id);
          structure.hp -= 95;
          if (structure.hp <= 0) {
            this.physicsWorld.collapseStructure(structure, q.origin, 48);
          }
        }
      }

      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d];
        if (!slot.active) continue;
        const dist = Math.hypot(
          slot.body.position.x - q.origin.x,
          slot.body.position.z - q.origin.z
        );
        if (Math.abs(dist - q.radius) < 5) {
          slot.body.wakeUp();
          slot.body.velocity.y += 12 * dt;
        }
      }

      if (q.radius >= q.maxRadius) {
        this.effectsGroup.remove(q.mesh);
        q.mat.dispose();
        this.quakes.splice(i, 1);
      }
    }

    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      s.timer += dt;
      s.disk.rotation.z += dt * 7.5;
      const pulse = 1 + Math.sin(s.timer * 14) * 0.14;
      s.group.scale.set(pulse, pulse, pulse);

      const rSq = s.radius * s.radius;

      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d];
        if (!slot.active) continue;
        const p = slot.body.position;
        this._tmpVec.set(
          s.origin.x - p.x,
          s.origin.y - p.y,
          s.origin.z - p.z
        );
        const distSq = this._tmpVec.lengthSq();
        if (distSq > rSq || distSq < 1) continue;
        const dist = Math.sqrt(distSq);
        this._tmpVec.divideScalar(dist);
        slot.body.wakeUp();
        const pull = 38 * dt * (1.2 - dist / s.radius);
        slot.body.velocity.x += this._tmpVec.x * pull * 6;
        slot.body.velocity.y += this._tmpVec.y * pull * 6;
        slot.body.velocity.z += this._tmpVec.z * pull * 6;
      }

      for (const structure of this.physicsWorld.structures.values()) {
        if (structure.destroyed) continue;
        const dx = structure.position.x - s.origin.x;
        const dy = structure.position.y - s.origin.y;
        const dz = structure.position.z - s.origin.z;
        if (dx * dx + dy * dy + dz * dz <= rSq * 0.55) {
          structure.hp -= 85 * dt;
          if (structure.hp <= 0) {
            this.physicsWorld.collapseStructure(structure, s.origin, 22);
          }
        }
      }

      if (s.timer >= s.duration) {
        this.effectsGroup.remove(s.group);
        this.singularities.splice(i, 1);
        this.physicsWorld.applyExplosion(s.origin, 32, 165, 190, false);
        this._spawnShockwave(s.origin.x, s.origin.z, 38, 0xc084fc);
        this.soundSynth.playSingularity(true);
        if (this.onShake) this.onShake(0.95);
      }
    }
  }

  clearEffects() {
    if (this.laserBeam) {
      this.laserBeam.visible = false;
    }
    this.laserTimer = 0;
    this.soundSynth.stopLaser();

    for (let i = 0; i < this.nukes.length; i++) {
      this.effectsGroup.remove(this.nukes[i].mesh);
    }
    this.nukes.length = 0;

    for (let i = 0; i < this.shockwaves.length; i++) {
      this.effectsGroup.remove(this.shockwaves[i].mesh);
      this.shockwaves[i].mat.dispose();
    }
    this.shockwaves.length = 0;

    for (let i = 0; i < this.quakes.length; i++) {
      this.effectsGroup.remove(this.quakes[i].mesh);
      this.quakes[i].mat.dispose();
    }
    this.quakes.length = 0;

    for (let i = 0; i < this.singularities.length; i++) {
      this.effectsGroup.remove(this.singularities[i].group);
    }
    this.singularities.length = 0;
  }

  dispose() {
    this.clearEffects();
    if (this.laserBeam) {
      this.effectsGroup.remove(this.laserBeam);
      this.laserBeam = null;
    }
    this.laserGeo.dispose();
    this.laserMat.dispose();
    this.laserCoreGeo.dispose();
    this.laserCoreMat.dispose();
    this.nukeGeo.dispose();
    this.nukeMat.dispose();
    this.ringGeo.dispose();
    this.holeGeo.dispose();
    this.holeMat.dispose();
    this.accretionGeo.dispose();
    this.accretionMat.dispose();
    this.scene.remove(this.effectsGroup);
  }
}
