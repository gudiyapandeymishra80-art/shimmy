import * as THREE from 'three';

export function buildVehicleModel(kind, assets, colorHex = null) {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7, metalness: 0.35 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const glassMat = assets.glassMat;

  const addWheel = (x, y, z, scale = 1) => {
    const w = new THREE.Mesh(assets.wheelGeo, assets.tireMat);
    w.scale.set(scale, scale, scale);
    w.position.set(x, y, z);
    g.add(w);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.32 * scale, 0.48 * scale, 8).rotateZ(Math.PI / 2), rimMat);
    r.position.set(x, y, z);
    g.add(r);
  };

  const addLights = (w, y, zF, zB) => {
    [-w * 0.34, w * 0.34].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.12), headMat);
      hl.position.set(lx, y, zF); g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.12), tailMat);
      tl.position.set(lx, y + 0.05, zB); g.add(tl);
    });
  };

  if (kind === 'truck') {
    const cabM = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.2 });
    const boxM = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65, metalness: 0.1 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.2), cabM); cab.position.set(0, 1.35, 2.55); cab.castShadow = true; g.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.72, 0.12), glassMat); ws.position.set(0, 1.68, 3.64); g.add(ws);
    const gr = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 0.12), darkMat); gr.position.set(0, 0.85, 3.65); g.add(gr);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.85, 5.2), boxM); cargo.position.set(0, 2.05, -1.35); cargo.castShadow = true; g.add(cargo);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.16, 5.26), cabM); roofTrim.position.set(0, 3.45, -1.35); g.add(roofTrim);
    const bmp = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.36, 0.35), darkMat); bmp.position.set(0, 0.55, 3.68); g.add(bmp);
    addWheel(-1.32, 0.62, 2.35, 1.05); addWheel(1.32, 0.62, 2.35, 1.05);
    addWheel(-1.32, 0.62, -1.45, 1.12); addWheel(1.32, 0.62, -1.45, 1.12);
    addWheel(-1.32, 0.62, -2.85, 1.12); addWheel(1.32, 0.62, -2.85, 1.12);
    addLights(2.4, 0.92, 3.66, -3.96);
    return { group: g, size: { x: 2.9, y: 3.55, z: 7.7 } };
  }

  if (kind === 'police') {
    const blkM = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.45 });
    const whtM = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
    const bodyF = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 2.0), blkM); bodyF.position.set(0, 0.82, 1.45); bodyF.castShadow = true; g.add(bodyF);
    const bodyM = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.9), whtM); bodyM.position.set(0, 0.82, -0.35); bodyM.castShadow = true; g.add(bodyM);
    const bodyR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.5), blkM); bodyR.position.set(0, 0.82, -1.95); bodyR.castShadow = true; g.add(bodyR);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 2.35), whtM); cabin.position.set(0, 1.55, -0.15); g.add(cabin);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.52, 2.0), glassMat); glass.position.set(0, 1.54, -0.12); g.add(glass);
    const push = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, 0.28), darkMat); push.position.set(0, 0.68, 2.58); g.add(push);
    const lbR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.28), assets.redMat); lbR.position.set(-0.34, 2.0, -0.1); g.add(lbR);
    const lbB = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 0.28), assets.blueMat); lbB.position.set(0.34, 2.0, -0.1); g.add(lbB);
    addWheel(-1.12, 0.52, 1.5, 0.88); addWheel(1.12, 0.52, 1.5, 0.88);
    addWheel(-1.12, 0.52, -1.5, 0.88); addWheel(1.12, 0.52, -1.5, 0.88);
    addLights(2.1, 0.88, 2.48, -2.72);
    return { group: g, size: { x: 2.3, y: 2.15, z: 5.2 }, lightbarR: lbR, lightbarB: lbB };
  }

  if (kind === 'suv') {
    const bodyM = new THREE.MeshStandardMaterial({ color: colorHex || 0x6b7264, roughness: 0.55, metalness: 0.25 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.0, 5.05), bodyM); base.position.set(0, 1.05, 0); base.castShadow = true; g.add(base);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 3.25), bodyM); cabin.position.set(0, 1.95, -0.45); g.add(cabin);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.19, 0.62, 2.85), glassMat); glass.position.set(0, 1.92, -0.42); g.add(glass);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 2.2), darkMat); rack.position.set(0, 2.48, -0.6); g.add(rack);
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.32, 10).rotateX(Math.PI / 2), assets.tireMat); spare.position.set(0, 1.25, -2.66); g.add(spare);
    const bmp = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.34, 0.32), darkMat); bmp.position.set(0, 0.68, 2.52); g.add(bmp);
    addWheel(-1.22, 0.62, 1.55, 1.02); addWheel(1.22, 0.62, 1.55, 1.02);
    addWheel(-1.22, 0.62, -1.55, 1.02); addWheel(1.22, 0.62, -1.55, 1.02);
    addLights(2.25, 1.12, 2.54, -2.54);
    return { group: g, size: { x: 2.5, y: 2.55, z: 5.2 } };
  }

  if (kind === 'coupe') {
    const bodyM = new THREE.MeshStandardMaterial({ color: colorHex || 0xef4444, roughness: 0.28, metalness: 0.58 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.68, 4.95), bodyM); base.position.set(0, 0.72, 0); base.castShadow = true; g.add(base);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.62, 2.25), bodyM); cabin.position.set(0, 1.32, -0.25); g.add(cabin);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.44, 1.92), glassMat); glass.position.set(0, 1.31, -0.2); g.add(glass);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.14, 0.42), bodyM); spoiler.position.set(0, 1.38, -2.28); g.add(spoiler);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.28, 0.14), darkMat); grille.position.set(0, 0.58, 2.48); g.add(grille);
    addWheel(-1.14, 0.5, 1.48, 0.86); addWheel(1.14, 0.5, 1.48, 0.86);
    addWheel(-1.14, 0.5, -1.48, 0.88); addWheel(1.14, 0.5, -1.48, 0.88);
    addLights(2.1, 0.76, 2.48, -2.48);
    return { group: g, size: { x: 2.35, y: 1.65, z: 5.05 } };
  }

  // Default: Compact Sedan
  const bodyM = new THREE.MeshStandardMaterial({ color: colorHex || 0x38bdf8, roughness: 0.34, metalness: 0.46 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.78, 4.75), bodyM); base.position.set(0, 0.78, 0); base.castShadow = true; g.add(base);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 2.45), bodyM); cabin.position.set(0, 1.48, -0.15); g.add(cabin);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.5, 2.1), glassMat); glass.position.set(0, 1.46, -0.12); g.add(glass);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.28, 0.12), darkMat); grille.position.set(0, 0.65, 2.38); g.add(grille);
  addWheel(-1.08, 0.52, 1.42, 0.86); addWheel(1.08, 0.52, 1.42, 0.86);
  addWheel(-1.08, 0.52, -1.42, 0.86); addWheel(1.08, 0.52, -1.42, 0.86);
  addLights(2.05, 0.82, 2.38, -2.38);
  return { group: g, size: { x: 2.25, y: 1.85, z: 4.85 } };
}
