import * as THREE from 'three';

const NPC_COLORS = [0x334155, 0x475569, 0x3b82f6, 0xef4444, 0xf8fafc, 0x10b981, 0xf59e0b, 0xa855f7];

export class NpcSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'npc-crowd';
    this.scene.add(this.group);
    this.npcs = [];
    this.geos = [];
    this.mats = [];
    this._shadowTex = null;
    this._initGeos();
  }

  _initGeos() {
    this.headGeo = new THREE.SphereGeometry(0.54, 12, 10);
    this.maleTorsoGeo = new THREE.BoxGeometry(1.18, 1.72, 0.62);
    this.femaleTorsoGeo = new THREE.ConeGeometry(0.88, 1.76, 10);
    this.legGeo = new THREE.BoxGeometry(0.36, 1.15, 0.38);
    this.armGeo = new THREE.BoxGeometry(0.28, 1.05, 0.28);
    this.shadowGeo = new THREE.PlaneGeometry(2.2, 2.2);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.geos.push(this.headGeo, this.maleTorsoGeo, this.femaleTorsoGeo, this.legGeo, this.armGeo, this.shadowGeo);
  }

  _getShadowTex() {
    if (this._shadowTex) return this._shadowTex;
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.52)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    this._shadowTex = new THREE.CanvasTexture(c);
    return this._shadowTex;
  }

  _isBlocked(x, z, solidColliders) {
    if (!solidColliders) return false;
    for (let i = 0; i < solidColliders.length; i++) {
      const c = solidColliders[i];
      if (x >= c.minX - 1.5 && x <= c.maxX + 1.5 && z >= c.minZ - 1.5 && z <= c.maxZ + 1.5) return true;
    }
    return false;
  }

  _spawnOne(x, y, z, style, walkAxis, range, isNight) {
    const col = NPC_COLORS[Math.floor(Math.random() * NPC_COLORS.length)];
    const mat = new THREE.MeshStandardMaterial({
      color: col, emissive: col, emissiveIntensity: isNight ? 0.34 : 0.08,
      roughness: 0.55, metalness: 0.08,
    });
    const shadowMat = new THREE.MeshBasicMaterial({ map: this._getShadowTex(), transparent: true, depthWrite: false });
    this.mats.push(mat, shadowMat);

    const g = new THREE.Group();
    const shadow = new THREE.Mesh(this.shadowGeo, shadowMat); shadow.position.y = 0.04; g.add(shadow);
    const head = new THREE.Mesh(this.headGeo, mat); head.position.y = 3.25; g.add(head);
    const torso = new THREE.Mesh(style === 'female' ? this.femaleTorsoGeo : this.maleTorsoGeo, mat);
    torso.position.y = style === 'female' ? 1.98 : 2.02; g.add(torso);
    const legL = new THREE.Mesh(this.legGeo, mat); legL.position.set(-0.26, 0.58, 0);
    const legR = new THREE.Mesh(this.legGeo, mat); legR.position.set(0.26, 0.58, 0);
    const armL = new THREE.Mesh(this.armGeo, mat); armL.position.set(-0.78, 2.05, 0);
    const armR = new THREE.Mesh(this.armGeo, mat); armR.position.set(0.78, 2.05, 0);
    g.add(legL, legR, armL, armR);
    g.position.set(x, y, z);
    this.group.add(g);

    this.npcs.push({
      group: g, legL, legR, armL, armR, homeX: x, homeY: y, homeZ: z, axis: walkAxis, range,
      dir: Math.random() > 0.5 ? 1 : -1, speed: 2.8 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2, vx: 0, vy: 0, vz: 0,
      ragdoll: false, ragTime: 0, fleeTime: 0,
    });
  }

  populateForMap(blueprint, mapManager = null) {
    this.clear();
    if (!blueprint) return;
    const isNight = Boolean(blueprint.isNight);
    const colliders = mapManager?.solidColliders || null;
    const spots = [];

    for (const r of blueprint.terrain || []) {
      if (r.kind === 'park' || r.kind === 'plaza') {
        const count = r.kind === 'plaza' ? 8 : 6;
        for (let i = 0; i < count; i++) {
          const sx = r.x + (((i % 4) - 1.5) / 4) * (r.w * 0.72);
          const sz = r.z + ((Math.floor(i / 4) - 0.5) * 0.35) * r.d;
          if (!this._isBlocked(sx, sz, colliders)) {
            spots.push({ x: sx, y: (r.y || 0.1) + 0.06, z: sz, axis: i % 2 === 0 ? 'x' : 'z', range: 16 });
          }
        }
      }
    }
    for (const rd of (blueprint.roads || []).slice(0, 12)) {
      if (rd.isRail || (rd.y || 0) > 2) continue;
      const alongX = Math.abs(rd.x2 - rd.x1) >= Math.abs(rd.z2 - rd.z1);
      const off = rd.w * 0.5 + 2.4;
      for (let i = 0; i < 4; i++) {
        const f = 0.18 + i * 0.21;
        const side = i % 2 === 0 ? 1 : -1;
        const px = rd.x1 + (rd.x2 - rd.x1) * f + (alongX ? 0 : off * side);
        const pz = rd.z1 + (rd.z2 - rd.z1) * f + (alongX ? off * side : 0);
        if (Math.abs(px) < 235 && Math.abs(pz) < 235 && !this._isBlocked(px, pz, colliders)) {
          spots.push({ x: px, y: (rd.y || 0.09) + 0.05, z: pz, axis: alongX ? 'x' : 'z', range: 18 });
        }
      }
    }
    if (spots.length < 16) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const sx = Math.cos(a) * 34, sz = Math.sin(a) * 34;
        if (!this._isBlocked(sx, sz, colliders)) spots.push({ x: sx, y: 0.12, z: sz, axis: i % 2 === 0 ? 'x' : 'z', range: 14 });
      }
    }
    spots.slice(0, 44).forEach((s, i) => {
      this._spawnOne(s.x, s.y, s.z, i % 2 === 0 ? 'male' : 'female', s.axis, s.range, isNight);
    });
  }

  reactToBlast(origin, radius, force = 20) {
    if (!origin) return;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const dx = n.group.position.x - origin.x, dz = n.group.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius) {
        const k = (1 - dist / radius) * force;
        n.ragdoll = true; n.ragTime = 0;
        n.vx = (dx / (dist || 1)) * k; n.vy = 7 + k * 0.5; n.vz = (dz / (dist || 1)) * k;
      } else if (dist <= radius * 2.5) {
        n.fleeTime = 3.2; n.dir = (n.axis === 'x' ? dx : dz) >= 0 ? 1 : -1;
      }
    }
  }

  reactToVehicles(vehicles) {
    if (!vehicles?.length) return;
    for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
      const v = vehicles[vIdx];
      if (v.destroyed || v.kind === 'heli' || v.parked || (!v.playerDriven && v.detached)) continue;
      const spd = v.playerDriven ? Math.abs(v.driveSpeed || 0) : 14;
      if (spd < 4) continue;
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i]; if (n.ragdoll) continue;
        const dx = n.group.position.x - v.group.position.x, dz = n.group.position.z - v.group.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 4.2) {
          n.ragdoll = true; n.ragTime = 0;
          n.vx = (dx / (dist || 1)) * Math.max(12, spd * 0.65);
          n.vy = 8 + Math.min(12, spd * 0.28);
          n.vz = (dz / (dist || 1)) * Math.max(12, spd * 0.65);
        }
      }
    }
  }

  update(dt, vehicles = null, playerPos = null) {
    if (vehicles) this.reactToVehicles(vehicles);
    const cDt = Math.min(dt, 0.05);
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.ragdoll) {
        n.ragTime += cDt; n.vy -= 26 * cDt;
        n.group.position.x += n.vx * cDt; n.group.position.y += n.vy * cDt; n.group.position.z += n.vz * cDt;
        n.group.rotation.x += cDt * 6.5; n.group.rotation.z += cDt * 4.5;
        if (n.group.position.y <= n.homeY) {
          n.group.position.y = n.homeY; n.vx *= 0.62; n.vz *= 0.62; n.vy = Math.abs(n.vy) * 0.28;
        }
        if (n.ragTime > 2.8) { n.ragdoll = false; n.group.rotation.set(0, 0, 0); n.group.position.y = n.homeY; }
        continue;
      }
      const mult = n.fleeTime > 0 ? 2.4 : 1.0;
      if (n.fleeTime > 0) n.fleeTime = Math.max(0, n.fleeTime - cDt);
      n.phase += cDt * 8 * mult;
      const swing = Math.sin(n.phase) * 0.45;
      // Player proximity interaction: bump shove + friendly wave when calm
      let waving = false;
      if (playerPos) {
        const pdx = n.group.position.x - playerPos.x;
        const pdz = n.group.position.z - playerPos.z;
        const pdist = Math.hypot(pdx, pdz);
        if (pdist < 2.4 && pdist > 0.01) {
          n.group.position.x += (pdx / pdist) * 0.45;
          n.group.position.z += (pdz / pdist) * 0.45;
          n.fleeTime = Math.max(n.fleeTime, 1.4);
        } else if (pdist < 13 && n.fleeTime <= 0) {
          waving = true;
          n.group.rotation.y = Math.atan2(-pdx, -pdz);
          n.armR.rotation.x = -2.65 + Math.sin(n.phase * 2.2) * 0.35;
          n.armL.rotation.x = 0.1;
          n.legL.rotation.x = 0;
          n.legR.rotation.x = 0;
        }
      }
      if (!waving) {
        n.legL.rotation.x = swing; n.legR.rotation.x = -swing;
        if (n.fleeTime > 0) {
          // Panicked sprint with raised arms
          n.armL.rotation.x = -2.4 + swing * 0.4;
          n.armR.rotation.x = -2.4 - swing * 0.4;
        } else {
          n.armL.rotation.x = -swing * 0.7;
          n.armR.rotation.x = swing * 0.7;
        }
      }
      if (waving) continue;
      if (n.axis === 'x') {
        n.group.position.x += n.dir * n.speed * mult * cDt;
        if (Math.abs(n.group.position.x - n.homeX) > n.range) n.dir *= -1;
        n.group.rotation.y = n.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      } else {
        n.group.position.z += n.dir * n.speed * mult * cDt;
        if (Math.abs(n.group.position.z - n.homeZ) > n.range) n.dir *= -1;
        n.group.rotation.y = n.dir > 0 ? 0 : Math.PI;
      }
    }
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.npcs = []; this.mats.forEach((m) => m.dispose()); this.mats = [];
  }

  dispose() {
    this.clear();
    if (this._shadowTex) { this._shadowTex.dispose(); this._shadowTex = null; }
    this.geos.forEach((g) => g.dispose());
    this.scene.remove(this.group);
  }
}
