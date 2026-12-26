import * as THREE from 'three';

export const WEAPONS = [
  { id: 'laser', label: 'Ion Laser', color: '#38bdf8', cooldown: 0.55 },
  { id: 'nuke', label: 'Tac Nuke', color: '#f97316', cooldown: 0.55 },
  { id: 'quake', label: 'Seismic', color: '#facc15', cooldown: 0.55 },
  { id: 'blackhole', label: 'Singularity', color: '#a855f7', cooldown: 0.55 },
  { id: 'rod', label: 'God Rod', color: '#f8fafc', cooldown: 0.55 },
  { id: 'napalm', label: 'Napalm', color: '#ef4444', cooldown: 0.55 },
  { id: 'tesla', label: 'Tesla Arc', color: '#60a5fa', cooldown: 0.55 },
  { id: 'tornado', label: 'Tornado', color: '#2dd4bf', cooldown: 0.55 },
  { id: 'meteor', label: 'Meteors', color: '#fb923c', cooldown: 0.55 },
  { id: 'freeze', label: 'Cryo', color: '#67e8f9', cooldown: 0.55 },
  { id: 'railgun', label: 'Railgun', color: '#a3e635', cooldown: 0.55 },
  { id: 'tsar', label: 'Tsar Bomb', color: '#84cc16', cooldown: 0.69 },
  { id: 'tsunami', label: 'Tsunami', color: '#0ea5e9', cooldown: 0.55 },
];

export class WeaponSystem {
  constructor(scene, physicsWorld, mapManager, npcSystem, soundSynth, callbacks = {}) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.mapManager = mapManager;
    this.npcSystem = npcSystem;
    this.soundSynth = soundSynth;
    this.onFlash = callbacks.onFlash ?? null;
    this.onShake = callbacks.onShake ?? null;
    this.onVehicleDestroyed = callbacks.onVehicleDestroyed ?? null;

    this.activeWeapon = 'nuke';
    this.cooldowns = new Map();
    this.effectsGroup = new THREE.Group();
    this.scene.add(this.effectsGroup);

