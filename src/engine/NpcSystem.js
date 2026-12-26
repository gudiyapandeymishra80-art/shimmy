import * as THREE from 'three';

const NPC_COLORS = [0x38bdf8, 0xfb7185, 0xfbbf24, 0x34d399, 0xa78bfa, 0xf97316, 0xe2e8f0, 0x2dd4bf];

export class NpcSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.npcs = [];
    this._colliders = [];
    this._time = 0;
    this.headGeo = new THREE.SphereGeometry(0.42, 8, 8);
    this.torsoGeo = new THREE.CylinderGeometry(0.32, 0.42, 1.35, 8);
    this.legGeo = new THREE.BoxGeometry(0.24, 0.95, 0.24);
    this.armGeo = new THREE.BoxGeometry(0.2, 0.9, 0.2);
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.72 });
    this.pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    this._mats = [];
  }

  _isBlocked(x, z, colliders, pad = 1.1) {
    if (!colliders) return false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (x >= c.minX - pad && x <= c.maxX + pad && z >= c.minZ - pad && z <= c.maxZ + pad) return true;
    }
    return false;
  }

  _resolveColliders(n, colliders, pad = 0.9) {
    if (!colliders) return false;
    let hit = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.maxY !== undefined && n.y > c.maxY + 0.5) continue;
      if (c.minY !== undefined && n.y + 2.4 < c.minY) continue;
      const mnX = c.minX - pad, mxX = c.maxX + pad, mnZ = c.minZ - pad, mxZ = c.maxZ + pad;
      if (n.x > mnX && n.x < mxX && n.z > mnZ && n.z < mxZ) {
        const dL = n.x - mnX, dR = mxX - n.x, dF = n.z - mnZ, dB = mxZ - n.z;
        const m = Math.min(dL, dR, dF, dB);
        if (m === dL) { n.x = mnX; n.vx = -Math.abs(n.vx) * 0.45; }
        else if (m === dR) { n.x = mxX; n.vx = Math.abs(n.vx) * 0.45; }
        else if (m === dF) { n.z = mnZ; n.vz = -Math.abs(n.vz) * 0.45; }
        else { n.z = mxZ; n.vz = Math.abs(n.vz) * 0.45; }
        n.dir = -n.dir;
        hit = true;
      }
    }
    return hit;
  }

  _spawnOne(x, y, z, axis, range) {
    const mat = new THREE.MeshStandardMaterial({ color: NPC_COLORS[Math.floor(Math.random() * NPC_COLORS.length)], roughness: 0.62 });
    this._mats.push(mat);
    const g = new THREE.Group();
    const head = new THREE.Mesh(this.headGeo, this.skinMat); head.position.set(0, 2.58, 0); head.castShadow = true;
    const torso = new THREE.Mesh(this.torsoGeo, mat); torso.position.set(0, 1.62, 0); torso.castShadow = true;
    const legL = new THREE.Mesh(this.legGeo, this.pantMat); legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(this.legGeo, this.pantMat); legR.position.set(0.22, 0.58, 0);
    const armL = new THREE.Mesh(this.armGeo, mat); armL.position.set(-0.56, 1.82, 0);
    const armR = new THREE.Mesh(this.armGeo, mat); armR.position.set(0.56, 1.82, 0);
    g.add(head, torso, legL, legR, armL, armR);
    g.position.set(x, y, z); this.group.add(g);
    this.npcs.push({
      group: g, legL, legR, armL, armR, homeX: x, homeZ: z, x, y, z, axis, range,
      dir: Math.random() < 0.5 ? 1 : -1, speed: 3.4 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2, state: 'walk',
      vx: 0, vy: 0, vz: 0, rotVx: 0, rotVz: 0, panicTimer: 0, downTimer: 0,
    });
  }

  populateForMap(bp, mapManager) {
    this.clear();
    const cols = mapManager?.solidColliders || [];
    this._colliders = cols;
    const spots = [];
    (bp.roads || []).forEach((rd) => {
      if (rd.isRail) return;
      const dx = rd.x2 - rd.x1, dz = rd.z2 - rd.z1, len = Math.hypot(dx, dz), alongX = Math.abs(dx) >= Math.abs(dz);
      const count = Math.max(1, Math.min(3, Math.floor(len / 95)));
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count, off = (rd.w * 0.5 + 2.2) * (i % 2 === 0 ? 1 : -1);
        const sx = rd.x1 + dx * f + (alongX ? 0 : off), sz = rd.z1 + dz * f + (alongX ? off : 0);
        if (!this._isBlocked(sx, sz, cols, 1.2)) spots.push({ x: sx, y: 0.14, z: sz, axis: alongX ? 'x' : 'z', range: 22 });
      }
    });
    for (let i = 0; i < Math.min(34, spots.length); i++) {
      const s = spots[i]; this._spawnOne(s.x, s.y, s.z, s.axis, s.range);
    }
  }

  reactToBlast(origin, radius, force = 28) {
    if (!origin) return;
    for (const n of this.npcs) {
      const dx = n.x - origin.x, dz = n.z - origin.z, dist = Math.hypot(dx, dz) || 0.01;
      if (dist <= radius * 1.15) {
        const f = Math.max(0.25, 1 - dist / (radius * 1.15)), launch = force * f * 0.72;
        n.state = 'ragdoll'; n.vx = (dx / dist) * launch; n.vz = (dz / dist) * launch;
        n.vy = Math.max(9, launch * 0.65); n.rotVx = (Math.random() - 0.5) * 10; n.rotVz = (Math.random() - 0.5) * 10; n.downTimer = 0;
      } else if (dist <= radius * 2.4 && n.state === 'walk') {
        n.state = 'panic'; n.panicTimer = 4.5 + Math.random() * 2.5;
        n.vx = (dx / dist) * 10.5; n.vz = (dz / dist) * 10.5;
      }
    }
  }

  reactToVehicles(vehicles) {
    if (!vehicles) return;
    for (const v of vehicles) {
      if (v.destroyed || v.kind === 'heli') continue;
      const spd = Math.abs(v.driveSpeed ?? v.speed ?? 0); if (spd < 4) continue;
      const vp = v.group.position;
      for (const n of this.npcs) {
        if (n.state === 'ragdoll') continue;
        const dx = n.x - vp.x, dz = n.z - vp.z, dist = Math.hypot(dx, dz);
        if (dist < 4.5 && dist > 0.01) {
          n.state = 'ragdoll'; n.vx = (dx / dist) * Math.max(12, spd * 0.85); n.vz = (dz / dist) * Math.max(12, spd * 0.85);
          n.vy = 10 + Math.random() * 5; n.rotVx = (Math.random() - 0.5) * 12; n.rotVz = (Math.random() - 0.5) * 12; n.downTimer = 0;
        }
      }
    }
  }

  update(dt, vehicles = null, playerPos = null) {
    this._time += dt;
    if (vehicles) this.reactToVehicles(vehicles);
    for (const n of this.npcs) {
      if (n.state === 'ragdoll') {
        n.vy -= 30 * dt; n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt;
        n.group.rotation.x += n.rotVx * dt; n.group.rotation.z += n.rotVz * dt;
        if (this._resolveColliders(n, this._colliders, 0.9)) { n.rotVx *= -0.6; n.rotVz *= -0.6; }
        const fl = Math.sin(this._time * 18 + n.phase);
        n.armL.rotation.x = -2.1 + fl * 0.8; n.armR.rotation.x = -2.1 - fl * 0.8;
        n.legL.rotation.x = fl * 0.7; n.legR.rotation.x = -fl * 0.7;
        if (n.y <= 0.14) {
          n.y = 0.14;
          if (Math.abs(n.vy) > 6.5) { n.vy *= -0.34; n.vx *= 0.62; n.vz *= 0.62; }
          else { n.vy = 0; n.vx *= 0.82; n.vz *= 0.82; n.downTimer += dt; if (n.downTimer > 2.2) { n.state = 'panic'; n.panicTimer = 3.2; n.group.rotation.set(0, n.group.rotation.y, 0); } }
        }
        n.group.position.set(n.x, n.y, n.z); continue;
      }
      if (n.state === 'panic') {
        n.panicTimer -= dt; n.x += n.vx * dt; n.z += n.vz * dt;
        this._resolveColliders(n, this._colliders, 0.9);
        n.group.rotation.set(0.18, Math.atan2(n.vx, n.vz), 0);
        const r = Math.sin(this._time * 16 + n.phase);
        n.legL.rotation.x = r * 0.95; n.legR.rotation.x = -r * 0.95;
        n.armL.rotation.x = -2.55 + r * 0.35; n.armR.rotation.x = -2.55 - r * 0.35;
        if (n.panicTimer <= 0) { n.state = 'walk'; n.group.rotation.x = 0; }
        n.group.position.set(n.x, n.y, n.z); continue;
      }
      if (playerPos && Math.hypot(n.x - playerPos.x, n.z - playerPos.z) < 8.5) {
        n.group.rotation.set(0, Math.atan2(playerPos.x - n.x, playerPos.z - n.z), 0);
        n.legL.rotation.x = 0; n.legR.rotation.x = 0;
        n.armL.rotation.x = 0.08; n.armR.rotation.x = -2.4 + Math.sin(this._time * 9 + n.phase) * 0.45;
      } else {
        if (n.axis === 'x') { n.x += n.dir * n.speed * dt; if (Math.abs(n.x - n.homeX) > n.range) n.dir *= -1; }
        else { n.z += n.dir * n.speed * dt; if (Math.abs(n.z - n.homeZ) > n.range) n.dir *= -1; }
        this._resolveColliders(n, this._colliders, 0.9);
        n.group.rotation.set(0, n.axis === 'x' ? (n.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (n.dir > 0 ? 0 : Math.PI), 0);
        const sw = Math.sin(this._time * 6.5 + n.phase);
        n.legL.rotation.x = sw * 0.58; n.legR.rotation.x = -sw * 0.58;
        n.armL.rotation.x = -sw * 0.5; n.armR.rotation.x = sw * 0.5;
      }
      n.group.position.set(n.x, n.y, n.z);
    }
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.npcs = []; this._mats.forEach((m) => m.dispose()); this._mats = [];
  }

  dispose() {
    this.clear();
    this.headGeo.dispose(); this.torsoGeo.dispose(); this.legGeo.dispose(); this.armGeo.dispose();
    this.skinMat.dispose(); this.pantMat.dispose(); this.scene.remove(this.group);
  }
}
