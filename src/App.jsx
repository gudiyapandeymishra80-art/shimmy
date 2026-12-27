import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import {
  Pause,
  Play,
  Sun,
  Footprints,
  Crosshair, Bomb, Activity, Orbit, ArrowDownToLine, Flame, Zap, Wind, Sparkles, Snowflake, MoveRight, Waves,
  Map as MapIcon, Move, RotateCcw, Video, VideoOff, Volume2, VolumeX, Car, X,
} from 'lucide-react';
import { PhysicsWorld } from './engine/PhysicsWorld.js';
import { MapManager, MAP_PRESETS } from './engine/MapManager.js';
import { NpcSystem } from './engine/NpcSystem.js';
import { Minimap } from './components/Minimap.jsx';
import { WeaponSystem, WEAPONS } from './engine/WeaponSystem.js';
import { CameraController } from './engine/CameraController.js';
import { FirstPersonController } from './engine/FirstPersonController.js';
import { AtmosphereController } from './engine/AtmosphereController.js';
import { SoundSynth } from './engine/SoundSynth.js';

const WEAPON_ICONS = {
  laser: Crosshair, nuke: Bomb,
  tsar: Bomb, quake: Activity, blackhole: Orbit,
  rod: ArrowDownToLine, napalm: Flame, tesla: Zap, tornado: Wind, meteor: Sparkles, freeze: Snowflake, railgun: MoveRight, tsunami: Waves,
};

