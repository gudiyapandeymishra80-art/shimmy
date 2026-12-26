import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import {
  Crosshair,
  Bomb,
  Activity,
  Orbit,
  Map as MapIcon,
  RotateCcw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Flame,
  X,
} from 'lucide-react';
import { PhysicsWorld } from './engine/PhysicsWorld.js';
import { MapManager, MAP_PRESETS } from './engine/MapManager.js';
import { WeaponSystem, WEAPONS } from './engine/WeaponSystem.js';
import { CameraController } from './engine/CameraController.js';
import { SoundSynth } from './engine/SoundSynth.js';

const WEAPON_ICONS = {
  laser: Crosshair,
  nuke: Bomb,
  quake: Activity,
  blackhole: Orbit,
};

export default function App() {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const comboTimerRef = useRef(null);

  const [activeMap, setActiveMap] = useState('downtown');
  const [activeWeapon, setActiveWeapon] = useState('nuke');
  const [followCam, setFollowCam] = useState(false);
  const [muted, setMuted] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [stats, setStats] = useState({ percent: 0, destroyed: 0, total: 0 });
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);

  const resetComboSoon = useCallback(() => {
    if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
    comboTimerRef.current = setTimeout(() => setCombo(0), 2200);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.5,
      500
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfff3d6, 1.5);
    sunLight.position.set(55, 85, 40);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -75;
    sunLight.shadow.camera.right = 75;
    sunLight.shadow.camera.top = 75;
    sunLight.shadow.camera.bottom = -75;
    sunLight.shadow.camera.far = 220;
    scene.add(sunLight);

    const soundSynth = new SoundSynth();
    const cameraCtrl = new CameraController(camera, renderer.domElement);

    const physicsWorld = new PhysicsWorld(scene, {
      onStructureDestroyed: (structure) => {
        soundSynth.playCrash(structure.type === 'skyscraper');
        if (structure.type === 'skyscraper') {
          cameraCtrl.triggerSlowMo(1.05, 0.34);
          cameraCtrl.addTrauma(0.45);
        }
        setScore((prev) => prev + structure.points);
        setCombo((prev) => prev + 1);
        resetComboSoon();
        setStats(physicsWorld.getDestructionStats());
      },
      onExplosion: ({ isChain }) => {
        if (isChain) {
          soundSynth.playExplosion(1.3);
          cameraCtrl.addTrauma(0.65);
        }
      },
    });

    const mapManager = new MapManager(scene, physicsWorld);
    const applyPresetLighting = (preset) => {
      ambientLight.intensity = preset.ambientIntensity;
      sunLight.color.setHex(preset.sunColor);
      sunLight.intensity = preset.sunIntensity;
    };

    const initialPreset = mapManager.loadMap('downtown');
    applyPresetLighting(initialPreset);
    setStats(physicsWorld.getDestructionStats());

    const weaponSystem = new WeaponSystem(scene, physicsWorld, soundSynth, {
      onFlash: () => {
        setFlashActive(true);
        setTimeout(() => setFlashActive(false), 180);
      },
      onShake: (amount) => cameraCtrl.addTrauma(amount),
    });

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    const handleCanvasTap = (e) => {
      soundSynth.unlock();
      if (cameraCtrl.wasDragGesture()) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        weaponSystem.fireAt(hitPoint);
      }
    };
    renderer.domElement.addEventListener('pointerup', handleCanvasTap);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    engineRef.current = {
      mapManager,
      physicsWorld,
      weaponSystem,
      cameraCtrl,
      soundSynth,
      applyPresetLighting,
    };

    let animId = 0;
    let lastTime = performance.now();

    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const rawDt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const projPos = weaponSystem.getActiveProjectilePosition();
      cameraCtrl.setFollowTarget(projPos);
      const timeScale = cameraCtrl.update(rawDt);

      const scaledDt = rawDt * timeScale;
      weaponSystem.update(scaledDt);
      physicsWorld.step(scaledDt);

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerup', handleCanvasTap);
      cameraCtrl.dispose();
      weaponSystem.dispose();
      mapManager.dispose();
      physicsWorld.dispose();
      soundSynth.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, [resetComboSoon]);

  const handleSelectWeapon = (weaponId) => {
    setActiveWeapon(weaponId);
    engineRef.current?.soundSynth.unlock();
    engineRef.current?.weaponSystem.setWeapon(weaponId);
  };

  const handleLoadMap = (mapId) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.weaponSystem.clearEffects();
    const preset = engine.mapManager.loadMap(mapId);
    engine.applyPresetLighting(preset);
    engine.cameraCtrl.resetView();
    setActiveMap(preset.id);
    setStats(engine.physicsWorld.getDestructionStats());
    setScore(0);
    setCombo(0);
    setMapModalOpen(false);
  };

  const handleToggleFollowCam = () => {
    const next = !followCam;
    setFollowCam(next);
    engineRef.current?.cameraCtrl.setFollowEnabled(next);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.soundSynth.setMuted(next);
  };

  return (
    <div className="game-root">
      <div ref={mountRef} className="game-canvas" />
      <div className={`nuke-flash ${flashActive ? 'active' : ''}`} />

      <header className="hud-top">
        <div className="glass-pill stats-pill">
          <div className="stat-item">
            <span className="stat-label">DAMAGE</span>
            <span className="stat-value">{stats.percent}%</span>
          </div>
          <div className="stat-divider" />
          <div className="stat-item">
            <span className="stat-label">SCORE</span>
            <span className="stat-value">{score.toLocaleString()}</span>
          </div>
        </div>

        <div className="hud-actions">
          <button
            type="button"
            className="glass-btn"
            onClick={() => setMapModalOpen(true)}
            aria-label="Select Map"
          >
            <MapIcon size={18} />
          </button>
          <button
            type="button"
            className={`glass-btn ${followCam ? 'is-active' : ''}`}
            onClick={handleToggleFollowCam}
            aria-label="Toggle Follow Camera"
          >
            {followCam ? <Video size={18} /> : <VideoOff size={18} />}
          </button>
          <button
            type="button"
            className="glass-btn"
            onClick={() => handleLoadMap(activeMap)}
            aria-label="Reset Map"
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            className="glass-btn"
            onClick={handleToggleMute}
            aria-label="Toggle Audio"
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </header>

      {combo >= 2 && (
        <div className="combo-badge">
          <Flame size={16} />
          <span>{combo}x COMBO</span>
        </div>
      )}

      <nav className="weapon-dock" aria-label="Weapons">
        {WEAPONS.map((weapon) => {
          const Icon = WEAPON_ICONS[weapon.id];
          const isSelected = activeWeapon === weapon.id;
          return (
            <button
              key={weapon.id}
              type="button"
              className={`weapon-btn ${isSelected ? 'selected' : ''}`}
              style={{ '--accent': weapon.color }}
              onClick={() => handleSelectWeapon(weapon.id)}
            >
              <Icon size={20} />
              <span>{weapon.label}</span>
            </button>
          );
        })}
      </nav>

      {mapModalOpen && (
        <div className="modal-backdrop" onClick={() => setMapModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Select City</h2>
              <button
                type="button"
                className="glass-btn small"
                onClick={() => setMapModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="map-list">
              {MAP_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`map-card ${activeMap === preset.id ? 'active' : ''}`}
                  onClick={() => handleLoadMap(preset.id)}
                >
                  <span>{preset.name}</span>
                  {activeMap === preset.id && <span className="tag">ACTIVE</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
