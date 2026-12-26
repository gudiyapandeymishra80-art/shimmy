import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import {
  Crosshair, Bomb, Activity, Orbit, ArrowDownToLine, Flame, Zap, Wind, Sparkles, Snowflake, MoveRight, Waves,
  Map as MapIcon, Move, RotateCcw, Video, VideoOff, Volume2, VolumeX, Car, X,
} from 'lucide-react';
import { PhysicsWorld } from './engine/PhysicsWorld.js';
import { MapManager, MAP_PRESETS } from './engine/MapManager.js';
import { WeaponSystem, WEAPONS } from './engine/WeaponSystem.js';
import { CameraController } from './engine/CameraController.js';
import { SoundSynth } from './engine/SoundSynth.js';

const WEAPON_ICONS = {
  laser: Crosshair, nuke: Bomb, quake: Activity, blackhole: Orbit,
  rod: ArrowDownToLine, napalm: Flame, tesla: Zap, tornado: Wind, meteor: Sparkles, freeze: Snowflake, railgun: MoveRight, tsunami: Waves,
};

export default function App() {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const comboTimerRef = useRef(null);

  const [activeMap, setActiveMap] = useState('downtown');
  const [activeWeapon, setActiveWeapon] = useState('nuke');
  const [followCam, setFollowCam] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [stats, setStats] = useState({ percent: 0, destroyed: 0, total: 0 });
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [vehiclesDestroyed, setVehiclesDestroyed] = useState(0);
  const [cooldowns, setCooldowns] = useState({});

  const resetComboSoon = useCallback(() => {
    if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
    comboTimerRef.current = setTimeout(() => setCombo(0), 2200);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const getSize = () => ({
      w: Math.max(1, window.innerWidth),
      h: Math.max(1, window.innerHeight),
    });
    const initial = getSize();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, initial.w / initial.h, 0.5, 950);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initial.w, initial.h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0x3b82f6, 0x1e293b, 0.65);
    scene.add(hemiLight);
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambientLight);
    const sunLight = new THREE.DirectionalLight(0xbfd9ff, 1.05);
    sunLight.position.set(65, 110, 55);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -120; sunLight.shadow.camera.right = 120;
    sunLight.shadow.camera.top = 120; sunLight.shadow.camera.bottom = -120;
    scene.add(sunLight);

    const soundSynth = new SoundSynth();
    const cameraCtrl = new CameraController(camera, renderer.domElement);
    cameraCtrl.radius = initial.w > initial.h ? 105 : 132;

    const handleVehicleBoom = () => {
      soundSynth.playVehicleHorn();
      soundSynth.playExplosion(0.95);
      cameraCtrl.addTrauma(0.32);
      setVehiclesDestroyed((v) => v + 1);
      setScore((s) => s + 250);
      setCombo((c) => c + 1);
      resetComboSoon();
    };

    const physicsWorld = new PhysicsWorld(scene, {
      onStructureDestroyed: (structure) => {
        soundSynth.playCrash(structure.type === 'skyscraper');
        if (structure.type === 'skyscraper') { cameraCtrl.triggerSlowMo(0.95, 0.38); cameraCtrl.addTrauma(0.45); }
        setScore((prev) => prev + structure.points);
        setCombo((prev) => prev + 1);
        resetComboSoon();
        setStats(physicsWorld.getDestructionStats());
      },
      onExplosion: ({ isChain }) => {
        if (isChain) { soundSynth.playExplosion(1.3); cameraCtrl.addTrauma(0.65); }
      },
    });

    const mapManager = new MapManager(scene, physicsWorld);
    const applyLighting = (preset) => {
      ambientLight.intensity = preset.ambientIntensity;
      hemiLight.color.setHex(preset.hemiSky);
      hemiLight.groundColor.setHex(preset.hemiGround);
      hemiLight.intensity = preset.hemiIntensity;
      sunLight.color.setHex(preset.sunColor);
      sunLight.intensity = preset.sunIntensity;
    };
    applyLighting(mapManager.loadMap('downtown'));
    setStats(physicsWorld.getDestructionStats());

    const weaponSystem = new WeaponSystem(scene, physicsWorld, mapManager, soundSynth, {
      onFlash: () => { setFlashActive(true); setTimeout(() => setFlashActive(false), 180); },
      onShake: (a) => cameraCtrl.addTrauma(a),
      onVehicleDestroyed: handleVehicleBoom,
    });

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    const handleTap = (e) => {
      soundSynth.unlock();
      if (cameraCtrl.wasDragGesture()) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(mapManager.mapGroup.children, true);
      const validHit = hits.find((h) => {
        let obj = h.object;
        while (obj) {
          if (!obj.visible) return false;
          obj = obj.parent;
        }
        return true;
      });
      if (validHit) {
        weaponSystem.fireAt(validHit.point);
      } else if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        weaponSystem.fireAt(hitPoint);
      }
    };
    renderer.domElement.addEventListener('pointerup', handleTap);

    const onResize = () => {
      const { w, h } = getSize();
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    let orientTimer = null;
    const onOrientation = () => {
      onResize();
      if (orientTimer) clearTimeout(orientTimer);
      orientTimer = setTimeout(onResize, 220);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrientation);

    engineRef.current = { mapManager, physicsWorld, weaponSystem, cameraCtrl, soundSynth, applyLighting };

    let animId = 0, last = performance.now(), hudTick = 0;
    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const rawDt = Math.min((now - last) / 1000, 0.05);
      last = now;
      cameraCtrl.setFollowTarget(weaponSystem.getActiveProjectilePosition());
      const scaledDt = rawDt * cameraCtrl.update(rawDt);
      weaponSystem.update(scaledDt);
      mapManager.update(scaledDt, handleVehicleBoom);
      physicsWorld.step(scaledDt);
      renderer.render(scene, camera);

      hudTick += rawDt;
      if (hudTick > 0.1) {
        hudTick = 0;
        const map = {};
        WEAPONS.forEach((w) => { map[w.id] = weaponSystem.getCooldownProgress(w.id); });
        setCooldowns(map);
      }
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      if (orientTimer) clearTimeout(orientTimer);
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientation);
      renderer.domElement.removeEventListener('pointerup', handleTap);
      cameraCtrl.dispose(); weaponSystem.dispose(); mapManager.dispose(); physicsWorld.dispose(); soundSynth.dispose(); renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      engineRef.current = null;
    };
  }, [resetComboSoon]);

  const handleLoadMap = (id) => {
    const e = engineRef.current;
    if (!e) return;
    e.weaponSystem.clearEffects();
    const preset = e.mapManager.loadMap(id);
    e.applyLighting(preset);
    e.cameraCtrl.resetView();
    setActiveMap(preset.id);
    setStats(e.physicsWorld.getDestructionStats());
    setScore(0); setCombo(0); setVehiclesDestroyed(0);
    setMapModalOpen(false);
  };

  return (
    <div className="game-root">
      <div ref={mountRef} className="game-canvas" />
      <div className={`nuke-flash ${flashActive ? 'active' : ''}`} />

      <header className="hud-top">
        <div className="glass-pill stats-pill">
          <div className="stat-item"><span className="stat-label">DAMAGE</span><span className="stat-value">{stats.percent}%</span></div>
          <div className="stat-divider" />
          <div className="stat-item"><span className="stat-label">SCORE</span><span className="stat-value">{score.toLocaleString()}</span></div>
          <div className="stat-divider" />
          <div className="stat-item"><span className="stat-label"><Car size={10} style={{ verticalAlign: 'middle' }} /> KO</span><span className="stat-value">{vehiclesDestroyed}</span></div>
        </div>

        <div className="hud-actions">
          <button type="button" className="glass-btn" onClick={() => setMapModalOpen(true)} aria-label="Select Map"><MapIcon size={18} /></button>
          <button type="button" className={`glass-btn ${panMode ? 'is-active' : ''}`} onClick={() => { const n = !panMode; setPanMode(n); engineRef.current?.cameraCtrl.setPanMode(n); }} aria-label="Toggle Pan Camera"><Move size={18} /></button>
          <button type="button" className={`glass-btn ${followCam ? 'is-active' : ''}`} onClick={() => { const n = !followCam; setFollowCam(n); engineRef.current?.cameraCtrl.setFollowEnabled(n); }} aria-label="Toggle Follow Camera">{followCam ? <Video size={18} /> : <VideoOff size={18} />}</button>
          <button type="button" className="glass-btn" onClick={() => handleLoadMap(activeMap)} aria-label="Reset Map"><RotateCcw size={18} /></button>
          <button type="button" className="glass-btn" onClick={() => { const n = !muted; setMuted(n); engineRef.current?.soundSynth.setMuted(n); }} aria-label="Toggle Audio">{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        </div>
      </header>

      {combo >= 2 && (
        <div className="combo-badge"><Flame size={15} /><span>{combo}x COMBO</span></div>
      )}

      <nav className="weapon-dock" aria-label="Weapons">
        {WEAPONS.map((w) => {
          const Icon = WEAPON_ICONS[w.id];
          const cd = cooldowns[w.id] || 0;
          const dashOffset = 113 * (1 - cd);
          return (
            <button
              key={w.id}
              type="button"
              className={`weapon-btn ${activeWeapon === w.id ? 'selected' : ''}`}
              style={{ '--accent': w.color }}
              onClick={() => { setActiveWeapon(w.id); engineRef.current?.soundSynth.unlock(); engineRef.current?.weaponSystem.setWeapon(w.id); }}
            >
              {cd > 0 && (
                <svg className="cd-ring" viewBox="0 0 40 40">
                  <circle cx="20" cy="20" r="18" strokeDasharray="113" strokeDashoffset={dashOffset} />
                </svg>
              )}
              <Icon size={18} />
              <span>{w.label}</span>
            </button>
          );
        })}
      </nav>

      {mapModalOpen && (
        <div className="modal-backdrop" onClick={() => setMapModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Select City (6)</h2>
              <button type="button" className="glass-btn small" onClick={() => setMapModalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="map-list">
              {MAP_PRESETS.map((p) => (
                <button key={p.id} type="button" className={`map-card ${activeMap === p.id ? 'active' : ''}`} style={{ '--badge': p.accent }} onClick={() => handleLoadMap(p.id)}>
                  <span>{p.name}</span>
                  <span className="tag">{activeMap === p.id ? 'ACTIVE' : p.badge}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
