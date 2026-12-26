import * as THREE from 'three';

export const WEAPONS = [
  { id: 'laser', label: 'Ion Laser', color: '#38bdf8', cooldown: 1.8 },
  { id: 'nuke', label: 'Tac Nuke', color: '#f97316', cooldown: 2.6 },
  { id: 'quake', label: 'Seismic', color: '#facc15', cooldown: 2.2 },
  { id: 'blackhole', label: 'Singularity', color: '#a855f7', cooldown: 3.0 },
  { id: 'rod', label: 'God Rod', color: '#f8fafc', cooldown: 2.8 },
  { id: 'napalm', label: 'Napalm', color: '#ef4444', cooldown: 2.4 },
  { id: 'tesla', label: 'Tesla Arc', color: '#60a5fa', cooldown: 1.6 },
  { id: 'tornado', label: 'Tornado', color: '#2dd4bf', cooldown: 3.2 },
];

export class WeaponSystem {
  constructor(scene, physicsWorld, mapManager, soundSynth, callbacks = {}) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.mapManager = mapManager;
    this.soundSynth = soundSynth;
    this.onFlash = callbacks.onFlash ?? null;
    this.onShake = callbacks.onShake ?? null;
    this.onVehicleDestroyed = callbacks.onVehicleDestroyed ?? null;

    this.activeWeapon = 'nuke';
    this.cooldowns = new Map();
    this.effectsGroup = new THREE.Group();
    this.scene.add(this.effectsGroup);

    this.laserBeam = null;
    this.laserTimer = 0;
    this.laserOrigin = new THREE.Vector3();
    this.laserDir = new THREE.Vector3(1, 0, 0);

    this.nukes = [];
    this.rods = [];
    this.napalmFires = [];
    this.lightningArcs = [];
    this.tornados = [];
    this.shockwaves = [];
    this.quakes = [];
    this.singularities = [];
    this._tmpVec = new THREE.Vector3();