    this.laserBeam = null; this.laserTimer = 0;
    this.laserOrigin = new THREE.Vector3(); this.laserDir = new THREE.Vector3(1, 0, 0);
    this.nukes = []; this.rods = []; this.napalmFires = []; this.lightningArcs = [];
    this.tornados = []; this.meteors = []; this.tsunamis = []; this.shockwaves = []; this.quakes = []; this.singularities = [];
    this._tmpVec = new THREE.Vector3();
    this._initAssets();
  }

  _initAssets() {
    
    // Procedural CanvasTextures for layered, non-flat attack VFX
    const _makeGlowTex = (c0, c1, c2) => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const r = g.createRadialGradient(64, 64, 2, 64, 64, 62);
      r.addColorStop(0, c0); r.addColorStop(0.38, c1); r.addColorStop(1, c2);
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
    };
    const _makeRingTex = (c0, c1) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      const r = g.createRadialGradient(128, 128, 66, 128, 128, 126);
      r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(0.45, c0);
      r.addColorStop(0.75, c1); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
    };
    const _makeBeamTex = (c0, c1) => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 256;
      const g = c.getContext('2d');
      const lg = g.createLinearGradient(0, 0, 64, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.28, c0); lg.addColorStop(0.5, '#ffffff');
      lg.addColorStop(0.72, c0); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.fillRect(0, 0, 64, 256);
      g.globalAlpha = 0.45;
      for (let y = 0; y < 256; y += 18) {
        g.fillStyle = c1; g.fillRect(0, y, 64, 5);
      }
      const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
    };
    const _makeSwirlTex = (c0, c1) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      const lg = g.createLinearGradient(0, 0, 0, 256);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.25, c0);
      lg.addColorStop(0.55, c1); lg.addColorStop(0.85, c0); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = 4;
      for (let i = 0; i < 9; i++) {
        const y = 20 + i * 26;
        g.beginPath(); g.moveTo(0, y);
        g.bezierCurveTo(85, y - 14, 170, y + 14, 256, y); g.stroke();
      }
      const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
    };
    this._fxTextures = {
      glowFire: _makeGlowTex('rgba(255,250,210,1)', 'rgba(255,120,30,0.85)', 'rgba(180,30,0,0)'),
      glowPlasma: _makeGlowTex('rgba(240,248,255,1)', 'rgba(168,85,247,0.85)', 'rgba(40,10,80,0)'),
      glowCyan: _makeGlowTex('rgba(240,253,255,1)', 'rgba(56,189,248,0.85)', 'rgba(12,74,110,0)'),
      ringHot: _makeRingTex('rgba(255,235,160,0.95)', 'rgba(255,110,20,0.65)'),
      ringCool: _makeRingTex('rgba(220,250,255,0.95)', 'rgba(56,189,248,0.6)'),
      beamCyan: _makeBeamTex('rgba(56,189,248,0.95)', 'rgba(224,242,254,0.85)'),
      beamGold: _makeBeamTex('rgba(250,204,21,0.95)', 'rgba(255,255,255,0.9)'),
      swirlWind: _makeSwirlTex('rgba(153,246,228,0.72)', 'rgba(240,253,250,0.48)'),
      swirlWave: _makeSwirlTex('rgba(14,165,233,0.88)', 'rgba(186,230,253,0.65)'),
    };
    this.laserGeo = new THREE.CylinderGeometry(0.9, 1.35, 110, 12, 1, true);
    this.laserMat = new THREE.MeshBasicMaterial({ map: this._fxTextures.beamCyan, color: 0x7dd3fc, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.nukeGeo = new THREE.SphereGeometry(1.6, 14, 14);
    this.nukeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.5 });
    this.rodGeo = new THREE.CylinderGeometry(0.5, 0.85, 16, 10);
    this.rodMat = new THREE.MeshBasicMaterial({ map: this._fxTextures.beamGold, color: 0xfffbeb, transparent: true, opacity: 0.98, depthWrite: false, blending: THREE.AdditiveBlending });
    this.ringGeo = new THREE.RingGeometry(1.2, 2.2, 36); this.ringGeo.rotateX(-Math.PI / 2);
    this.holeGeo = new THREE.SphereGeometry(2.6, 18, 18);
    this.holeMat = new THREE.MeshBasicMaterial({ color: 0x05030a });
    this.accretionGeo = new THREE.TorusGeometry(4.2, 0.48, 10, 32);
    this.accretionMat = new THREE.MeshBasicMaterial({ map: this._fxTextures.ringCool, color: 0xc084fc, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.tornadoRingGeo = new THREE.TorusGeometry(1, 0.22, 6, 20); this.tornadoRingGeo.rotateX(Math.PI / 2);
    this.tornadoMat = new THREE.MeshBasicMaterial({ map: this._fxTextures.swirlWind, color: 0xccfbf1, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
  }

  setWeapon(id) { if (WEAPONS.some((w) => w.id === id)) this.activeWeapon = id; }
  getCooldownProgress(id) {
    const spec = WEAPONS.find((w) => w.id === id);
    if (!spec) return 0;
    return Math.max(0, Math.min(1, (this.cooldowns.get(id) || 0) / spec.cooldown));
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
    else if (spec.id === 'meteor') this._fireMeteors(x, z);
    else if (spec.id === 'freeze') this._fireCryo(x, z);
    else if (spec.id === 'railgun') this._fireRailgun(x, z);
    else if (spec.id === 'tsunami') this._fireTsunami(x, z);
  }

  _fireLaser(x, z) {
    if (!this.laserBeam) { this.laserBeam = new THREE.Mesh(this.laserGeo, this.laserMat); this.effectsGroup.add(this.laserBeam); }
    this.laserOrigin.set(x - 10, 0, z - 8); this.laserDir.set(0.78, 0, 0.62); this.laserTimer = 1.6;
    this.laserBeam.visible = true; this.laserBeam.position.set(this.laserOrigin.x, 55, this.laserOrigin.z);
    if (this.onShake) this.onShake(0.3);
  }
  _fireNuke(x, z) { const m = new THREE.Mesh(this.nukeGeo, this.nukeMat); m.position.set(x, 86, z); this.effectsGroup.add(m); this.nukes.push({ mesh: m, x, z, vy: -26 }); }
  _fireGodRod(x, z) { const m = new THREE.Mesh(this.rodGeo, this.rodMat); m.position.set(x, 130, z); this.effectsGroup.add(m); this.rods.push({ mesh: m, x, z, vy: -150 }); }
  _fireNapalm(x, z) {
    this.soundSynth.playClusterDrop();
    for (let i = 0; i < 8; i++) {
      const ox = x + (i - 3.5) * 7.5 + (Math.random() - 0.5) * 3;
      const oz = z + (Math.random() - 0.5) * 8;
      this.napalmFires.push({ x: ox, z: oz, age: 0, duration: 4.0 });
      this.physicsWorld.applyExplosion({ x: ox, y: 1, z: oz }, 11, 45, 58, false, 'melt');
      this.mapManager.damageVehiclesInRadius({ x: ox, y: 1, z: oz }, 12, 55, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.({ x: ox, y: 1, z: oz }); this.npcSystem?.reactToBlast({ x: ox, y: 1, z: oz }, 12, Math.min(48, (55) * 0.45));
    }
    if (this.onShake) this.onShake(0.5);
  }
  _fireTesla(x, z) {
    const candidates = [];
    for (const s of this.physicsWorld.structures.values()) {
      if (s.destroyed) continue;
      const d = Math.hypot(s.position.x - x, s.position.z - z);
      if (d <= 48) candidates.push({ s, d });
    }
    candidates.sort((a, b) => a.d - b.d);
    let prev = new THREE.Vector3(x, 48, z);
    candidates.slice(0, 6).forEach(({ s, d }) => {
      const target = new THREE.Vector3(s.position.x, s.position.y, s.position.z);
      const pts = [prev.clone()];
      for (let k = 1; k < 4; k++) {
        const mid = new THREE.Vector3().lerpVectors(prev, target, k / 4);
        mid.x += (Math.random() - 0.5) * 3.5; mid.y += (Math.random() - 0.5) * 3.5; mid.z += (Math.random() - 0.5) * 3.5;
        pts.push(mid);
      }
      pts.push(target);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: 0x60a5fa });
      const line = new THREE.Line(geo, mat);
      this.effectsGroup.add(line);
      this.lightningArcs.push({ line, geo, mat, age: 0, duration: 0.45 });

      const falloff = this.physicsWorld.getDistanceFalloff(d, 52, 1.5);
      this.physicsWorld.damageStructure(s, 180 * falloff, target, 55 * falloff, 'electric');
      this.mapManager.damageVehiclesInRadius(target, 14, 70 * falloff, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(target, 14, 70 * falloff); this.npcSystem?.reactToBlast(target, 14, Math.min(48, (70 * falloff) * 0.45));
      this.soundSynth.playTeslaArc();
      prev = target;
    });
    if (this.onShake) this.onShake(0.45);
  }
  _fireMeteors(x, z) {
    this.soundSynth.playClusterDrop();
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(this.nukeGeo, this.nukeMat);
      const tx = x + (Math.random() - 0.5) * 44;
      const tz = z + (Math.random() - 0.5) * 44;
      m.position.set(tx - 32, 95 + i * 16, tz - 22);
      this.effectsGroup.add(m);
      this.meteors.push({ mesh: m, tx, tz, vx: 38, vy: -95, vz: 26 });
    }
  }
  _fireCryo(x, z) {
    const r = 34;
    this.physicsWorld.spawnParticles(x, 6, z, 28, { color: 0x67e8f9, altColor: 0xe0f2fe, speed: 24, size: 1.8, maxLife: 0.9, gravity: -4 });
    this._spawnShockwave(x, z, r, 0x67e8f9);
    for (const s of this.physicsWorld.structures.values()) {
      if (s.destroyed) continue;
      const d = Math.hypot(s.position.x - x, s.position.z - z);
      if (d <= r) {
        const f = this.physicsWorld.getDistanceFalloff(d, r, 1.6);
        this.physicsWorld.damageStructure(s, 130 * f, { x, y: 2, z }, 38 * f, 'cryo');
      }
    }
    this.soundSynth.playTeslaArc();
    if (this.onShake) this.onShake(0.45);
  }
  _fireRailgun(x, z) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x - 140, 8, z), new THREE.Vector3(x + 140, 8, z)]);
    const mat = new THREE.LineBasicMaterial({ color: 0xa3e635 });
    const line = new THREE.Line(geo, mat);
    this.effectsGroup.add(line);
    this.lightningArcs.push({ line, geo, mat, age: 0, duration: 0.35 });
    for (const s of this.physicsWorld.structures.values()) {
      if (s.destroyed) continue;
      if (Math.abs(s.position.z - z) <= 10) {
        const d = Math.abs(s.position.x - x);
        const f = this.physicsWorld.getDistanceFalloff(d, 140, 1.1);
        this.physicsWorld.damageStructure(s, 115 * f, { x, y: 8, z }, 62 * f, 'kinetic');
      }
    }
    this.mapManager.damageVehiclesInRadius({ x, y: 2, z }, 20, 140, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.({ x, y: 2, z }); this.npcSystem?.reactToBlast({ x, y: 2, z }, 20, Math.min(48, (140) * 0.45));
    this.soundSynth.playSonicBoom();
    if (this.onShake) this.onShake(0.7);
  }
  _fireTsunami(x, z) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(88, 18, 8),
      new THREE.MeshBasicMaterial({ map: this._fxTextures.swirlWave, color: 0x38bdf8, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
    );
    wall.position.set(x, 9, z - 60);
    this.effectsGroup.add(wall);
    this.tsunamis.push({ mesh: wall, x, z: z - 60, vz: 52, age: 0, duration: 3.2, hitIds: new Set() });
    this.soundSynth.playTornadoWind();
    if (this.onShake) this.onShake(0.65);
  }
  _fireTornado(x, z) {
    const group = new THREE.Group(); const rings = [];
    for (let i = 0; i < 8; i++) {
      const r = new THREE.Mesh(this.tornadoRingGeo, this.tornadoMat);
      r.position.y = i * 3.6 + 1.5; const sc = 2.4 + i * 1.25; r.scale.set(sc, sc, sc);
      group.add(r); rings.push(r);
    }
    group.position.set(x, 0, z); this.effectsGroup.add(group);
    this.tornados.push({ group, rings, x, z, vx: 7.0, vz: 3.8, age: 0, duration: 4.5 });
    this.soundSynth.playTornadoWind();
  }
  _fireQuake(x, z) {
    const mat = new THREE.MeshBasicMaterial({ map: this._fxTextures.beamGold, color: 0xfef08a, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(this.ringGeo, mat); mesh.position.set(x, 0.35, z); this.effectsGroup.add(mesh);
    this.quakes.push({ mesh, mat, origin: new THREE.Vector3(x, 0, z), radius: 1.5, maxRadius: 68, speed: 38, hitIds: new Set() });
    this.soundSynth.playQuake(); if (this.onShake) this.onShake(0.85);
  }
  _fireBlackHole(x, z) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.holeGeo, this.holeMat);
    const disk = new THREE.Mesh(this.accretionGeo, this.accretionMat); disk.rotation.x = Math.PI * 0.42;
    group.add(core, disk); group.position.set(x, 14, z); this.effectsGroup.add(group);
    this.singularities.push({ group, disk, origin: new THREE.Vector3(x, 14, z), timer: 0, duration: 2.0, radius: 44 });
    this.soundSynth.playSingularity(false); if (this.onShake) this.onShake(0.45);
  }
  _spawnShockwave(x, z, maxRadius, colorHex) {
    const mat = new THREE.MeshBasicMaterial({ map: (colorHex === 0x38bdf8 || colorHex === 0xa855f7 || colorHex === 0x06b6d4) ? this._fxTextures.ringCool : this._fxTextures.ringHot, color: colorHex, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(this.ringGeo, mat); mesh.position.set(x, 0.6, z); this.effectsGroup.add(mesh);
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
    if (this._mushroomClouds && this._mushroomClouds.length) {
      for (let i = this._mushroomClouds.length - 1; i >= 0; i--) {
        const mc = this._mushroomClouds[i];
        mc.age += dt;
        const p = Math.min(1, mc.age / mc.maxAge);
        const sXZ = 0.35 + p * 1.45;
        const sY = 0.2 + Math.pow(p, 0.65) * 1.95;
        mc.grp.scale.set(sXZ, sY, sXZ);
        mc.grp.rotation.y += dt * 0.16;
        if (p > 0.55) {
          const fade = Math.max(0, 1 - (p - 0.55) / 0.45);
          mc.stemMat.opacity = 0.88 * fade;
          mc.capMat.opacity = 0.92 * fade;
        }
        if (mc.age >= mc.maxAge) {
          this.scene.remove(mc.grp);
          this._mushroomClouds.splice(i, 1);
        }
      }
    }
    for (const [id, val] of this.cooldowns.entries()) {
      const next = val - dt;
      if (next <= 0) this.cooldowns.delete(id); else this.cooldowns.set(id, next);
    }

    if (this.laserTimer > 0 && this.laserBeam) {
      this.laserTimer -= dt;
      this.laserOrigin.addScaledVector(this.laserDir, dt * 16);
      this.laserBeam.position.set(this.laserOrigin.x, 55, this.laserOrigin.z);
      this.soundSynth.playLaserTick();
      this.physicsWorld.spawnParticles(this.laserOrigin.x, 1.5, this.laserOrigin.z, 2, { color: 0x38bdf8, altColor: 0xe0f2fe, speed: 12, size: 1.0, maxLife: 0.35, gravity: 4 });
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed) continue;
        const dist = Math.hypot(s.position.x - this.laserOrigin.x, s.position.z - this.laserOrigin.z);
        if (dist <= 12) {
          const f = this.physicsWorld.getDistanceFalloff(dist, 12, 1.6);
          this.physicsWorld.damageStructure(s, 230 * f * dt, this.laserOrigin, 55 * f, 'melt');
        }
      }
      this.mapManager.damageVehiclesInRadius(this.laserOrigin, 10, 65, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(this.laserOrigin, 10, 65); this.npcSystem?.reactToBlast(this.laserOrigin, 10, Math.min(48, (65) * 0.45));
      if (this.laserTimer <= 0) { this.laserBeam.visible = false; this.soundSynth.stopLaser(); }
    }

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.mesh.position.x += m.vx * dt; m.mesh.position.y += m.vy * dt; m.mesh.position.z += m.vz * dt;
      if (m.mesh.position.y <= 1.5) {
        const p = { x: m.mesh.position.x, y: 1.5, z: m.mesh.position.z };
        this.effectsGroup.remove(m.mesh); this.meteors.splice(i, 1);
        this.physicsWorld.applyExplosion(p, 12, 85, 115, false, 'kinetic');
        this.mapManager.damageVehiclesInRadius(p, 26, 130, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(p, 26, 130); this.npcSystem?.reactToBlast(p, 26, Math.min(48, (130) * 0.45));
        this._spawnShockwave(p.x, p.z, 28, 0xfb923c);
        this.soundSynth.playExplosion(1.1);
      }
    }
    for (let i = this.tsunamis.length - 1; i >= 0; i--) {
      const w = this.tsunamis[i]; w.age += dt; w.z += w.vz * dt; w.mesh.position.z = w.z;
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed || w.hitIds.has(s.id)) continue;
        if (Math.abs(s.position.x - w.x) <= 44 && Math.abs(s.position.z - w.z) <= 8 && s.position.y < 18) {
          w.hitIds.add(s.id);
          const f = this.physicsWorld.getDistanceFalloff(w.age, w.duration, 1.2);
          this.physicsWorld.damageStructure(s, 92 * Math.max(0.25, f), { x: w.x, y: 4, z: w.z }, 54, 'kinetic');
        }
      }
      this.mapManager.damageVehiclesInRadius({ x: w.x, y: 2, z: w.z }, 32, 130, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.({ x: w.x, y: 2, z: w.z }); this.npcSystem?.reactToBlast({ x: w.x, y: 2, z: w.z }, 32, Math.min(48, (130) * 0.45));
      if (w.age >= w.duration) { this.effectsGroup.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); this.tsunamis.splice(i, 1); }
    }
    for (let i = this.nukes.length - 1; i >= 0; i--) {
      const n = this.nukes[i]; n.vy -= 52 * dt; n.mesh.position.y += n.vy * dt;
      if (n.mesh.position.y <= 1.2) {
        this.effectsGroup.remove(n.mesh); this.nukes.splice(i, 1);
        const o = { x: n.x, y: 2, z: n.z };
        this.physicsWorld.applyExplosion(o, 18, 92, 135, false, 'blast');
        this.mapManager.damageVehiclesInRadius(o, 52, 180, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(o, 52, 180); this.npcSystem?.reactToBlast(o, 52, Math.min(48, (180) * 0.45));
        this._spawnShockwave(n.x, n.z, 54, 0xfef08a);
        this.soundSynth.playExplosion(1.9); if (this.onFlash) this.onFlash(); if (this.onShake) this.onShake(1.0);
      }
    }

    for (let i = this.rods.length - 1; i >= 0; i--) {
      const r = this.rods[i]; r.vy -= 95 * dt; r.mesh.position.y += r.vy * dt;
      this.physicsWorld.spawnParticles(r.mesh.position.x, r.mesh.position.y + 4, r.mesh.position.z, 2, { color: 0xf8fafc, altColor: 0x38bdf8, speed: 6, size: 1.0, maxLife: 0.3, gravity: 2 });
      if (r.mesh.position.y <= 2) {
        this.effectsGroup.remove(r.mesh); this.rods.splice(i, 1);
        const o = { x: r.x, y: 1.5, z: r.z };
        this.physicsWorld.applyExplosion(o, 12, 130, 165, false, 'kinetic');
        this.mapManager.damageVehiclesInRadius(o, 42, 220, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(o, 42, 220); this.npcSystem?.reactToBlast(o, 42, Math.min(48, (220) * 0.45));
        this._spawnShockwave(r.x, r.z, 46, 0xf8fafc);
        this.soundSynth.playSonicBoom(); if (this.onFlash) this.onFlash(); if (this.onShake) this.onShake(1.0);
      }
    }

    for (let i = this.napalmFires.length - 1; i >= 0; i--) {
      const f = this.napalmFires[i]; f.age += dt;
      if (Math.random() < 0.45) this.physicsWorld.spawnParticles(f.x, 1.0, f.z, 1, { color: 0xef4444, altColor: 0xf59e0b, speed: 4, size: 1.4, maxLife: 0.55, gravity: 6 });
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed) continue;
        const dist = Math.hypot(s.position.x - f.x, s.position.z - f.z);
        if (dist <= 13) {
          const ff = this.physicsWorld.getDistanceFalloff(dist, 13, 1.7);
          this.physicsWorld.damageStructure(s, 55 * ff * dt, { x: f.x, y: 1, z: f.z }, 32 * ff, 'melt');
      this.mapManager?.damageVehiclesInRadius?.({ x: f.x, y: 1, z: f.z }, 16, 32 * dt, null, 'melt');
      if (this.mapManager?.damageVehiclesInRadius) this.mapManager.damageVehiclesInRadius({ x: f.x, y: 1, z: f.z }, 16, 32 * dt, null, 'melt');
      if (this.mapManager?.damageVehiclesInRadius) this.mapManager.damageVehiclesInRadius({ x: f.x, y: 1, z: f.z }, 16, 32 * dt, null, 'melt');
        }
      }
      if (f.age >= f.duration) this.napalmFires.splice(i, 1);
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const a = this.lightningArcs[i]; a.age += dt;
      if (a.age >= a.duration) { this.effectsGroup.remove(a.line); a.geo.dispose(); a.mat.dispose(); this.lightningArcs.splice(i, 1); }
    }

    for (let i = this.tornados.length - 1; i >= 0; i--) {
      const t = this.tornados[i]; t.age += dt; t.x += t.vx * dt; t.z += t.vz * dt;
      t.group.position.set(t.x, 0, t.z);
      t.rings.forEach((r, ri) => { r.position.x = Math.sin(t.age * 9 + ri) * 1.4; });
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed) continue;
        const dist = Math.hypot(s.position.x - t.x, s.position.z - t.z);
        if (dist <= 22) {
          const ff = this.physicsWorld.getDistanceFalloff(dist, 22, 1.6);
          this.physicsWorld.damageStructure(s, 72 * ff * dt, { x: t.x, y: 8, z: t.z }, 38 * ff, 'seismic');
        }
      }
      this.mapManager.damageVehiclesInRadius({ x: t.x, y: 4, z: t.z }, 24, 55 * dt + 28, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.({ x: t.x, y: 4, z: t.z }); this.npcSystem?.reactToBlast({ x: t.x, y: 4, z: t.z }, 24, Math.min(48, (55 * dt + 28) * 0.45));
      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d]; if (!slot.active) continue;
        const p = slot.body.position; const dx = t.x - p.x; const dz = t.z - p.z; const dist = Math.hypot(dx, dz);
        if (dist < 28 && dist > 0.5) {
          slot.body.wakeUp();
          const ff = this.physicsWorld.getDistanceFalloff(dist, 28, 1.2);
          slot.body.velocity.x += (dx / dist - dz / dist * 1.6) * 32 * ff * dt;
          slot.body.velocity.z += (dz / dist + dx / dist * 1.6) * 32 * ff * dt;
          slot.body.velocity.y += 24 * ff * dt;
        }
      }
      if (t.age >= t.duration) { this.effectsGroup.remove(t.group); this.tornados.splice(i, 1); }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]; sw.age += dt; const t = sw.age / sw.duration;
      if (t >= 1) { this.effectsGroup.remove(sw.mesh); sw.mat.dispose(); this.shockwaves.splice(i, 1); continue; }
      const sc = 1 + t * (sw.maxRadius / 2.2); sw.mesh.scale.set(sc, sc, sc); sw.mat.opacity = Math.max(0, (1 - t) * 0.92);
    }

    // Seismic Earthquake with TRUE inverse-distance falloff
    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const q = this.quakes[i]; q.radius += q.speed * dt;
      const sc = Math.max(1, q.radius / 2.0); q.mesh.scale.set(sc, sc, sc);
      q.mat.opacity = Math.max(0, (1 - q.radius / q.maxRadius) * 0.9);
      for (const s of this.physicsWorld.structures.values()) {
        if (s.destroyed || q.hitIds.has(s.id)) continue;
        const dist = Math.hypot(s.position.x - q.origin.x, s.position.z - q.origin.z);
        if (Math.abs(dist - q.radius) <= 6.0 && s.position.y < 16) {
          q.hitIds.add(s.id);
          const falloff = this.physicsWorld.getDistanceFalloff(dist, q.maxRadius, 1.85);
          this.physicsWorld.damageStructure(s, 175 * falloff, q.origin, 65 * falloff, 'seismic');
        }
      }
      this.mapManager.damageVehiclesInRadius(q.origin, q.radius, 60, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(q.origin, q.radius, 60); this.npcSystem?.reactToBlast(q.origin, q.radius, Math.min(48, (60) * 0.45));
      if (q.radius >= q.maxRadius) { this.effectsGroup.remove(q.mesh); q.mat.dispose(); this.quakes.splice(i, 1); }
    }

    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const s = this.singularities[i]; s.timer += dt; s.disk.rotation.z += dt * 7.5;
      const rSq = s.radius * s.radius;
      for (let d = 0; d < this.physicsWorld.debrisPool.length; d++) {
        const slot = this.physicsWorld.debrisPool[d]; if (!slot.active) continue;
        const p = slot.body.position;
        this._tmpVec.set(s.origin.x - p.x, s.origin.y - p.y, s.origin.z - p.z);
        const distSq = this._tmpVec.lengthSq(); if (distSq > rSq || distSq < 1) continue;
        this._tmpVec.normalize(); slot.body.wakeUp();
        slot.body.velocity.x += this._tmpVec.x * 165 * dt;
        slot.body.velocity.y += this._tmpVec.y * 165 * dt;
        slot.body.velocity.z += this._tmpVec.z * 165 * dt;
      }
      if (s.timer >= s.duration) {
        this.effectsGroup.remove(s.group); this.singularities.splice(i, 1);
        this.physicsWorld.applyExplosion(s.origin, 16, 95, 125, false, 'electric');
        this.mapManager.damageVehiclesInRadius(s.origin, 46, 180, this.onVehicleDestroyed); this.mapManager.damageTreesInRadius?.(s.origin, 46, 180); this.npcSystem?.reactToBlast(s.origin, 46, Math.min(48, (180) * 0.45));
        this._spawnShockwave(s.origin.x, s.origin.z, 46, 0xc084fc);
        this.soundSynth.playSingularity(true); if (this.onShake) this.onShake(0.95);
      }
    }
  }

  clearEffects() {
    this.cooldowns.clear();
    if (this.laserBeam) this.laserBeam.visible = false;
    this.laserTimer = 0; this.soundSynth.stopLaser();
    [this.nukes, this.rods, this.meteors, this.tsunamis, this.tornados, this.singularities].forEach((arr) => { arr.forEach((item) => this.effectsGroup.remove(item.mesh || item.group)); arr.length = 0; });
    this.napalmFires.length = 0;
    this.lightningArcs.forEach((a) => { this.effectsGroup.remove(a.line); a.geo.dispose(); a.mat.dispose(); }); this.lightningArcs.length = 0;
    [this.shockwaves, this.quakes].forEach((arr) => { arr.forEach((item) => { this.effectsGroup.remove(item.mesh); item.mat.dispose(); }); arr.length = 0; });
  }

  dispose() {
    this.clearEffects();
    [this.laserGeo, this.laserMat, this.nukeGeo, this.nukeMat, this.rodGeo, this.rodMat, this.ringGeo, this.holeGeo, this.holeMat, this.accretionGeo, this.accretionMat, this.tornadoRingGeo, this.tornadoMat].forEach((x) => x.dispose());
    this.scene.remove(this.effectsGroup);
  }
  triggerTsarBomb(origin) {
    const o = { x: origin.x, y: 2, z: origin.z };
    this.soundSynth?.playExplosion?.(1.65);
    this.cameraCtrl?.addShake?.(1.85);
    // True mass-destruction blast (force 220 >= 145 triggers BFS building collapse!)
    this.physicsWorld.applyExplosion(o, 68, 220, 420, false, 'blast');
    this.mapManager?.damageVehiclesInRadius?.(o, 72, 160, null, 'blast');
    this.mapManager?.damageTreesInRadius?.(o, 72, 140);
    this.npcSystem?.reactToBlast?.(o, 80, 75);
    this._spawnShockwave?.(o.x, o.z, 95, 0x84cc16);
    this._spawnShockwave?.(o.x, o.z, 68, 0xfef08a);

    // Persistent glowing radioactive crater
    const craterGrp = new THREE.Group();
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(24, 29, 1.2, 24),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.98 })
    );
    rim.position.y = 0.25;
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(18, 24),
      new THREE.MeshBasicMaterial({ map: this._fxTextures.glowRad, color: 0xa3e635, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    core.rotation.x = -Math.PI / 2;
    core.position.y = 0.92;
    craterGrp.add(rim, core);
    craterGrp.position.set(o.x, 0, o.z);
    this.scene.add(craterGrp);

    // Rising 3D Radioactive Mushroom Cloud
    const cloudGrp = new THREE.Group();
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x57534e, emissive: 0xf97316, emissiveIntensity: 0.55, transparent: true, opacity: 0.88, roughness: 0.95 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x78716c, emissive: 0x84cc16, emissiveIntensity: 0.72, transparent: true, opacity: 0.92, roughness: 0.9 });
    const skirt = new THREE.Mesh(new THREE.TorusGeometry(16, 4.5, 10, 22), stemMat);
    skirt.rotation.x = Math.PI / 2; skirt.position.y = 2.5;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8.2, 34, 14), stemMat);
    stem.position.y = 17;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(18, 18, 14), capMat);
    cap.scale.set(1.55, 0.72, 1.55); cap.position.y = 35;
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(14, 14, 12),
      new THREE.MeshBasicMaterial({ map: this._fxTextures.glowFire, color: 0xfef08a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.position.y = 33;
    cloudGrp.add(skirt, stem, cap, glow);
    cloudGrp.position.set(o.x, 0, o.z);
    cloudGrp.scale.set(0.35, 0.2, 0.35);
    this.scene.add(cloudGrp);
    if (!this._mushroomClouds) this._mushroomClouds = [];
    this._mushroomClouds.push({ grp: cloudGrp, stemMat, capMat, age: 0, maxAge: 10.5 });
  }

}
