import * as THREE from 'three';
import { buildVehicleModel } from './VehicleModels.js';

export function buildDiverseWorld(bp, group, trackGeo, trackMat, vehAssets) {
  const isNight = !!bp.isNight;
  const isDesert = bp.id === 'desert';
  const isAlpine = bp.id === 'alpine';

  // 1) 28-peak low-poly mountain ring catching nostalgic haze
  const mtnMat = trackMat(new THREE.MeshStandardMaterial({
    color: isDesert ? 0xb08968 : isAlpine ? 0x475569 : isNight ? 0x1e293b : 0x52657a,
    roughness: 0.96, metalness: 0.02, flatShading: true,
  }));
  const snowMat = trackMat(new THREE.MeshStandardMaterial({
    color: isNight ? 0x94a3b8 : 0xf1f5f9, roughness: 0.92, flatShading: true,
  }));
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const dist = 425 + (i % 3) * 58;
    const h = 85 + (i % 5) * 34;
    const r = 52 + (i % 4) * 18;
    const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(r, h, 6)), mtnMat);
    cone.position.set(Math.cos(ang) * dist, h * 0.44 - 6, Math.sin(ang) * dist);
    cone.rotation.y = i * 0.7;
    group.add(cone);
    if ((isAlpine || i % 3 === 0) && !isDesert) {
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(r * 0.36, h * 0.32, 6)), snowMat);
      cap.position.set(cone.position.x, cone.position.y + h * 0.36, cone.position.z);
      cap.rotation.y = cone.rotation.y;
      group.add(cap);
    }
  }

  // 2) Dense outer forest groves (InstancedMesh for 60fps)
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.8, 5, 6));
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.95 }));
  const pineGeo = trackGeo(new THREE.ConeGeometry(3.8, 11, 7));
  const pineMat = trackMat(new THREE.MeshStandardMaterial({
    color: isDesert ? 0x6b8e4e : isAlpine ? 0x166534 : 0x1e5631, roughness: 0.92,
  }));
  const count = 90;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, count);
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.08;
    const rad = 285 + (i % 7) * 20;
    const sc = 0.85 + (i % 4) * 0.25;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    d.position.set(x, 2.5 * sc, z); d.scale.set(sc, sc, sc); d.rotation.set(0, i, 0); d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    d.position.set(x, 8.2 * sc, z); d.updateMatrix();
    pines.setMatrixAt(i, d.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  pines.instanceMatrix.needsUpdate = true;
  group.add(trunks, pines);

  // 3) Elevated skybridges
  const brMat = trackMat(new THREE.MeshStandardMaterial({ color: isNight ? 0x334155 : 0x64748b, roughness: 0.6, metalness: 0.4 }));
  const glMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: isNight ? 0.5 : 0.15, roughness: 0.2, metalness: 0.7 }));
  [[-60, 0, 26, true], [60, -60, 32, false], [-120, 60, 24, true]].forEach(([bx, bz, by, alongX]) => {
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(alongX ? 46 : 7, 1.4, alongX ? 7 : 46)), brMat);
    deck.position.set(bx, by, bz); group.add(deck);
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(alongX ? 46 : 7.3, 1.9, alongX ? 7.3 : 46)), glMat);
    rail.position.set(bx, by + 1.4, bz); group.add(rail);
  });

  // 4) Townhall + awning shops + glass car showroom
  const thMat = trackMat(new THREE.MeshStandardMaterial({ color: isNight ? 0x475569 : 0xe2e8f0, roughness: 0.75 }));
  const thG = new THREE.Group(); thG.position.set(-285, 0, 0);
  const thBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(34, 14, 24)), thMat); thBase.position.y = 7; thG.add(thBase);
  const thDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(9, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2)), trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 })));
  thDome.position.y = 14; thG.add(thDome);
  [-12, -4, 4, 12].forEach((cx) => {
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 1.0, 12, 8)), thMat);
    col.position.set(cx, 6, 13.2); thG.add(col);
  });
  group.add(thG);

  [0xef4444, 0x0ea5e9, 0x10b981, 0xf59e0b].forEach((ac, idx) => {
    const shG = new THREE.Group(); shG.position.set(285, 0, -90 + idx * 44);
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 9, 14)), thMat); body.position.y = 4.5; shG.add(body);
    const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 4, 0.4)), trackMat(new THREE.MeshBasicMaterial({ color: isNight ? 0xfef08a : 0xbae6fd })));
    win.position.set(0, 3.0, 7.1); shG.add(win);
    const awn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 0.6, 3.4)), trackMat(new THREE.MeshStandardMaterial({ color: ac, roughness: 0.7 })));
    awn.position.set(0, 5.8, 8.2); awn.rotation.x = 0.28; shG.add(awn);
    group.add(shG);
  });

  const srG = new THREE.Group(); srG.position.set(0, 0, -285);
  const srFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(30, 0.8, 22)), trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3 })));
  srFloor.position.y = 0.4; srG.add(srFloor);
  const srRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(32, 1.4, 24)), trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 })));
  srRoof.position.y = 11; srG.add(srRoof);
  const srGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(29, 10, 21)), trackMat(new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.8 })));
  srGlass.position.y = 5.5; srG.add(srGlass);
  const sc1 = buildVehicleModel('coupe', vehAssets, 0xef4444).group; sc1.position.set(-6, 0.8, 0); sc1.rotation.y = 0.55; srG.add(sc1);
  const sc2 = buildVehicleModel('suv', vehAssets, 0x6b7264).group; sc2.position.set(6, 0.8, 0); sc2.rotation.y = -0.45; srG.add(sc2);
  group.add(srG);
}