    this._initAssets();
  }

  _initAssets() {
    this.laserGeo = new THREE.CylinderGeometry(0.9, 1.35, 110, 12, 1, true);
    this.laserMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    this.nukeGeo = new THREE.SphereGeometry(1.4, 14, 14);
    this.nukeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.4 });
    this.rodGeo = new THREE.CylinderGeometry(0.45, 0.75, 14, 10);
    this.rodMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    this.ringGeo = new THREE.RingGeometry(1.2, 2.2, 36);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.holeGeo = new THREE.SphereGeometry(2.6, 18, 18);
    this.holeMat = new THREE.MeshBasicMaterial({ color: 0x05030a });
    this.accretionGeo = new THREE.TorusGeometry(4.2, 0.48, 10, 32);
    this.accretionMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.9 });
    this.tornadoRingGeo = new THREE.TorusGeometry(1, 0.22, 6, 20);
    this.tornadoRingGeo.rotateX(Math.PI / 2);
    this.tornadoMat = new THREE.MeshBasicMaterial({ color: 0x99f6e4, transparent: true, opacity: 0.65 });
  }

  setWeapon(id) {
    if (WEAPONS.some((w) => w.id === id)) this.activeWeapon = id;
  }

  getCooldownProgress(id) {
    const spec = WEAPONS.find((w) => w.id === id);
    if (!spec) return 0;
    const rem = this.cooldowns.get(id) || 0;
    return Math.max(0, Math.min(1, rem / spec.cooldown));
  }

  fireAt(point) {
    if (!point) return;
    const spec = WEAPONS.find((w) => w.id === this.activeWeapon);
    if (!spec || (this.cooldowns.get(spec.id) || 0) > 0) return;
    this.cooldowns.set(spec.id, spec.cooldown);

    const { x, z } = point;
    if (spec.id === 'laser') this._fireLaser(x, z);
    else if (spec.id === 'nuke') this._fireNuke(x, z);
    else if (spec.id === 'quake') this._fireQuake(x, z);
    else if (spec.id === 'blackhole') this._fireBlackHole(x, z);
    else if (spec.id === 'rod') this._fireGodRod(x, z);
    else if (spec.id === 'napalm') this._fireNapalm(x, z);
    else if (spec.id === 'tesla') this._fireTesla(x, z);
    else if (spec.id === 'tornado') this._fireTornado(x, z);
  }

  _fireLaser(x, z) {
    if (!this.laserBeam) {
      this.laserBeam = new THREE.Mesh(this.laserGeo, this.laserMat);
      this.laserBeam.position.y = 55;
      this.effectsGroup.add(this.laserBeam);
    }
    this.laserOrigin.set(x - 10, 0, z - 8);
    this.laserDir.set(0.78, 0, 0.62);
    this.laserTimer = 1.6;
    this.laserBeam.visible = true;
    this.laserBeam.position.set(this.laserOrigin.x, 55, this.laserOrigin.z);
    if (this.onShake) this.onShake(0.3);
  }

  _fireNuke(x, z) {
    const mesh = new THREE.Mesh(this.nukeGeo, this.nukeMat);
    mesh.position.set(x, 78, z);
    this.effectsGroup.add(mesh);
    this.nukes.push({ mesh, x, z, vy: -24 });
  }

  _fireGodRod(x, z) {
    const mesh = new THREE.Mesh(this.rodGeo, this.rodMat);
    mesh.position.set(x, 125, z);
    this.effectsGroup.add(mesh);
    this.rods.push({ mesh, x, z, vy: -145 });
  }

  _fireNapalm(x, z) {
    this.soundSynth.playClusterDrop();
    for (let i = 0; i < 8; i++) {
      const ox = x + (i - 3.5) * 6.5 + (Math.random() - 0.5) * 3;
      const oz = z + (Math.random() - 0.5) * 7;
      this.napalmFires.push({ x: ox, z: oz, age: 0, duration: 4.0 });
      this.physicsWorld.applyExplosion({ x: ox, y: 1, z: oz }, 8, 38, 45, false);
      this.mapManager.damageVehiclesInRadius({ x: ox, y: 1, z: oz }, 10, 55, 65, this.onVehicleDestroyed);
    }
    if (this.onShake) this.onShake(0.5);
  }

  _fireTesla(x, z) {
    const candidates = [];
    for (const s of this.physicsWorld.structures.values()) {
      if (s.destroyed) continue;
      if (Math.hypot(s.position.x - x, s.position.z - z) <= 38) candidates.push(s);
    }
    candidates.sort((a, b) => Math.hypot(a.position.x - x, a.position.z - z) - Math.hypot(b.position.x - x, b.position.z - z));

    let prev = new THREE.Vector3(x, 42, z);
    const hits = candidates.slice(0, 6);
    hits.forEach((s) => {
      const target = new THREE.Vector3(s.position.x, s.position.y, s.position.z);
      const pts = [prev.clone()];
      for (let k = 1; k < 4; k++) {
        const mid = new THREE.Vector3().lerpVectors(prev, target, k / 4);
        mid.x += (Math.random() - 0.5) * 3.5;
        mid.y += (Math.random() - 0.5) * 3.5;
        mid.z += (Math.random() - 0.5) * 3.5;
        pts.push(mid);
      }
      pts.push(target);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: 0x60a5fa });
      const line = new THREE.Line(geo, mat);
      this.effectsGroup.add(line);
      this.lightningArcs.push({ line, geo, mat, age: 0, duration: 0.45 });

      s.hp -= 120;
      if (s.hp <= 0) this.physicsWorld.collapseStructure(s, target, 45);
      this.mapManager.damageVehiclesInRadius(target, 12, 65, 85, this.onVehicleDestroyed);
      this.soundSynth.playTeslaArc();
      prev = target;
    });
    if (this.onShake) this.onShake(0.45);
  }

  _fireTornado(x, z) {
    const group = new THREE.Group();
    const rings = [];
    for (let i = 0; i < 8; i++) {
      const r = new THREE.Mesh(this.tornadoRingGeo, this.tornadoMat);
      r.position.y = i * 3.4 + 1.5;
      const sc = 2.2 + i * 1.15;
      r.scale.set(sc, sc, sc);
      group.add(r);
      rings.push(r);
    }
    group.position.set(x, 0, z);
    this.effectsGroup.add(group);
    this.tornados.push({ group, rings, x, z, vx: 6.5, vz: 3.5, age: 0, duration: 4.5 });
    this.soundSynth.playTornadoWind();
  }

  _fireQuake(x, z) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.35, z);
    this.effectsGroup.add(mesh);
    this.quakes.push({ mesh, mat, origin: new THREE.Vector3(x, 0, z), radius: 1.5, maxRadius: 48, speed: 34, hitIds: new Set() });
    this.soundSynth.playQuake();
    if (this.onShake) this.onShake(0.85);
  }

  _fireBlackHole(x, z) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.holeGeo, this.holeMat);
    const disk = new THREE.Mesh(this.accretionGeo, this.accretionMat);
    disk.rotation.x = Math.PI * 0.42;
    group.add(core, disk);
    group.position.set(x, 12, z);
    this.effectsGroup.add(group);
    this.singularities.push({ group, disk, origin: new THREE.Vector3(x, 12, z), timer: 0, duration: 2.0, radius: 36 });
    this.soundSynth.playSingularity(false);
    if (this.onShake) this.onShake(0.45);
  }

  _spawnShockwave(x, z, maxRadius, colorHex) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.6, z);
    this.effectsGroup.add(mesh);
    this.shockwaves.push({ mesh, mat, age: 0, duration: 0.95, maxRadius });
  }

  getActiveProjectilePosition() {
    if (this.rods.length > 0) return this.rods[this.rods.length - 1].mesh.position;
    if (this.nukes.length > 0) return this.nukes[this.nukes.length - 1].mesh.position;
    if (this.singularities.length > 0) return this.singularities[this.singularities.length - 1].origin;
    if (this.tornados.length > 0) return this.tornados[this.tornados.length - 1].group.position;
    if (this.laserTimer > 0 && this.laserBeam) return this.laserBeam.position;
    return null;
  }

  update(dt) {
    for (const [id, val] of this.cooldowns.entries()) {
      const next = val - dt;
      if (next <= 0) this.cooldowns.delete(id);
      else this.cooldowns.set(id, next);
    }

    if (this.laserTimer > 0 && this.laserBeam) {
      this.laserTimer -= dt;
      this.laserOrigin.addScaledVector(this.laserDir, dt * 15);
      this.laserBeam.position.set(this.laserOrigin.x, 55, this.laserOrigin.z);
      this.soundSynth.playLaserTick();
      this.physicsWorld.spawnParticles(this.laserOrigin.x, 1.5, this.laserOrigin.z, 2, { color: 0x38bdf8, altColor: 0xe0f2fe, speed: 12, size: 1.0, maxLife: 0.35, gravity: 4 });
      for (const s of this.physicsWorld.structures.values()) {
        if (!s.destroyed && Math.hypot(s.position.x - this.laserOrigin.x, s.position.z - this.laserOrigin.z) <= 6.2) {
          s.hp -= 190 * dt;
          if (s.hp <= 0) this.physicsWorld.collapseStructure(s, this.laserOrigin, 52);
        }
      }
      this.mapManager.damageVehiclesInRadius(this.laserOrigin, 7.5, 65, 95 * dt, this.onVehicleDestroyed);
      if (this.laserTimer <= 0) { this.laserBeam.visible = false; this.soundSynth.stopLaser(); }
    }

    for (let i = this.nukes.length - 1; i >= 0; i--) {
      const n = this.nukes[i];
      n.vy -= 48 * dt;
      n.mesh.position.y += n.vy * dt;
      if (n.mesh.position.y <= 1.2) {
        this.effectsGroup.remove(n.mesh);
        this.nukes.splice(i, 1);
        const o = { x: n.x, y: 2, z: n.z };
        this.physicsWorld.applyExplosion(o, 34, 155, 220, false);
        this.mapManager.damageVehiclesInRadius(o, 38, 160, 180, this.onVehicleDestroyed);
        this._spawnShockwave(n.x, n.z, 44, 0xfef08a);
        this.soundSynth.playExplosion(1.9);
        if (this.onFlash) this.onFlash();
        if (this.onShake) this.onShake(1.0);
      }
    }

    for (let i = this.rods.length - 1; i >= 0; i--) {
      const r = this.rods[i];
      r.vy -= 90 * dt;
      r.mesh.position.y += r.vy * dt;
      this.physicsWorld.spawnParticles(r.mesh.position.x, r.mesh.position.y + 4, r.mesh.position.z, 2, { color: 0xf8fafc, altColor: 0x38bdf8, speed: 6, size: 1.0, maxLife: 0.3, gravity: 2 });
      if (r.mesh.position.y <= 2) {
        this.effectsGroup.remove(r.mesh);
        this.rods.splice(i, 1);
        const o = { x: r.x, y: 1.5, z: r.z };
        this.physicsWorld.applyExplosion(o, 26, 210, 290, false);
        this.mapManager.damageVehiclesInRadius(o, 32, 210, 200, this.onVehicleDestroyed);
        this._spawnShockwave(r.x, r.z, 38, 0xf8fafc);
        this.soundSynth.playSonicBoom();
        if (this.onFlash) this.onFlash();
        if (this.onShake) this.onShake(1.0);
      }
    }

    for (let i = this.napalmFires.length - 1; i >= 0; i--) {
      const f = this.napalmFires[i];
      f.age += dt;
      if (Math.random() < 0.45) {
        this.physicsWorld.spawnParticles(f.x, 1.0, f.z, 1, { color: 0xef4444, altColor: 0xf59e0b, speed: 4, size: 1.4, maxLife: 0.55, gravity: 6 });
      }
      for (const s of this.physicsWorld.structures.values()) {
        if (!s.destroyed && Math.hypot(s.position.x - f.x, s.position.z - f.z) <= 9) {
          s.hp -= 35 * dt;
          if (s.hp <= 0) this.physicsWorld.collapseStructure(s, { x: f.x, y: 1, z: f.z }, 32);
        }
      }
      if (f.age >= f.duration) this.napalmFires.splice(i, 1);
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const a = this.lightningArcs[i];
      a.age += dt;
      if (a.age >= a.duration) {
        this.effectsGroup.remove(a.line);
        a.geo.dispose();
        a.mat.dispose();
        this.lightningArcs.splice(i, 1);
      }
    }

    for (let i = this.tornados.length - 1; i >= 0; i--) {
      const t = this.tornados[i];
      t.age += dt;
      t.x += t.vx * dt;
      t.z += t.vz * dt;
      t.group.position.set(t.x, 0, t.z);
      t.rings.forEach((r, ri) => { r.position.x = Math.sin(t.age * 9 + ri) * 1.4; });

      for (const s of this.physicsWorld.structures.values()) {
        if (!s.destroyed && Math.hypot(s.position.x - t.x, s.position.z - t.z) <= 16) {
          s.hp -= 75 * dt;
          if (s.hp <= 0) this.physicsWorld.collapseStructure(s, { x: t.x, y: 8, z: t.z }, 35);
        }
      }
      this.mapManager.damageVehiclesInRadius({ x: t.x, y: 4, z: t.z }, 20, 40 * dt + 25, 10 * dt, this.onVehicleDestroyed);

      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d];
        if (!slot.active) continue;
        const p = slot.body.position;
        const dx = t.x - p.x;
        const dz = t.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 24 && dist > 0.5) {
          slot.body.wakeUp();
          slot.body.velocity.x += (dx / dist - dz / dist * 1.6) * 28 * dt;
          slot.body.velocity.z += (dz / dist + dx / dist * 1.6) * 28 * dt;
          slot.body.velocity.y += 22 * dt;
        }
      }

      if (t.age >= t.duration) {
        this.effectsGroup.remove(t.group);
        this.tornados.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = sw.age / sw.duration;
      if (t >= 1) { this.effectsGroup.remove(sw.mesh); sw.mat.dispose(); this.shockwaves.splice(i, 1); continue; }
      const sc = 1 + t * (sw.maxRadius / 2.2);
      sw.mesh.scale.set(sc, sc, sc);
      sw.mat.opacity = Math.max(0, (1 - t) * 0.92);
    }

    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const q = this.quakes[i];
      q.radius += q.speed * dt;
      const sc = Math.max(1, q.radius / 2.0);
      q.mesh.scale.set(sc, sc, sc);
      q.mat.opacity = Math.max(0, (1 - q.radius / q.maxRadius) * 0.9);
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed || q.hitIds.has(s.id)) continue;
        if (Math.abs(Math.hypot(s.position.x - q.origin.x, s.position.z - q.origin.z) - q.radius) <= 5.5 && s.position.y < 14) {
          q.hitIds.add(s.id);
          s.hp -= 95;
          if (s.hp <= 0) this.physicsWorld.collapseStructure(s, q.origin, 48);
        }
      }
      this.mapManager.damageVehiclesInRadius(q.origin, q.radius, 50, 20, this.onVehicleDestroyed);
      if (q.radius >= q.maxRadius) { this.effectsGroup.remove(q.mesh); q.mat.dispose(); this.quakes.splice(i, 1); }
    }

    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i];
      s.timer += dt;
      s.disk.rotation.z += dt * 7.5;
      const rSq = s.radius * s.radius;
      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d];
        if (!slot.active) continue;
        const p = slot.body.position;
        this._tmpVec.set(s.origin.x - p.x, s.origin.y - p.y, s.origin.z - p.z);
        const distSq = this._tmpVec.lengthSq();
        if (distSq > rSq || distSq < 1) continue;
        this._tmpVec.normalize();
        slot.body.wakeUp();
        slot.body.velocity.x += this._tmpVec.x * 160 * dt;
        slot.body.velocity.y += this._tmpVec.y * 160 * dt;
        slot.body.velocity.z += this._tmpVec.z * 160 * dt;
      }
      if (s.timer >= s.duration) {
        this.effectsGroup.remove(s.group);
        this.singularities.splice(i, 1);
        this.physicsWorld.applyExplosion(s.origin, 32, 165, 190, false);
        this.mapManager.damageVehiclesInRadius(s.origin, 36, 170, 150, this.onVehicleDestroyed);
        this._spawnShockwave(s.origin.x, s.origin.z, 38, 0xc084fc);
        this.soundSynth.playSingularity(true);
        if (this.onShake) this.onShake(0.95);
      }
    }
  }

  clearEffects() {
    this.cooldowns.clear();
    if (this.laserBeam) this.laserBeam.visible = false;
    this.laserTimer = 0;
    this.soundSynth.stopLaser();
    [this.nukes, this.rods, this.tornados, this.singularities].forEach((arr) => {
      arr.forEach((item) => this.effectsGroup.remove(item.mesh || item.group));
      arr.length = 0;
    });
    this.napalmFires.length = 0;
    this.lightningArcs.forEach((a) => { this.effectsGroup.remove(a.line); a.geo.dispose(); a.mat.dispose(); });
    this.lightningArcs.length = 0;
    [this.shockwaves, this.quakes].forEach((arr) => {
      arr.forEach((item) => { this.effectsGroup.remove(item.mesh); item.mat.dispose(); });
      arr.length = 0;
    });
  }

  dispose() {
    this.clearEffects();
    [this.laserGeo, this.laserMat, this.nukeGeo, this.nukeMat, this.rodGeo, this.rodMat, this.ringGeo, this.holeGeo, this.holeMat, this.accretionGeo, this.accretionMat, this.tornadoRingGeo, this.tornadoMat].forEach((x) => x.dispose());
    this.scene.remove(this.effectsGroup);
  }
}
