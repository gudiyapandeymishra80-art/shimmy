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

  _resolveColliders(n, prevX, prevZ, colliders, pad = 0.85) {
    if (!colliders) return false;
    let bounced = false;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.maxY !== undefined && n.y > c.maxY + 0.5) continue;
      if (c.minY !== undefined && n.y + 2.4 < c.minY) continue;
      const minX = c.minX - pad;
      const maxX = c.maxX + pad;
      const minZ = c.minZ - pad;
      const maxZ = c.maxZ + pad;
      if (n.x > minX && n.x < maxX && n.z > minZ && n.z < maxZ) {
        const dLeft = Math.abs(n.x - minX);
        const dRight = Math.abs(maxX - n.x);
        const dFront = Math.abs(n.z - minZ);
        const dBack = Math.abs(maxZ - n.z);
        const m = Math.min(dLeft, dRight, dFront, dBack);
        if (m === dLeft) { n.x = minX; n.vx = -Math.abs(n.vx) * 0.45; }
        else if (m === dRight) { n.x = maxX; n.vx = Math.abs(n.vx) * 0.45; }
        else if (m === dFront) { n.z = minZ; n.vz = -Math.abs(n.vz) * 0.45; }
        else { n.z = maxZ; n.vz = Math.abs(n.vz) * 0.45; }
        if (Number.isFinite(prevX) && Number.isFinite(prevZ)) {
          n.dir = -n.dir;
        }
        bounced = true;
      }
    }
    return bounced;
  }

  _spawnOne(x, y, z, walkAxis, range) {
    const col = NPC_COLORS[Math.floor(Math.random() * NPC_COLORS.length)];
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.62 });
    this._mats.push(mat);

    const g = new THREE.Group();
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.set(0, 2.58, 0);
    head.castShadow = true;

    const torso = new THREE.Mesh(this.torsoGeo, mat);
    torso.position.set(0, 1.62, 0);
    torso.castShadow = true;

    const legL = new THREE.Mesh(this.legGeo, this.pantMat);
    legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(this.legGeo, this.pantMat);
    legR.position.set(0.22, 0.58, 0);

    const armL = new THREE.Mesh(this.armGeo, mat);
    armL.position.set(-0.56, 1.82, 0);
    const armR = new THREE.Mesh(this.armGeo, mat);
    armR.position.set(0.56, 1.82, 0);

    g.add(head, torso, legL, legR, armL, armR);
    g.position.set(x, y, z);
    this.group.add(g);

    this.npcs.push({
      group: g, head, torso, legL, legR, armL, armR,
      homeX: x, homeY: y, homeZ: z,
      x, y, z,
      axis: walkAxis, range,
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: 3.4 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      state: 'walk', // 'walk' | 'panic' | 'ragdoll' | 'down'
      vx: 0, vy: 0, vz: 0,
      rotVx: 0, rotVz: 0,
      panicTimer: 0,
      downTimer: 0,
    });
  }

  populateForMap(blueprint, mapManager) {
    this.clear();
    const colliders = mapManager?.solidColliders || [];
    this._colliders = colliders;

    const spots = [];
    (blueprint.roads || []).forEach((rd) => {
      if (rd.isRail) return;
      const dx = rd.x2 - rd.x1;
      const dz = rd.z2 - rd.z1;
      const len = Math.hypot(dx, dz);
      const alongX = Math.abs(dx) >= Math.abs(dz);
      const count = Math.max(1, Math.min(3, Math.floor(len / 95)));
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count;
        const off = (rd.w * 0.5 + 2.2) * (i % 2 === 0 ? 1 : -1);
        const sx = rd.x1 + dx * f + (alongX ? 0 : off);
        const sz = rd.z1 + dz * f + (alongX ? off : 0);
        if (!this._isBlocked(sx, sz, colliders, 1.2)) {
          spots.push({ x: sx, y: 0.12, z: sz, axis: alongX ? 'x' : 'z', range: 22 });
        }
      }
    });

    if (spots.length < 18) {
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        const dist = 42 + (i % 4) * 38;
        const sx = Math.cos(ang) * dist;
        const sz = Math.sin(ang) * dist;
        if (!this._isBlocked(sx, sz, colliders, 1.2)) {
          spots.push({ x: sx, y: 0.12, z: sz, axis: i % 2 === 0 ? 'x' : 'z', range: 16 });
        }
      }
    }

    const maxCount = Math.min(34, spots.length);
    for (let i = 0; i < maxCount; i++) {
      const s = spots[i];
      this._spawnOne(s.x, s.y, s.z, s.axis, s.range);
    }
  }

  reactToBlast(origin, radius, force = 28) {
    if (!origin) return;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const dx = n.x - origin.x;
      const dz = n.z - origin.z;
      const dist = Math.hypot(dx, dz) || 0.01;
      if (dist <= radius * 1.15) {
        const f = Math.max(0.25, 1 - dist / (radius * 1.15));
        const launch = force * f * 0.72;
        n.state = 'ragdoll';
        n.vx = (dx / dist) * launch;
        n.vz = (dz / dist) * launch;
        n.vy = Math.max(9, launch * 0.65);
        n.rotVx = (Math.random() - 0.5) * 10;
        n.rotVz = (Math.random() - 0.5) * 10;
        n.downTimer = 0;
      } else if (dist <= radius * 2.4 && n.state === 'walk') {
        n.state = 'panic';
        n.panicTimer = 4.5 + Math.random() * 2.5;
        n.vx = (dx / dist) * 10.5;
        n.vz = (dz / dist) * 10.5;
      }
    }
  }

  reactToVehicles(vehicles) {
    if (!vehicles) return;
    for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
      const v = vehicles[vIdx];
      if (v.destroyed || v.kind === 'heli') continue;
      const vp = v.group.position;
      const speed = Math.abs(v.driveSpeed ?? v.speed ?? 0);
      if (speed < 4) continue;
      for (let i = 0; i < this.npcs.length; i++) {
        const n = this.npcs[i];
        if (n.state === 'ragdoll') continue;
        const dx = n.x - vp.x;
        const dz = n.z - vp.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 4.5 && dist > 0.01) {
          n.state = 'ragdoll';
          n.vx = (dx / dist) * Math.max(12, speed * 0.85);
          n.vz = (dz / dist) * Math.max(12, speed * 0.85);
          n.vy = 10 + Math.random() * 5;
          n.rotVx = (Math.random() - 0.5) * 12;
          n.rotVz = (Math.random() - 0.5) * 12;
          n.downTimer = 0;
        }
      }
    }
  }

  update(dt, vehicles = null, playerPos = null) {
    this._time += dt;
    if (vehicles) this.reactToVehicles(vehicles);

    const colliders = this._colliders;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      const prevX = n.x;
      const prevZ = n.z;

      if (n.state === 'ragdoll') {
        n.vy -= 30 * dt;
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.z += n.vz * dt;
        n.group.rotation.x += n.rotVx * dt;
        n.group.rotation.z += n.rotVz * dt;

        // Solid building bounce so ragdolls NEVER phase through walls
        if (this._resolveColliders(n, prevX, prevZ, colliders, 0.9)) {
          n.rotVx *= -0.6;
          n.rotVz *= -0.6;
        }

        // Flail limbs smoothly while airborne
        const flail = Math.sin(this._time * 18 + n.phase);
        n.armL.rotation.x = -2.1 + flail * 0.8;
        n.armR.rotation.x = -2.1 - flail * 0.8;
        n.legL.rotation.x = flail * 0.7;
        n.legR.rotation.x = -flail * 0.7;

        if (n.y <= 0.12) {
          n.y = 0.12;
          if (Math.abs(n.vy) > 6.5) {
            n.vy = -n.vy * 0.34;
            n.vx *= 0.62;
            n.vz *= 0.62;
            n.rotVx *= 0.55;
            n.rotVz *= 0.55;
          } else {
            n.vy = 0;
            n.vx *= 0.82;
            n.vz *= 0.82;
            n.downTimer += dt;
            if (n.downTimer > 2.2) {
              n.state = 'panic';
              n.panicTimer = 3.2;
              n.group.rotation.set(0, n.group.rotation.y, 0);
            }
          }
        }
        n.group.position.set(n.x, n.y, n.z);
        continue;
      }

      if (n.state === 'panic') {
        n.panicTimer -= dt;
        const speedMult = 1.65;
        n.x += n.vx * dt * speedMult * 0.6;
        n.z += n.vz * dt * speedMult * 0.6;
        this._resolveColliders(n, prevX, prevZ, colliders, 0.9);
        n.group.rotation.set(0.18, Math.atan2(n.vx, n.vz), 0);

        const run = Math.sin(this._time * 16 + n.phase);
        n.legL.rotation.x = run * 0.95;
        n.legR.rotation.x = -run * 0.95;
        n.armL.rotation.x = -2.55 + run * 0.35;
        n.armR.rotation.x = -2.55 - run * 0.35;

        if (n.panicTimer <= 0) {
          n.state = 'walk';
          n.group.rotation.x = 0;
        }
        n.group.position.set(n.x, n.y, n.z);
        continue;
      }

      // Calm walking / waving near player
      const nearPlayer = playerPos && Math.hypot(n.x - playerPos.x, n.z - playerPos.z) < 8.5;
      if (nearPlayer) {
        const ang = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
        n.group.rotation.set(0, ang, 0);
        n.legL.rotation.x = THREE.MathUtils.lerp(n.legL.rotation.x, 0, 8 * dt);
        n.legR.rotation.x = THREE.MathUtils.lerp(n.legR.rotation.x, 0, 8 * dt);
        n.armL.rotation.x = 0.08;
        n.armR.rotation.x = -2.4 + Math.sin(this._time * 9 + n.phase) * 0.45;
      } else {
        if (n.axis === 'x') {
          n.x += n.dir * n.speed * dt;
          if (Math.abs(n.x - n.homeX) > n.range) n.dir *= -1;
        } else {
          n.z += n.dir * n.speed * dt;
          if (Math.abs(n.z - n.homeZ) > n.range) n.dir *= -1;
        }
        this._resolveColliders(n, prevX, prevZ, colliders, 0.9);
        n.group.rotation.set(0, n.axis === 'x' ? (n.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (n.dir > 0 ? 0 : Math.PI), 0);
        const swing = Math.sin(this._time * 6.5 + n.phase);
        n.legL.rotation.x = swing * 0.58;
        n.legR.rotation.x = -swing * 0.58;
        n.armL.rotation.x = -swing * 0.5;
        n.armR.rotation.x = swing * 0.5;
      }

      n.group.position.set(n.x, n.y, n.z);
    }
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.npcs = [];
    this._mats.forEach((m) => m.dispose());
    this._mats = [];
  }

  dispose() {
    this.clear();
    this.headGeo.dispose();
    this.torsoGeo.dispose();
    this.legGeo.dispose();
    this.armGeo.dispose();
    this.skinMat.dispose();
    this.pantMat.dispose();
    this.scene.remove(this.group);
  }
}