export default function App() {
  const mountRef = useRef(null);
  const engineRef = useRef(null);
  const comboTimerRef = useRef(null);

  const [minimapBp, setMinimapBp] = useState(null);
  const [activeMap, setActiveMap] = useState('downtown');
  const [activeWeapon, setActiveWeapon] = useState('nuke');
  const [followCam, setFollowCam] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [fpsMode, setFpsMode] = useState(false);
  const [nearVehicle, setNearVehicle] = useState(null);
  const [drivingLabel, setDrivingLabel] = useState(null);
  const [speedKmh, setSpeedKmh] = useState(0);
  const nearVehRef = useRef(null);
  const drivingVehRef = useRef(null);
  const lastVehLabelRef = useRef(null);
  const lastSpeedRef = useRef(-1);
  const [atmoOpen, setAtmoOpen] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState(16.5);
  const [hazeLevel, setHazeLevel] = useState(0.55);
  const [godrayLevel, setGodrayLevel] = useState(0.72);
  const [contrastLevel, setContrastLevel] = useState(1.22);
  const [autoCycle, setAutoCycle] = useState(false);
  const [sprintOn, setSprintOn] = useState(false);
  const fpsModeRef = useRef(false);
  const joyKnobRef = useRef(null);
  const joyStateRef = useRef({ active: false, pointerId: null, ox: 0, oy: 0 });
  const lookStateRef = useRef({ active: false, pointerId: null, lx: 0, ly: 0 });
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
      w: Math.max(1, container.clientWidth || document.documentElement.clientWidth || window.innerWidth),
      h: Math.max(1, container.clientHeight || document.documentElement.clientHeight || window.innerHeight),
    });
    const initial = getSize();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, initial.w / initial.h, 0.5, 1800);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
    renderer.setSize(initial.w, initial.h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0x3b82f6, 0x1e293b, 0.65);
    scene.add(hemiLight);
    const ambientLight = new THREE.AmbientLight(0xffe8c2, 0.34);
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
    const fpsCtrl = new FirstPersonController(camera);
    const handleVehicleInteract = () => {
      const eng = engineRef.current;
      if (!eng?.fpsCtrl?.enabled || !eng?.mapManager) return;
      if (drivingVehRef.current) {
        const exited = eng.fpsCtrl.exitVehicle();
        eng.mapManager.exitVehicle(exited || drivingVehRef.current);
        drivingVehRef.current = null;
        setDrivingLabel(null);
        setSpeedKmh(0);
        lastSpeedRef.current = -1;
      } else if (nearVehRef.current?.vehicle) {
        const v = nearVehRef.current.vehicle;
        if (eng.mapManager.enterVehicle(v)) {
          eng.fpsCtrl.enterVehicle(v);
          drivingVehRef.current = v;
          setDrivingLabel(nearVehRef.current.label);
          setNearVehicle(null);
          lastVehLabelRef.current = null;
        }
      }
    };
    fpsCtrl.onInteract = handleVehicleInteract;

    const atmosphere = new AtmosphereController(scene, renderer, { initialHour: 16.5, haze: 0.55, godrays: 0.72, contrast: 1.22 });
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
      onShadowDirty: () => { renderer.shadowMap.needsUpdate = true; },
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
    if (fpsCtrl.setMapManager) fpsCtrl.setMapManager(mapManager);
    const npcSystem = new NpcSystem(scene);
    const applyLighting = (preset) => {
      const targetHour = preset.isNight ? 21.8 : preset.id === 'alpine' ? 16.2 : 16.8;
      ambientLight.intensity = preset.isNight ? 0.24 : 0.36;
      atmosphere.setTimeOfDay(targetHour);
      renderer.shadowMap.needsUpdate = true;
      setTimeOfDay(targetHour);
    };
    applyLighting(mapManager.loadMap('downtown'));
    const initBp = mapManager.getMinimapBlueprint();
    setMinimapBp(initBp);
    npcSystem.populateForMap(initBp, mapManager);
    setStats(physicsWorld.getDestructionStats());

    const weaponSystem = new WeaponSystem(scene, physicsWorld, mapManager, npcSystem, soundSynth, {
      onFlash: () => { setFlashActive(true); setTimeout(() => setFlashActive(false), 180); },
      onShake: (a) => cameraCtrl.addTrauma(a),
      onVehicleDestroyed: handleVehicleBoom,
    });

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();

    const handleTap = (e) => {
      if (fpsModeRef.current) return;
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
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (resizeObs) resizeObs.observe(container);

    engineRef.current = { renderer, mapManager, physicsWorld, npcSystem, weaponSystem, cameraCtrl, fpsCtrl, atmosphere, soundSynth, applyLighting };

    let animId = 0, last = performance.now(), hudTick = 0;
    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const rawDt = Math.min((now - last) / 1000, 0.05);
      last = now;
      cameraCtrl.setFollowTarget(weaponSystem.getActiveProjectilePosition());
      let timeScale = 1;
      if (fpsCtrl.enabled) {
        if (drivingVehRef.current) {
          const dv = drivingVehRef.current;
          if (dv.destroyed || dv.detached) {
            fpsCtrl.exitVehicle();
            mapManager.exitVehicle(dv);
            drivingVehRef.current = null;
            setDrivingLabel(null);
            setSpeedKmh(0);
            lastSpeedRef.current = -1;
          } else {
            const ctrl = fpsCtrl.getControlsInput();
            const spd = mapManager.driveVehicle(dv, ctrl.y, ctrl.x, ctrl.sprint, rawDt);
            fpsCtrl.updateChaseCamera(dv, spd, rawDt);
          }
        } else {
          fpsCtrl.update(rawDt);
        }
      } else {
        timeScale = cameraCtrl.update(rawDt);
      }
      const scaledDt = rawDt * timeScale;
      atmosphere.update(rawDt);
      if (atmosphere.autoCycle) renderer.shadowMap.needsUpdate = true;
      weaponSystem.update(scaledDt);
      npcSystem.update(scaledDt, mapManager.vehicles, fpsCtrl.enabled ? (drivingVehRef.current ? drivingVehRef.current.group.position : fpsCtrl.position) : null);
      mapManager.update(scaledDt, handleVehicleBoom);
      physicsWorld.step(scaledDt);
      renderer.render(scene, camera);

      hudTick += rawDt;
      if (hudTick > 0.1) {
        hudTick = 0;
        const map = {};
        WEAPONS.forEach((w) => { map[w.id] = weaponSystem.getCooldownProgress(w.id); });
        setCooldowns(map);
        if (fpsCtrl.enabled) {
          if (drivingVehRef.current) {
            if (fpsCtrl.currentSpeedKmh !== lastSpeedRef.current) {
              lastSpeedRef.current = fpsCtrl.currentSpeedKmh;
              setSpeedKmh(fpsCtrl.currentSpeedKmh);
            }
          } else {
            const found = mapManager.findNearestInteractableVehicle(fpsCtrl.position, 13);
            nearVehRef.current = found;
            const nextLabel = found ? found.label : null;
            if (nextLabel !== lastVehLabelRef.current) {
              lastVehLabelRef.current = nextLabel;
              setNearVehicle(nextLabel);
            }
          }
        } else if (lastVehLabelRef.current !== null) {
          nearVehRef.current = null;
          lastVehLabelRef.current = null;
          setNearVehicle(null);
        }
      }
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      if (orientTimer) clearTimeout(orientTimer);
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientation);
      if (resizeObs) resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerup', handleTap);
      fpsCtrl.dispose();
      atmosphere.dispose();
      cameraCtrl.dispose(); weaponSystem.dispose(); npcSystem.dispose();
      mapManager.dispose(); physicsWorld.dispose(); soundSynth.dispose(); renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      engineRef.current = null;
    };
  }, [resetComboSoon]);

  const handleLoadMap = (id) => {
    const e = engineRef.current;
    if (!e) return;
    e.weaponSystem.clearEffects();
    const preset = e.mapManager.loadMap(id);
    const nextBp = e.mapManager.getMinimapBlueprint();
    setMinimapBp(nextBp);
    e.npcSystem?.populateForMap(nextBp, e.mapManager);
    e.applyLighting(preset);
    e.cameraCtrl.resetView();
    setActiveMap(preset.id);
    setStats(e.physicsWorld.getDestructionStats());
    setScore(0); setCombo(0); setVehiclesDestroyed(0);
    setMapModalOpen(false);
  };

  const toggleFpsMode = useCallback(() => {
    const eng = engineRef.current;
    if (!eng?.fpsCtrl) return;
    const next = !fpsModeRef.current;
    fpsModeRef.current = next;
    setFpsMode(next);
    if (next) {
      eng.fpsCtrl.enable({ x: 0, z: 44 }, { x: 0, z: 0 });
    } else {
      if (drivingVehRef.current) {
        eng.fpsCtrl.exitVehicle();
        eng.mapManager?.exitVehicle(drivingVehRef.current);
        drivingVehRef.current = null;
      }
      eng.fpsCtrl.disable();
      setDrivingLabel(null);
      setNearVehicle(null);
      setSpeedKmh(0);
      lastVehLabelRef.current = null;
      lastSpeedRef.current = -1;
      setSprintOn(false);
    }
  }, []);

  const fireFromCrosshair = useCallback(() => {
    const eng = engineRef.current;
    if (!eng?.fpsCtrl?.enabled || !eng?.weaponSystem) return;
    const raycaster = new THREE.Raycaster();
    eng.fpsCtrl.getCrosshairRay(raycaster);
    const targets = eng.mapManager?.mapGroup ? eng.mapManager.mapGroup.children : [];
    const hits = raycaster.intersectObjects(targets, true).filter((h) => h.object.visible);
    let targetPoint;
    if (hits.length > 0 && hits[0].distance <= 280) {
      targetPoint = hits[0].point;
    } else {
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const planeHit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, planeHit) && planeHit.distanceTo(eng.fpsCtrl.position) <= 280) {
        targetPoint = planeHit;
      } else {
        targetPoint = raycaster.ray.at(85, new THREE.Vector3());
        targetPoint.y = Math.max(0, targetPoint.y);
      }
    }
    eng.weaponSystem.fireAt(targetPoint);
    eng.fpsCtrl.addShake(0.45);
  }, []);

  const handleJoyDown = useCallback((e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      ox: rect.left + rect.width * 0.5,
      oy: rect.top + rect.height * 0.5,
    };
  }, []);

  const handleJoyMove = useCallback((e) => {
    const st = joyStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const maxR = 38;
    const dx = e.clientX - st.ox;
    const dy = e.clientY - st.oy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0 ? (dx / dist) * clamped : 0;
    const ny = dist > 0 ? (dy / dist) * clamped : 0;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate(${nx}px, ${ny}px)`;
    }
    engineRef.current?.fpsCtrl?.setMoveInput(nx / maxR, -ny / maxR);
  }, []);

  const handleJoyUp = useCallback((e) => {
    const st = joyStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    st.active = false;
    st.pointerId = null;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    engineRef.current?.fpsCtrl?.setMoveInput(0, 0);
  }, []);

  const handleLookDown = useCallback((e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lookStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      lx: e.clientX,
      ly: e.clientY,
    };
  }, []);

  const handleLookMove = useCallback((e) => {
    const st = lookStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - st.lx;
    const dy = e.clientY - st.ly;
    st.lx = e.clientX;
    st.ly = e.clientY;
    engineRef.current?.fpsCtrl?.applyLookDelta(dx, dy);
  }, []);

  const handleLookUp = useCallback((e) => {
    const st = lookStateRef.current;
    if (st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    st.active = false;
    st.pointerId = null;
  }, []);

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
          <button type="button" className={`glass-btn ${fpsMode ? 'is-active' : ''}`} onClick={toggleFpsMode} aria-label="Toggle Street Mode"><Footprints size={18} /></button>
          <button type="button" className={`glass-btn ${atmoOpen ? 'is-active' : ''}`} onClick={() => setAtmoOpen((v) => !v)} aria-label="Atmosphere & Time"><Sun size={18} /></button>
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
          const Icon = WEAPON_ICONS[w.id] || WEAPON_ICONS.nuke;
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

      <Minimap blueprint={minimapBp} engineRef={engineRef} />
      {fpsMode && (
        <>
          <div
            className="fps-look-zone"
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); handleLookDown(e); }}
            onPointerMove={handleLookMove}
            onPointerUp={handleLookUp}
            onPointerCancel={handleLookUp}
          />
          <div className="fps-crosshair" aria-hidden="true">
            <Crosshair size={26} strokeWidth={1.8} />
          </div>
          <div
            className="fps-joy"
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); handleJoyDown(e); }}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            aria-label="Walk Joystick"
          >
            <div ref={joyKnobRef} className="fps-joy-knob" />
          </div>
          <div className="fps-actions">
            {(nearVehicle || drivingLabel) && (
              <div className="fps-actions-row">
                <button
                  type="button"
                  className={`fps-drive-btn ${drivingLabel ? 'is-driving' : ''}`}
                  onClick={() => engineRef.current?.fpsCtrl?.onInteract?.()}
                >
                  <Car size={16} /> {drivingLabel ? `${speedKmh} KM/H · EXIT` : `DRIVE ${nearVehicle}`}
                </button>
              </div>
            )}
            <div className="fps-actions-row">
              <button
                type="button"
                className={`fps-mini-btn ${sprintOn ? 'is-active' : ''}`}
                onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); }}
                onClick={() => {
                  const next = !sprintOn;
                  setSprintOn(next);
                  engineRef.current?.fpsCtrl?.setSprint(next);
                }}
              >
                <Zap size={16} /> {drivingLabel ? 'BOOST' : 'RUN'}
              </button>
              <button
                type="button"
                className="fps-mini-btn"
                onClick={() => {
                  if (drivingLabel) engineRef.current?.fpsCtrl?.onInteract?.();
                  else engineRef.current?.fpsCtrl?.jump();
                }}
              >
                {drivingLabel ? 'EXIT' : 'JUMP'}
              </button>
            </div>
            <button
              type="button"
              className="fps-fire-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                fireFromCrosshair();
              }}
            >
              FIRE
            </button>
          </div>
        </>
      )}
{atmoOpen && (
        <div className="atmo-panel" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          <div className="atmo-head">
            <span>SKY &amp; TIME · {String(Math.floor(timeOfDay)).padStart(2, '0')}:{String(Math.round((timeOfDay % 1) * 60) % 60).padStart(2, '0')}</span>
            <button
              type="button"
              className={`atmo-chip ${autoCycle ? 'is-active' : ''}`}
              onClick={() => {
                const n = !autoCycle;
                setAutoCycle(n);
                engineRef.current?.atmosphere?.setAutoCycle(n);
              }}
            >
              {autoCycle ? <Pause size={12} /> : <Play size={12} />} Auto
            </button>
          </div>
          <input
            type="range"
            min="0"
            max="24"
            step="0.25"
            value={timeOfDay}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setTimeOfDay(v);
              engineRef.current?.atmosphere?.setTimeOfDay(v); if (engineRef.current?.renderer) engineRef.current.renderer.shadowMap.needsUpdate = true;
            }}
          />
          <div className="atmo-presets">
            {[['Dawn', 6.5], ['Day', 12], ['Golden', 17.5], ['Night', 22.5]].map(([label, h]) => (
              <button
                key={label}
                type="button"
                className="atmo-chip"
                onClick={() => {
                  setTimeOfDay(h);
                  engineRef.current?.atmosphere?.setTimeOfDay(h);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="atmo-slider">
            <span>Godrays {Math.round(godrayLevel * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={godrayLevel}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setGodrayLevel(v);
                engineRef.current?.atmosphere?.setGodrays(v);
              }}
            />
          </label>
          <label className="atmo-slider">
            <span>Haze {Math.round(hazeLevel * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={hazeLevel}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setHazeLevel(v);
                engineRef.current?.atmosphere?.setHaze(v);
              }}
            />
          </label>
          <label className="atmo-slider">
            <span>Contrast {contrastLevel.toFixed(2)}×</span>
            <input
              type="range"
              min="0.8"
              max="1.6"
              step="0.04"
              value={contrastLevel}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setContrastLevel(v);
                engineRef.current?.atmosphere?.setContrast(v);
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
