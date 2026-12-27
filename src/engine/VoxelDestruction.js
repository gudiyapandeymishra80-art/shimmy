import * as THREE from 'three';

const DIRS = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

export class VoxelDestructionSystem {
  constructor(scene, physicsWorld) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.voxelized = new Map(); // structure.id -> VoxelSlice
    this.fallingVoxels = [];
    this.maxFalling = 220;
    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
    this._sharedUnitBox = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    this._sharedMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.15 });
  }

  _idx(x, y, z, nx, ny) {
    return x + nx * (y + ny * z);
  }

  voxelizeStructure(s) {
    if (!s || this.voxelized.has(s.id)) return this.voxelized.get(s.id);
    if (!s.mesh || s.type === 'road' || s.type === 'bridge') return null;

    const sx = Math.max(4, s.size?.x || 12);
    const sy = Math.max(4, s.size?.y || 12);
    const sz = Math.max(4, s.size?.z || 12);

    // Choose crisp voxel resolution scaled to slice dimensions (capped for 60fps mobile)
    const nx = Math.max(5, Math.min(8, Math.round(sx / 3.4)));
    const ny = Math.max(5, Math.min(9, Math.round(sy / 3.0)));
    const nz = Math.max(5, Math.min(8, Math.round(sz / 3.4)));
    const vx = sx / nx;
    const vy = sy / ny;
    const vz = sz / nz;
    const total = nx * ny * nz;

    const alive = new Uint8Array(total);
    alive.fill(1);
    const baseColors = new Uint32Array(total);
    const palette = s.debrisColors?.length ? s.debrisColors : [0x64748b, 0x475569, 0x94a3b8];

    // Hollow thick outer shell for large slices so interiors look deep and believable
    const isCyl = s.shapeType === 'cylinder' || s.mesh?.geometry?.type === 'CylinderGeometry';
    const hollow = nx >= 6 && ny >= 6 && nz >= 6;
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const id = this._idx(x, y, z, nx, ny);
          if (isCyl) {
            const dx = ((x + 0.5) / nx - 0.5) * 2;
            const dz = ((z + 0.5) / nz - 0.5) * 2;
            if (dx * dx + dz * dz > 1.02) { alive[id] = 0; continue; }
          }
          const isEdge = isCyl
            ? (y === 0 || y === ny - 1 || (((x + 0.5) / nx - 0.5) * 2) ** 2 + (((z + 0.5) / nz - 0.5) * 2) ** 2 > 0.52)
            : (x === 0 || x === nx - 1 || y === 0 || y === ny - 1 || z === 0 || z === nz - 1);
          if (hollow && !isEdge) {
            // Leave thin interior floors every 2 voxel rows
            alive[id] = (y % 2 === 0) ? 1 : 0;
          }
          const isWindow = (isEdge && y > 0 && y < ny - 1 && ((x + z) % 2 === 0) && (x === 0 || x === nx - 1 || z === 0 || z === nz - 1));
          baseColors[id] = isWindow ? 0xfef3c7 : palette[(x * 3 + y * 5 + z * 7) % palette.length];
        }
      }
    }

    const inst = new THREE.InstancedMesh(this._sharedUnitBox, this._sharedMat, total);
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const record = {
      id: s.id, structure: s, inst, alive, baseColors,
      nx, ny, nz, vx, vy, vz,
      ox: s.position.x - sx * 0.5,
      oy: s.position.y - sy * 0.5,
      oz: s.position.z - sz * 0.5,
      sx, sy, sz,
      aliveCount: 0,
      initialCount: 0,
    };

    // Hide the original solid box cleanly (keep structure record for stats/bounds)
    s.mesh.visible = false;
    this.scene.add(inst);
    this._rebuildInstances(record);
    record.initialCount = record.aliveCount;
    let baseC = 0;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (alive[this._idx(x, 0, z, nx, ny)]) baseC++;
    record.initialBase = Math.max(1, baseC);
    this.voxelized.set(s.id, record);
    return record;
  }

  _rebuildInstances(rec) {
    const { alive, baseColors, nx, ny, nz, vx, vy, vz, ox, oy, oz, inst } = rec;
    let count = 0;
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const id = this._idx(x, y, z, nx, ny);
          if (!alive[id]) {
            this._dummy.scale.set(0, 0, 0);
            this._dummy.position.set(0, -9999, 0);
            this._dummy.updateMatrix();
            inst.setMatrixAt(id, this._dummy.matrix);
            continue;
          }
          count++;
          this._dummy.position.set(ox + (x + 0.5) * vx, oy + (y + 0.5) * vy, oz + (z + 0.5) * vz);
          this._dummy.rotation.set(0, 0, 0);
          this._dummy.scale.set(vx, vy, vz);
          this._dummy.updateMatrix();
          inst.setMatrixAt(id, this._dummy.matrix);
          this._tmpColor.setHex(baseColors[id]);
          inst.setColorAt(id, this._tmpColor);
        }
      }
    }
    rec.aliveCount = count;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }

  _spawnFallingVoxel(wx, wy, wz, vx, vy, vz, colorHex, origin, force) {
    if (this.fallingVoxels.length >= this.maxFalling) {
      const old = this.fallingVoxels.shift();
      this.scene.remove(old.mesh);
    }
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.8 });
    const mesh = new THREE.Mesh(this._sharedUnitBox, mat);
    mesh.scale.set(vx * 0.92, vy * 0.92, vz * 0.92);
    mesh.position.set(wx, wy, wz);
    this.scene.add(mesh);

    const dx = wx - origin.x;
    const dy = wy - origin.y;
    const dz = wz - origin.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const spd = Math.max(6, Math.min(34, force * (0.28 + Math.random() * 0.35)));
    this.fallingVoxels.push({
      mesh, mat,
      vx: (dx / d) * spd + (Math.random() - 0.5) * 6,
      vy: Math.max(4, (dy / d) * spd * 0.65 + 4 + Math.random() * 6),
      vz: (dz / d) * spd + (Math.random() - 0.5) * 6,
      rx: (Math.random() - 0.5) * 9,
      ry: (Math.random() - 0.5) * 9,
      life: 3.8 + Math.random() * 2.2,
    });
  }

  carveSphere(structure, origin, radius, force = 48, damageType = 'blast') {
    const rec = this.voxelizeStructure(structure);
    if (!rec) return { carved: 0, remaining: 1 };

    const { alive, baseColors, nx, ny, nz, vx, vy, vz, ox, oy, oz } = rec;
    const r = Math.max(2.6, Math.min(radius, 18));
    const r2 = r * r;
    const rimR2 = (r + Math.max(vx, vz) * 1.15) ** 2;
    const rimHex = damageType === 'melt' ? 0xf97316 : damageType === 'cryo' ? 0x67e8f9 : damageType === 'electric' ? 0x38bdf8 : 0x1e1b18;

    let carved = 0;
    let fxCount = 0;
    for (let z = 0; z < nz; z++) {
      const wz = oz + (z + 0.5) * vz;
      for (let y = 0; y < ny; y++) {
        const wy = oy + (y + 0.5) * vy;
        for (let x = 0; x < nx; x++) {
          const id = this._idx(x, y, z, nx, ny);
          if (!alive[id]) continue;
          const wx = ox + (x + 0.5) * vx;
          const d2 = (wx - origin.x) ** 2 + (wy - origin.y) ** 2 + (wz - origin.z) ** 2;
          if (d2 <= r2) {
            alive[id] = 0;
            carved++;
            if (fxCount < 22) {
              fxCount++;
              this._spawnFallingVoxel(wx, wy, wz, vx, vy, vz, baseColors[id], origin, force);
            }
          } else if (d2 <= rimR2) {
            this._tmpColor.setHex(baseColors[id]).lerp(new THREE.Color(rimHex), damageType === 'melt' ? 0.65 : 0.45);
            baseColors[id] = this._tmpColor.getHex();
          }
        }
      }
    }

    if (carved === 0) return { carved: 0, remaining: rec.aliveCount / Math.max(1, rec.initialCount) };

    // 3D 6-neighbor BFS flood-fill from bottom row so floating voxel islands break off realistically!
    const visited = new Uint8Array(nx * ny * nz);
    const queue = [];
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const id = this._idx(x, 0, z, nx, ny);
        if (alive[id]) { visited[id] = 1; queue.push(x, 0, z); }
      }
    }
    let head = 0;
    while (head < queue.length) {
      const cx = queue[head++], cy = queue[head++], cz = queue[head++];
      for (let d = 0; d < 6; d++) {
        const nx1 = cx + DIRS[d][0], ny1 = cy + DIRS[d][1], nz1 = cz + DIRS[d][2];
        if (nx1 < 0 || nx1 >= nx || ny1 < 0 || ny1 >= ny || nz1 < 0 || nz1 >= nz) continue;
        const nid = this._idx(nx1, ny1, nz1, nx, ny);
        if (alive[nid] && !visited[nid]) { visited[nid] = 1; queue.push(nx1, ny1, nz1); }
      }
    }

    // Drop every disconnected voxel island
    let dropped = 0;
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const id = this._idx(x, y, z, nx, ny);
          if (alive[id] && !visited[id]) {
            alive[id] = 0;
            dropped++;
            if (dropped <= 28) {
              this._spawnFallingVoxel(
                ox + (x + 0.5) * vx, oy + (y + 0.5) * vy, oz + (z + 0.5) * vz,
                vx, vy, vz, baseColors[id], origin, Math.max(8, force * 0.25)
              );
            }
          }
        }
      }
    }

    this._rebuildInstances(rec);
    let curBase = 0;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (alive[this._idx(x, 0, z, nx, ny)]) curBase++;
    const baseRatio = curBase / Math.max(1, rec.initialBase || 1);
    let remaining = rec.aliveCount / Math.max(1, rec.initialCount);
    if (baseRatio < 0.55 || remaining < 0.45) {
      dropped += this.dropAllVoxels(structure, origin, Math.max(16, force * 0.55));
      return { carved: carved + dropped, remaining: 0 };
    }
    if (rec.aliveCount === 0) {
      this.scene.remove(rec.inst);
      rec.inst.dispose();
      this.voxelized.delete(rec.id);
    }
    return { carved: carved + dropped, remaining };
  }

  update(dt) {
    for (let i = this.fallingVoxels.length - 1; i >= 0; i--) {
      const f = this.fallingVoxels[i];
      f.life -= dt;
      f.vy -= 30 * dt;
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      f.mesh.rotation.x += f.rx * dt;
      f.mesh.rotation.z += f.ry * dt;
      if (f.mesh.position.y <= 0.45) {
        f.mesh.position.y = 0.45;
        if (Math.abs(f.vy) > 4.5) { f.vy = -f.vy * 0.34; f.vx *= 0.65; f.vz *= 0.65; }
        else { f.vy = 0; f.vx *= 0.85; f.vz *= 0.85; }
      }
      if (f.life < 0.7) {
        const sc = Math.max(0.01, f.life / 0.7);
        f.mesh.scale.multiplyScalar(0.92 + sc * 0.08);
      }
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        f.mat.dispose();
        this.fallingVoxels.splice(i, 1);
      }
    }
  }

  clear() {
    for (const rec of this.voxelized.values()) {
      this.scene.remove(rec.inst);
      rec.inst.dispose();
    }
    this.voxelized.clear();
    for (const f of this.fallingVoxels) {
      this.scene.remove(f.mesh);
      f.mat.dispose();
    }
    this.fallingVoxels = [];
  }

  dispose() {
    this.clear();
    this._sharedUnitBox.dispose();
    this._sharedMat.dispose();
  }
}
